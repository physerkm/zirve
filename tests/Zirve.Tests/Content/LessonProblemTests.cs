using Zirve.Api.Content;

namespace Zirve.Tests.Content;

/// <summary>
/// Derslerin sonunda önerilen problemler (ders ön bilgisindeki <c>problems</c> alanı). Liste
/// scripts/suggest-lesson-problems.mjs ile etiketlerden önerilir ve elle gözden geçirilir; burada kuralları sınanır.
/// </summary>
public sealed class LessonProblemTests : IDisposable
{
    private static readonly Lazy<ContentBundle> Bundle = new(() =>
        ContentLoader.Load(ContentLoader.ResolveRoot(configuredPath: null, AppContext.BaseDirectory)));

    private readonly string _root = Path.Combine(Path.GetTempPath(), "zirve-lesson-problems-" + Guid.NewGuid().ToString("N"));

    public void Dispose()
    {
        if (Directory.Exists(_root))
        {
            Directory.Delete(_root, recursive: true);
        }
    }

    [Fact]
    public void Algorithm_lessons_suggest_a_short_list_of_existing_problems()
    {
        var problems = Bundle.Value.Problems.ToDictionary(problem => problem.Slug);
        var lessons = Bundle.Value.Tracks.Single(track => track.Slug == "algoritmalar")
            .Modules.SelectMany(module => module.Lessons)
            .Where(lesson => lesson.Problems.Count > 0)
            .ToList();

        // Karmaşıklık analizi dışındaki bütün algoritma dersleri pratik problemi önerir.
        Assert.True(lessons.Count >= 6, $"Problem öneren algoritma dersi sayısı: {lessons.Count}");
        Assert.All(lessons, lesson =>
        {
            Assert.InRange(lesson.Problems.Count, 3, 5);
            Assert.All(lesson.Problems, slug => Assert.True(problems.ContainsKey(slug), $"{lesson.Slug}: '{slug}' yok."));

            // Liste kolay bir problemle başlar ve kolaydan zora sıralıdır.
            var difficulties = lesson.Problems.Select(slug => problems[slug].Difficulty).ToList();
            Assert.Equal(difficulties.Order(), difficulties);
        });
    }

    [Fact]
    public void Each_problem_is_suggested_by_at_most_one_lesson()
    {
        // Bir problem, gerektirdiği en ileri dersin önerisidir; aynı problem iki derste tekrar edilmez.
        var repeated = Bundle.Value.Tracks
            .SelectMany(track => track.Modules)
            .SelectMany(module => module.Lessons)
            .SelectMany(lesson => lesson.Problems)
            .GroupBy(slug => slug)
            .Where(group => group.Count() > 1)
            .Select(group => group.Key);

        Assert.Empty(repeated);
    }

    [Fact]
    public void Loader_reports_unknown_and_repeated_problems()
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
            problems: [olmayan-problem, olmayan-problem]
            ---
            ## Birinci bölüm

            Metin.
            """);

        var error = Assert.Throws<ContentException>(() => ContentLoader.Load(_root));

        Assert.Contains(error.Errors, e => e.Contains("'olmayan-problem' adlı problem bulunamadı", StringComparison.Ordinal));
        Assert.Contains(error.Errors, e => e.Contains("'olmayan-problem' problemi listede birden çok kez geçiyor", StringComparison.Ordinal));
    }

    private void Write(string relativePath, string content)
    {
        var path = Path.Combine(_root, relativePath);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        File.WriteAllText(path, content);
    }
}
