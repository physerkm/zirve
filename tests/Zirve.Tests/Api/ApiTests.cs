using System.Net;
using System.Text.Json;

namespace Zirve.Tests.Api;

public sealed class ApiTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private const string ProblemSlug = "iki-sayinin-toplami";

    // ------------------------------------------------------------ kimlik ve CSRF

    [Fact]
    public async Task Session_starts_anonymous_and_issues_a_csrf_token()
    {
        var api = await factory.CreateSessionAsync();
        var session = await api.RefreshAsync();

        Assert.False(session.TryGetProperty("user", out _));
        Assert.NotEmpty(session.GetProperty("csrfToken").GetString()!);
    }

    [Fact]
    public async Task Unsafe_requests_without_a_csrf_token_are_rejected()
    {
        var api = await factory.CreateSessionAsync();

        using var response = await api.SendAsync(HttpMethod.Post, "/api/auth/logout", withCsrf: false);
        var problem = await ApiSession.ReadAsync(response);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("csrf_invalid", problem.GetProperty("code").GetString());
    }

    [Fact]
    public async Task Register_login_and_logout_round_trip()
    {
        var api = await factory.CreateSessionAsync();
        var email = $"flow-{Guid.NewGuid():N}@example.com";

        var registered = await api.RegisterAsync(email, "Ada Lovelace");
        Assert.Equal("Ada Lovelace", registered.GetProperty("user").GetProperty("displayName").GetString());

        var loggedOut = await api.PostAsync("/api/auth/logout");
        Assert.False(loggedOut.TryGetProperty("user", out _));
        await api.RefreshAsync();

        using var wrong = await api.SendAsync(HttpMethod.Post, "/api/auth/login", new { email, password = "yanlış parola" });
        Assert.Equal(HttpStatusCode.Unauthorized, wrong.StatusCode);

        using var unknown = await api.SendAsync(HttpMethod.Post, "/api/auth/login", new { email = "yok@example.com", password = "yanlış parola" });
        Assert.Equal(HttpStatusCode.Unauthorized, unknown.StatusCode);

        var loggedIn = await api.PostAsync("/api/auth/login", new { email, password = "doğru at pil zımba" });
        Assert.Equal(email, loggedIn.GetProperty("user").GetProperty("email").GetString());
    }

    [Fact]
    public async Task Register_rejects_invalid_input_and_duplicate_email()
    {
        var api = await factory.CreateSessionAsync();

        using var invalid = await api.SendAsync(HttpMethod.Post, "/api/auth/register", new { email = "geçersiz", password = "kısa", displayName = "A" });
        var problem = await ApiSession.ReadAsync(invalid);
        Assert.Equal(HttpStatusCode.BadRequest, invalid.StatusCode);
        Assert.Equal(3, problem.GetProperty("errors").EnumerateObject().Count());

        var email = $"dup-{Guid.NewGuid():N}@example.com";
        await api.RegisterAsync(email);

        var other = await factory.CreateSessionAsync();
        using var duplicate = await other.SendAsync(HttpMethod.Post, "/api/auth/register", new { email, password = "doğru at pil zımba", displayName = "İkinci" });
        var duplicateProblem = await ApiSession.ReadAsync(duplicate);

        Assert.Equal(HttpStatusCode.BadRequest, duplicate.StatusCode);
        Assert.True(duplicateProblem.GetProperty("errors").TryGetProperty("Email", out _));
    }

    // ------------------------------------------------------------ katalog ve ilerleme

    [Fact]
    public async Task Catalog_exposes_tracks_modules_and_lesson_content()
    {
        var api = await factory.CreateSessionAsync();

        var tracks = await api.GetAsync("/api/tracks");
        var first = tracks.EnumerateArray().First();
        var trackSlug = first.GetProperty("slug").GetString();
        Assert.True(first.GetProperty("lessonCount").GetInt32() > 0);

        var track = await api.GetAsync($"/api/tracks/{trackSlug}");
        var lesson = track.GetProperty("modules").EnumerateArray().First().GetProperty("lessons").EnumerateArray().First();
        Assert.False(lesson.TryGetProperty("content", out _));

        var detail = await api.GetAsync($"/api/tracks/{trackSlug}/lessons/{lesson.GetProperty("slug").GetString()}");
        Assert.True(detail.GetProperty("content").GetString()!.Length > 200);
        Assert.Equal(1, detail.GetProperty("position").GetInt32());

        using var missing = await api.GetRawAsync("/api/tracks/olmayan-yol");
        Assert.Equal(HttpStatusCode.NotFound, missing.StatusCode);
    }

    [Fact]
    public async Task Lesson_progress_requires_authentication_and_can_be_toggled()
    {
        var api = await factory.CreateSessionAsync();
        var tracks = await api.GetAsync("/api/tracks");
        var trackSlug = tracks.EnumerateArray().First().GetProperty("slug").GetString();
        var track = await api.GetAsync($"/api/tracks/{trackSlug}");
        var lessonSlug = track.GetProperty("modules")[0].GetProperty("lessons")[0].GetProperty("slug").GetString();
        var path = $"/api/tracks/{trackSlug}/lessons/{lessonSlug}";

        using var anonymous = await api.SendAsync(HttpMethod.Put, $"{path}/progress", new { completed = true });
        Assert.Equal(HttpStatusCode.Unauthorized, anonymous.StatusCode);

        await api.RegisterAsync();

        using var completed = await api.SendAsync(HttpMethod.Put, $"{path}/progress", new { completed = true });
        using var repeated = await api.SendAsync(HttpMethod.Put, $"{path}/progress", new { completed = true });
        Assert.Equal(HttpStatusCode.NoContent, completed.StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, repeated.StatusCode);
        Assert.True((await api.GetAsync(path)).GetProperty("completed").GetBoolean());

        var dashboard = await api.GetAsync("/api/me/dashboard");
        Assert.Equal(1, dashboard.GetProperty("lessons").GetProperty("completed").GetInt32());
        Assert.Equal(1, dashboard.GetProperty("streakDays").GetInt32());

        using var undone = await api.SendAsync(HttpMethod.Put, $"{path}/progress", new { completed = false });
        Assert.Equal(HttpStatusCode.NoContent, undone.StatusCode);
        Assert.False((await api.GetAsync(path)).GetProperty("completed").GetBoolean());
    }

    [Fact]
    public async Task Lessons_and_problems_link_to_each_other()
    {
        var api = await factory.CreateSessionAsync();
        const string lessonPath = "/api/tracks/algoritmalar/lessons/diziler-ve-hash-tablolari";

        // Ders, önerdiği problemleri içerikteki sırayla döndürür; giriş yapılmadan durum gelmez.
        var problems = (await api.GetAsync(lessonPath)).GetProperty("problems");
        Assert.InRange(problems.GetArrayLength(), 3, 5);
        var first = problems[0];
        Assert.Equal(ProblemSlug, first.GetProperty("slug").GetString());
        Assert.Equal(1, first.GetProperty("number").GetInt32());
        Assert.Equal("easy", first.GetProperty("difficulty").GetString());
        Assert.False(string.IsNullOrEmpty(first.GetProperty("title").GetString()));
        Assert.False(first.TryGetProperty("status", out var anonymousStatus) && anonymousStatus.ValueKind != JsonValueKind.Null);

        // Problem de onu öneren derse bağlanır; hiçbir dersin önermediği problemde liste boştur.
        var lessons = (await api.GetAsync($"/api/problems/{ProblemSlug}")).GetProperty("lessons");
        var lesson = Assert.Single(lessons.EnumerateArray());
        Assert.Equal("algoritmalar", lesson.GetProperty("track").GetProperty("slug").GetString());
        Assert.Equal("diziler-ve-hash-tablolari", lesson.GetProperty("lesson").GetProperty("slug").GetString());
        Assert.Equal(0, (await api.GetAsync("/api/problems/alt-kumeler")).GetProperty("lessons").GetArrayLength());

        // Giriş yapan kullanıcı, dersteki problemlerin durumunu görür.
        await api.RegisterAsync();
        await api.PostAsync(
            $"/api/problems/{ProblemSlug}/submit",
            new { language = "javascript", code = "function twoSum(nums, target) { return [0, 1]; }" });

        var afterAttempt = (await api.GetAsync(lessonPath)).GetProperty("problems");
        Assert.Equal("attempted", afterAttempt[0].GetProperty("status").GetString());
        Assert.False(afterAttempt[1].TryGetProperty("status", out var untouched) && untouched.ValueKind != JsonValueKind.Null);
    }

    // ------------------------------------------------------------ testler (quiz)

    [Fact]
    public async Task Quiz_never_leaks_answers_and_is_graded_on_the_server()
    {
        var api = await factory.CreateSessionAsync();
        var slug = (await api.GetAsync("/api/quizzes")).EnumerateArray().First().GetProperty("slug").GetString();

        var quiz = await api.GetAsync($"/api/quizzes/{slug}");
        var raw = quiz.GetRawText();
        Assert.DoesNotContain("isCorrect", raw, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("explanation", raw, StringComparison.OrdinalIgnoreCase);

        // Boş yanıtla gönder: sunucu doğru şıkları ve açıklamaları döndürür.
        var blank = await api.PostAsync($"/api/quizzes/{slug}/attempts", new { answers = new Dictionary<string, int[]>(), durationSeconds = 5 });
        Assert.Equal(0, blank.GetProperty("correctCount").GetInt32());
        Assert.False(blank.GetProperty("saved").GetBoolean());

        // Dönen doğru şıklarla yeniden gönder: tam puan.
        var answers = blank.GetProperty("questions").EnumerateArray().ToDictionary(
            question => question.GetProperty("id").GetInt32().ToString(System.Globalization.CultureInfo.InvariantCulture),
            question => question.GetProperty("correctOptionIds").EnumerateArray().Select(id => id.GetInt32()).ToArray());

        await api.RegisterAsync();
        var perfect = await api.PostAsync($"/api/quizzes/{slug}/attempts", new { answers, durationSeconds = 30 });

        Assert.Equal(100, perfect.GetProperty("scorePercent").GetInt32());
        Assert.True(perfect.GetProperty("saved").GetBoolean());

        var listed = (await api.GetAsync("/api/quizzes")).EnumerateArray().First(q => q.GetProperty("slug").GetString() == slug);
        Assert.Equal(100, listed.GetProperty("bestScore").GetInt32());
    }

    // ------------------------------------------------------------ problemler

    [Fact]
    public async Task Problem_detail_contains_starters_and_only_sample_tests()
    {
        var api = await factory.CreateSessionAsync();
        var problem = await api.GetAsync($"/api/problems/{ProblemSlug}");

        Assert.Contains("TwoSum", problem.GetProperty("starterCode").GetProperty("csharp").GetString());
        Assert.Contains("function twoSum", problem.GetProperty("starterCode").GetProperty("typescript").GetString());
        Assert.True(problem.GetProperty("sampleTests").GetArrayLength() < problem.GetProperty("testCount").GetInt32());
        Assert.False(problem.TryGetProperty("status", out _));
    }

    [Fact]
    public async Task Running_code_requires_authentication()
    {
        var api = await factory.CreateSessionAsync();

        using var response = await api.SendAsync(HttpMethod.Post, $"/api/problems/{ProblemSlug}/run", new { language = "csharp", code = "x" });

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task CSharp_lesson_exercises_run_on_the_server_and_questions_are_served()
    {
        var api = await factory.CreateSessionAsync();
        const string lessonPath = "/api/tracks/csharp/lessons/deger-ve-referans-tipleri";
        var exercise = (await api.GetAsync(lessonPath)).GetProperty("exercises")[0];
        Assert.Equal("csharp", exercise.GetProperty("language").GetString());

        using var anonymous = await api.SendAsync(HttpMethod.Post, $"{lessonPath}/exercises/0/run", new { code = "x", check = true });
        Assert.Equal(HttpStatusCode.Unauthorized, anonymous.StatusCode);

        await api.RegisterAsync();

        // Denetimler istemciden değil içerikten gelir; örnek çözüm hepsini geçer.
        var result = await api.PostAsync($"{lessonPath}/exercises/0/run", new { code = exercise.GetProperty("solution").GetString(), check = true });
        Assert.Equal("original: 0, copy: 1", result.GetProperty("logs")[0].GetProperty("text").GetString());
        Assert.All(result.GetProperty("checks").EnumerateArray(), check => Assert.True(check.GetProperty("passed").GetBoolean()));

        var run = await api.PostAsync($"{lessonPath}/exercises/0/run", new { code = "Console.WriteLine(1)", check = false });
        Assert.Equal(JsonValueKind.Object, run.GetProperty("error").ValueKind);
        Assert.Equal(1, run.GetProperty("error").GetProperty("line").GetInt32());

        // Tarayıcıda çalışan ya da soru olan adımlar sunucuda çalıştırılmaz.
        const string questionsPath = "/api/tracks/sistem-tasarimi/lessons/olcekleme-temelleri";
        using var question = await api.SendAsync(HttpMethod.Post, $"{questionsPath}/exercises/0/run", new { code = "x", check = true });
        Assert.Equal(HttpStatusCode.NotFound, question.StatusCode);

        var first = (await api.GetAsync(questionsPath)).GetProperty("exercises")[0];
        Assert.Equal("choice", first.GetProperty("type").GetString());
        Assert.Equal(1, first.GetProperty("answer").GetInt32());
        Assert.Equal(4, first.GetProperty("options").GetArrayLength());
    }

    [Fact]
    public async Task All_tests_of_a_problem_are_public_with_the_judge_ids()
    {
        var api = await factory.CreateSessionAsync();

        var detail = await api.GetAsync($"/api/problems/{ProblemSlug}");
        var tests = await api.GetAsync($"/api/problems/{ProblemSlug}/tests");

        Assert.Equal(detail.GetProperty("testCount").GetInt32(), tests.GetArrayLength());
        Assert.Equal(Enumerable.Range(0, tests.GetArrayLength()), tests.EnumerateArray().Select(test => test.GetProperty("id").GetInt32()));
        Assert.Contains(tests.EnumerateArray(), test => !test.GetProperty("sample").GetBoolean());

        // Örnek testler, problem sayfasındakilerle aynı kimlik ve girdilere sahip.
        foreach (var sample in detail.GetProperty("sampleTests").EnumerateArray())
        {
            var match = tests[sample.GetProperty("id").GetInt32()];
            Assert.True(match.GetProperty("sample").GetBoolean());
            Assert.Equal(sample.GetProperty("args").GetRawText(), match.GetProperty("args").GetRawText());
        }

        Assert.Equal(HttpStatusCode.NotFound, (await api.GetRawAsync("/api/problems/yok-boyle-bir-problem/tests")).StatusCode);
    }

    [Fact]
    public async Task Submitting_the_reference_solution_is_accepted_and_recorded()
    {
        var api = await factory.CreateSessionAsync();
        await api.RegisterAsync();

        var editorial = await api.GetAsync($"/api/problems/{ProblemSlug}/editorial");
        var solution = editorial.GetProperty("solutions").GetProperty("csharp").GetString();

        var run = await api.PostAsync($"/api/problems/{ProblemSlug}/run", new { language = "csharp", code = solution });
        Assert.Equal("accepted", run.GetProperty("verdict").GetString());
        Assert.False(run.TryGetProperty("submissionId", out _));

        var submit = await api.PostAsync($"/api/problems/{ProblemSlug}/submit", new { language = "csharp", code = solution });
        Assert.Equal("accepted", submit.GetProperty("verdict").GetString());
        Assert.Equal(submit.GetProperty("totalCount").GetInt32(), submit.GetProperty("passedCount").GetInt32());

        var wrong = await api.PostAsync(
            $"/api/problems/{ProblemSlug}/submit",
            new { language = "javascript", code = "function twoSum(nums, target) { return [0, 1]; }" });
        Assert.Equal("wrongAnswer", wrong.GetProperty("verdict").GetString());

        var broken = await api.PostAsync($"/api/problems/{ProblemSlug}/submit", new { language = "typescript", code = "function twoSum(: {" });
        Assert.Equal("compileError", broken.GetProperty("verdict").GetString());

        var submissions = await api.GetAsync($"/api/problems/{ProblemSlug}/submissions");
        Assert.Equal(3, submissions.GetArrayLength());

        var problem = await api.GetAsync($"/api/problems/{ProblemSlug}");
        Assert.Equal("solved", problem.GetProperty("status").GetString());

        var dashboard = await api.GetAsync("/api/me/dashboard");
        Assert.Equal(1, dashboard.GetProperty("problems").GetProperty("solved").GetInt32());
    }

    [Fact]
    public async Task Submissions_are_private_to_their_owner()
    {
        var owner = await factory.CreateSessionAsync();
        await owner.RegisterAsync();
        var submitted = await owner.PostAsync(
            $"/api/problems/{ProblemSlug}/submit",
            new { language = "javascript", code = "function twoSum(nums, target) { return []; }" });
        var id = submitted.GetProperty("submissionId").GetString();

        Assert.Equal(JsonValueKind.String, (await owner.GetAsync($"/api/submissions/{id}")).GetProperty("code").ValueKind);

        var stranger = await factory.CreateSessionAsync();
        await stranger.RegisterAsync();
        using var response = await stranger.GetRawAsync($"/api/submissions/{id}");

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal(0, (await stranger.GetAsync($"/api/problems/{ProblemSlug}/submissions")).GetArrayLength());
    }

    [Fact]
    public async Task Unsupported_language_is_a_validation_error()
    {
        var api = await factory.CreateSessionAsync();
        await api.RegisterAsync();

        using var response = await api.SendAsync(HttpMethod.Post, $"/api/problems/{ProblemSlug}/submit", new { language = "python", code = "print(1)" });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    // ------------------------------------------------------------ deneme alanı ve arama

    [Fact]
    public async Task Playground_runs_code_and_returns_output()
    {
        var api = await factory.CreateSessionAsync();
        await api.RegisterAsync();

        var result = await api.PostAsync(
            "/api/playground/run",
            new { language = "csharp", code = "Console.WriteLine($\"toplam: {Enumerable.Range(1, 4).Sum()} ğüşiöç\");" });

        Assert.Equal("completed", result.GetProperty("status").GetString());
        Assert.Contains("toplam: 10 ğüşiöç", result.GetProperty("stdout").GetString());
    }

    [Fact]
    public async Task Search_finds_content_and_ignores_too_short_queries()
    {
        var api = await factory.CreateSessionAsync();

        // Sorgu yeterince belirgin olmalı: arama en fazla 8 problem döndürür ve başlığında yalnızca
        // "toplam" geçen problem sayısı bu sınırı aşıyor.
        var hits = await api.GetAsync("/api/search?q=" + Uri.EscapeDataString("sayının toplamı"));
        Assert.Contains(hits.GetProperty("problems").EnumerateArray(), hit => hit.GetProperty("slug").GetString() == ProblemSlug);

        var empty = await api.GetAsync("/api/search?q=a");
        Assert.Equal(0, empty.GetProperty("lessons").GetArrayLength());

        // LIKE joker karakterleri ve tsquery sözdizimi hataya yol açmamalı.
        var hostile = await api.GetAsync("/api/search?q=" + Uri.EscapeDataString("%_'\"\\ & | ! ( :*"));
        Assert.Equal(JsonValueKind.Array, hostile.GetProperty("lessons").ValueKind);
    }

    [Fact]
    public async Task Health_endpoints_respond()
    {
        var api = await factory.CreateSessionAsync();

        using var live = await api.GetRawAsync("/health/live");
        using var ready = await api.GetRawAsync("/health/ready");

        Assert.Equal(HttpStatusCode.OK, live.StatusCode);
        Assert.Equal(HttpStatusCode.OK, ready.StatusCode);
    }

    // ------------------------------------------------------------ dil

    private static async Task<ApiSession> EnglishSessionAsync(ApiFactory factory)
    {
        var api = await factory.CreateSessionAsync();
        api.Client.DefaultRequestHeaders.AcceptLanguage.ParseAdd("en-US,en;q=0.9");
        return api;
    }

    [Fact]
    public async Task Content_is_served_in_english_when_the_client_asks_for_it()
    {
        var turkish = await factory.CreateSessionAsync();
        var english = await EnglishSessionAsync(factory);

        var trTrack = await turkish.GetAsync("/api/tracks/algoritmalar");
        var enTrack = await english.GetAsync("/api/tracks/algoritmalar");
        Assert.Equal("Algoritmalar ve Veri Yapıları", trTrack.GetProperty("title").GetString());
        Assert.Equal("Algorithms and Data Structures", enTrack.GetProperty("title").GetString());

        var enProblem = await english.GetAsync($"/api/problems/{ProblemSlug}");
        Assert.Equal("Two Sum", enProblem.GetProperty("title").GetString());
        var linkedList = await english.GetAsync("/api/problems/bagli-listeyi-ters-cevir");
        Assert.Contains("// ListNode is already defined:", linkedList.GetProperty("starterCode").GetProperty("csharp").GetString());

        var enQuizzes = await english.GetAsync("/api/quizzes");
        var trQuizzes = await turkish.GetAsync("/api/quizzes");
        Assert.NotEqual(trQuizzes[0].GetProperty("title").GetString(), enQuizzes[0].GetProperty("title").GetString());

        var hits = await english.GetAsync("/api/search?q=" + Uri.EscapeDataString("two sum"));
        Assert.Contains(hits.GetProperty("problems").EnumerateArray(), hit => hit.GetProperty("slug").GetString() == ProblemSlug);
    }

    [Fact]
    public async Task Error_messages_follow_the_request_language()
    {
        var api = await EnglishSessionAsync(factory);

        using var invalid = await api.SendAsync(HttpMethod.Post, "/api/auth/register", new { email = "invalid", password = "short", displayName = "A" });
        var problem = await ApiSession.ReadAsync(invalid);
        var messages = problem.GetProperty("errors").EnumerateObject().SelectMany(field => field.Value.EnumerateArray()).Select(m => m.GetString()!).ToList();

        Assert.Contains("Enter a valid email address.", messages);
        Assert.DoesNotContain(messages, message => message.Contains("Parola", StringComparison.Ordinal));

        using var login = await api.SendAsync(HttpMethod.Post, "/api/auth/login", new { email = "nobody@example.com", password = "whatever-password" });
        Assert.Equal("Incorrect email or password.", (await ApiSession.ReadAsync(login)).GetProperty("title").GetString());
    }
}
