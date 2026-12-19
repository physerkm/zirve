using Zirve.Api.Content;

namespace Zirve.Tests.Content;

/// <summary>
/// Ders alıştırmalarının biçimini doğrular. Alıştırmalar tarayıcıda çalıştığı için çözümlerin denetimleri
/// gerçekten geçtiği web/tests/exercises.content.test.ts içinde sınanır; burada yükleyicinin kuralları sınanır.
/// </summary>
public sealed class ExerciseContentTests : IDisposable
{
    private static readonly Lazy<ContentBundle> Bundle = new(() =>
        ContentLoader.Load(ContentLoader.ResolveRoot(configuredPath: null, AppContext.BaseDirectory)));

    private readonly string _root = Path.Combine(Path.GetTempPath(), "zirve-exercises-" + Guid.NewGuid().ToString("N"));

    public void Dispose()
    {
        if (Directory.Exists(_root))
        {
            Directory.Delete(_root, recursive: true);
        }
    }

    private static IEnumerable<(string Lesson, ExerciseContent Exercise)> AllExercises() =>
        Bundle.Value.Tracks.SelectMany(track => track.Modules.SelectMany(module => module.Lessons
            .SelectMany(lesson => (lesson.Exercises ?? []).Select(exercise => ($"{track.Slug}/{lesson.Slug}", exercise)))));

    [Fact]
    public void Exercises_are_loaded_and_point_to_a_lesson_section()
    {
        var lessons = Bundle.Value.Tracks.SelectMany(track => track.Modules.SelectMany(module => module.Lessons)).ToList();

        Assert.NotEmpty(AllExercises());
        Assert.All(lessons.Where(lesson => lesson.Exercises is not null), lesson =>
        {
            var sections = ContentLoader.SectionHeadings(lesson.Markdown).Count;
            Assert.All(lesson.Exercises!, exercise => Assert.InRange(exercise.Section, 0, sections - 1));
        });
    }

    [Fact]
    public void Every_exercise_has_an_english_translation_with_the_same_shape()
    {
        Assert.All(AllExercises(), item =>
        {
            Assert.True(item.Exercise.English is not null, $"{item.Lesson} › {item.Exercise.Title}: İngilizce çevirisi yok.");
            Assert.Equal(item.Exercise.Checks.Count, item.Exercise.English.CheckNames.Count);
            Assert.Equal(item.Exercise.Hints.Count, item.Exercise.English.Hints.Count);
        });
    }

    [Fact]
    public void Choice_questions_have_a_valid_answer_and_translated_options()
    {
        var questions = AllExercises().Where(item => item.Exercise.Type == ExerciseTypes.Choice).ToList();

        Assert.NotEmpty(questions);
        Assert.All(questions, item =>
        {
            var choice = item.Exercise.Choice!;
            Assert.InRange(choice.Answer, 0, choice.Options.Count - 1);
            Assert.Equal(choice.Options.Count, item.Exercise.English!.Options!.Count);
            Assert.False(string.IsNullOrWhiteSpace(item.Exercise.English.Explanation), $"{item.Lesson} › {item.Exercise.Title}: İngilizce açıklama yok.");
        });
    }

    [Fact]
    public void Section_headings_ignore_code_fences()
    {
        const string markdown = "Giriş\n\n## Bir\n```bash\n## yorum\n```\n### Alt\n## İki\n";

        Assert.Equal(["Bir", "İki"], ContentLoader.SectionHeadings(markdown));
    }

    [Fact]
    public void Loader_reports_every_problem_in_a_broken_exercise_file()
    {
        Write("tracks.yaml", """
            - slug: yol
              title: Yol
              description: Açıklama
              icon: code
              accent: blue
              category: diller
              modules:
                - slug: bolum
                  title: Bölüm
            """);
        Write("lessons/yol/bolum/01-ders.md", """
            ---
            title: Ders
            summary: Özet
            level: beginner
            ---
            ## Birinci bölüm

            Metin.
            """);
        Write("exercises/yol/bolum/01-ders.yaml", """
            exercises:
              - section: Olmayan bölüm
                title: Bozuk
                language: python
                instructions: Yap.
                solution: x
                checks:
                  - name: İki tür birden
                    test: 'true'
                    output: '1'
                  - name: Bozuk kalıp
                    pattern: '('
              - section: Birinci bölüm
                title: Denetimsiz
                instructions: Yap.
                solution: x
              - section: Birinci bölüm
                title: Dile uymayan denetimler
                language: html
                instructions: Yap.
                solution: <p>x</p>
                setup: gizli
                checks:
                  - name: HTML'de çıktı olmaz
                    output: x
              - section: Birinci bölüm
                title: Bozuk SQL sonucu
                language: sql
                instructions: Yap.
                solution: SELECT 1;
                checks:
                  - name: Sıra belirtilmemiş
                    result: sırasız
              - section: Birinci bölüm
                type: choice
                title: Bozuk soru
                question: Hangisi?
                options: [Tek seçenek]
                answer: 1
                solution: x
              - section: Birinci bölüm
                type: choice
                title: Cevabı olmayan soru
                question: Hangisi?
                options: [A, B]
                answer: 3
                why: Çünkü.
              - section: Birinci bölüm
                type: quiz
                title: Bilinmeyen tür
              - section: Birinci bölüm
                title: Yalnızca sunucuda çalışan JavaScript
                serverOnly: true
                instructions: Yap.
                solution: x
                checks:
                  - name: Çalışır
                    test: 'true'
            """);
        Write("exercises/yol/bolum/02-olmayan.yaml", "exercises: []");

        var error = Assert.Throws<ContentException>(() => ContentLoader.Load(_root));

        Assert.Contains(error.Errors, e => e.Contains("'## Olmayan bölüm' başlığı yok", StringComparison.Ordinal));
        Assert.Contains(error.Errors, e => e.Contains("language javascript, typescript, html, sql, csharp, dart değerlerinden biri olmalı", StringComparison.Ordinal));
        Assert.Contains(error.Errors, e => e.Contains("html alıştırmalarında setup kullanılmaz", StringComparison.Ordinal));
        Assert.Contains(error.Errors, e => e.Contains("html alıştırmalarında 'output' denetimi kullanılamaz", StringComparison.Ordinal));
        Assert.Contains(error.Errors, e => e.Contains("result 'ordered' (sıra önemli) ya da 'unordered' olmalı", StringComparison.Ordinal));
        Assert.Contains(error.Errors, e => e.Contains("yalnızca biri dolu olmalı", StringComparison.Ordinal));
        Assert.Contains(error.Errors, e => e.Contains("geçerli bir düzenli ifade değil", StringComparison.Ordinal));
        Assert.Contains(error.Errors, e => e.Contains("alıştırma 2: en az bir denetim", StringComparison.Ordinal));
        Assert.Contains(error.Errors, e => e.Contains("02-olmayan.yaml: Türkçe karşılığı olan bir ders yok", StringComparison.Ordinal));
        Assert.Contains(error.Errors, e => e.Contains("alıştırma 5: 2 ile 6 arasında, boş olmayan seçenek", StringComparison.Ordinal));
        Assert.Contains(error.Errors, e => e.Contains("alıştırma 5: 'why' alanı zorunlu", StringComparison.Ordinal));
        Assert.Contains(error.Errors, e => e.Contains("alıştırma 5: sorularda yalnızca section, title", StringComparison.Ordinal));
        Assert.Contains(error.Errors, e => e.Contains("alıştırma 6: answer 1 ile 2 arasında", StringComparison.Ordinal));
        Assert.Contains(error.Errors, e => e.Contains("alıştırma 7: type 'code'", StringComparison.Ordinal));
        Assert.Contains(error.Errors, e => e.Contains("alıştırma 8: serverOnly yalnızca csharp alıştırmalarında kullanılır", StringComparison.Ordinal));
    }

    [Fact]
    public void Exercises_attach_to_the_lesson_with_their_english_text()
    {
        Write("tracks.yaml", """
            - slug: yol
              title: Yol
              description: Açıklama
              icon: code
              accent: blue
              category: diller
              modules:
                - slug: bolum
                  title: Bölüm
            """);
        Write("lessons/yol/bolum/01-ders.md", "---\ntitle: Ders\nsummary: Özet\nlevel: beginner\n---\nGiriş\n\n## Bir\n\n## İki\n");
        Write("en/lessons/yol/bolum/01-ders.md", "---\ntitle: Lesson\nsummary: Summary\n---\nIntro\n\n## One\n\n## Two\n");
        Write("exercises/yol/bolum/01-ders.yaml", """
            exercises:
              - section: İki
                title: Topla
                instructions: Yaz.
                starter: |
                  // başla
                solution: |
                  const topla = (a, b) => a + b;
                checks:
                  - name: Toplar
                    test: topla(1, 2) === 3
                hints: [İpucu]
            """);
        Write("en/exercises/yol/bolum/01-ders.yaml", """
            exercises:
              - title: Add
                instructions: Write it.
                checks: [Adds]
                hints: [Hint]
                starter: |
                  // start
            """);

        var lesson = ContentLoader.Load(_root).Tracks.Single().Modules.Single().Lessons.Single();
        var exercise = Assert.Single(lesson.Exercises!);

        Assert.Equal(1, exercise.Section);
        Assert.Equal("javascript", exercise.Language);
        Assert.Equal("// başla", exercise.Starter);
        Assert.Equal(new ExerciseCheck("Toplar", "test", "topla(1, 2) === 3"), Assert.Single(exercise.Checks));
        Assert.NotNull(exercise.English);
        Assert.Equal("Add", exercise.English.Title);
        Assert.Equal(["Adds"], exercise.English.CheckNames);
        Assert.Equal("// start", exercise.English.Starter);
        Assert.Null(exercise.English.Solution);
        Assert.False(exercise.ServerOnly);
    }

    [Fact]
    public void Server_only_csharp_exercises_are_marked_and_the_rest_run_in_the_browser_too()
    {
        var csharp = AllExercises().Where(item => item.Exercise.Language == "csharp" && item.Exercise.Type == ExerciseTypes.Code).ToList();

        // Bellek ayırmayı ölçen alıştırma tarayıcıdaki yorumlayıcıda farklı sonuç verir (src/Zirve.BrowserRunner/README.md).
        Assert.Contains(csharp, item => item.Exercise.ServerOnly && item.Exercise.Title == "Kutulamayan sözlük anahtarı");
        Assert.Contains(csharp, item => !item.Exercise.ServerOnly);
        Assert.All(AllExercises().Where(item => item.Exercise.ServerOnly), item => Assert.Equal("csharp", item.Exercise.Language));
    }

    private void Write(string relativePath, string content)
    {
        var path = Path.Combine(_root, relativePath);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        File.WriteAllText(path, content);
    }
}
