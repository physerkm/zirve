using Zirve.Api.Content;
using Zirve.Api.Features.Catalog;
using Zirve.Api.Features.Exercises;
using Zirve.Api.Infrastructure;
using Zirve.Shared.Execution;
using Zirve.Tests.Runner;

namespace Zirve.Tests.Content;

/// <summary>
/// C# ders alıştırmaları sunucuda çalıştığı için burada, gerçek Runner'la sınanır: örnek çözüm (Türkçe ve İngilizce)
/// bütün denetimleri geçmeli, başlangıç kodu geçmemeli. Diğer dillerin alıştırmaları web/tests altında sınanır.
/// </summary>
public sealed class CSharpExerciseContentTests(RunnerFixture runner) : IClassFixture<RunnerFixture>
{
    private static readonly Lazy<List<(string Label, ExerciseContent Exercise)>> Exercises = new(() =>
        [
            .. ContentLoader.Load(ContentLoader.ResolveRoot(configuredPath: null, AppContext.BaseDirectory)).Tracks
                .SelectMany(track => track.Modules.SelectMany(module => module.Lessons.SelectMany(lesson =>
                    (lesson.Exercises ?? []).Select((exercise, index) => ($"{track.Slug}/{lesson.Slug} › {index + 1}. {exercise.Title}", exercise)))))
                .Where(item => item.exercise.Language == "csharp"),
        ]);

    public static TheoryData<string> Labels() => [.. Exercises.Value.Select(item => item.Label)];

    private sealed class FixtureRunner(RunnerFixture fixture) : ICodeRunner
    {
        public Task<ExecutionResult> ExecuteAsync(ExecutionRequest request, CancellationToken cancellationToken) =>
            fixture.Service.ExecuteAsync(request, cancellationToken);
    }

    private static LessonExercise ToLesson(ExerciseContent exercise) => new(
        exercise.Section, exercise.Title, exercise.Language, exercise.Instructions, exercise.Starter, exercise.Solution, exercise.Setup,
        [.. exercise.Checks.Select(check => new LessonExerciseCheck(check.Name, check.Kind, check.Value))], exercise.Hints);

    [Fact]
    public void There_are_csharp_exercises() => Assert.NotEmpty(Exercises.Value);

    [Theory]
    [MemberData(nameof(Labels))]
    public async Task Solution_passes_and_starter_does_not(string label)
    {
        var exercise = ToLesson(Exercises.Value.Single(item => item.Label == label).Exercise);
        var english = Exercises.Value.Single(item => item.Label == label).Exercise.English;
        var cancellation = TestContext.Current.CancellationToken;
        var codeRunner = new FixtureRunner(runner);

        foreach (var solution in new[] { exercise.Solution, english?.Solution }.OfType<string>().Distinct())
        {
            var result = await ExerciseJudge.RunAsync(exercise, solution, check: true, codeRunner, cancellation);

            Assert.True(result.Error is null, $"Çözüm hata verdi: {result.Error?.Message}");
            Assert.False(result.TimedOut, "Çözüm zamanında bitmedi.");
            Assert.Equal([], result.Checks!.Where(check => !check.Passed).Select(check => $"{check.Name}: {check.Error ?? check.Actual}"));
        }

        foreach (var starter in new[] { exercise.Starter, english?.Starter }.OfType<string>().Distinct())
        {
            var result = await ExerciseJudge.RunAsync(exercise, starter, check: true, codeRunner, cancellation);

            // Başlangıç kodu derlenmeli (öğrenci hatayla karşılaşmamalı) ama bütün denetimleri geçmemeli.
            Assert.DoesNotMatch(@"CS\d{4}", result.Error?.Message ?? string.Empty);
            Assert.Contains(result.Checks!, check => !check.Passed);

            // Denetimlerin kullandığı adlar başlangıç kodunda tanımlı olmalı; yoksa öğrenci derleme hatası görür.
            Assert.DoesNotContain(result.Checks!, check => check.Error is not null && System.Text.RegularExpressions.Regex.IsMatch(check.Error, @"CS\d{4}"));
        }
    }
}
