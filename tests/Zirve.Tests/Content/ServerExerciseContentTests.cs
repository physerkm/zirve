using Zirve.Api.Content;
using Zirve.Api.Features.Catalog;
using Zirve.Api.Features.Exercises;
using Zirve.Api.Infrastructure;
using Zirve.Shared.Execution;
using Zirve.Shared.Problems;
using Zirve.Tests.Runner;

namespace Zirve.Tests.Content;

/// <summary>
/// Sunucuda çalışan ders alıştırmaları (C# ve Dart) burada, gerçek Runner'la sınanır: örnek çözüm (Türkçe ve
/// İngilizce) bütün denetimleri geçmeli, başlangıç kodu derlenmeli ama geçmemeli. Diğer dillerin alıştırmaları
/// web/tests altında sınanır.
/// </summary>
public sealed class ServerExerciseContentTests(RunnerFixture runner) : IClassFixture<RunnerFixture>
{
    private static readonly Lazy<List<(string Label, ExerciseContent Exercise)>> Exercises = new(() =>
        [
            .. ContentLoader.Load(ContentLoader.ResolveRoot(configuredPath: null, AppContext.BaseDirectory)).Tracks
                .SelectMany(track => track.Modules.SelectMany(module => module.Lessons.SelectMany(lesson =>
                    (lesson.Exercises ?? []).Select((exercise, index) =>
                        ($"{exercise.Language}: {track.Slug}/{lesson.Slug} › {index + 1}. {exercise.Title}", exercise)))))
                .Where(item => Languages.ServerExercises.Contains(item.exercise.Language)),
        ]);

    public static TheoryData<string> Labels() => [.. Exercises.Value.Select(item => item.Label)];

    /// <summary>Runner'a giden isteği ve son sonucun durumunu kaydeder; derleme hatası böylece dilden bağımsız anlaşılır.</summary>
    private sealed class FixtureRunner(RunnerFixture fixture) : ICodeRunner
    {
        public ExecutionStatus? LastStatus { get; private set; }

        public async Task<ExecutionResult> ExecuteAsync(ExecutionRequest request, CancellationToken cancellationToken)
        {
            var result = await fixture.Service.ExecuteAsync(request, cancellationToken);
            LastStatus = result.Status;
            return result;
        }
    }

    private static LessonExercise ToLesson(ExerciseContent exercise) => new(
        exercise.Section, exercise.Title, exercise.Language, exercise.Instructions, exercise.Starter, exercise.Solution, exercise.Setup,
        [.. exercise.Checks.Select(check => new LessonExerciseCheck(check.Name, check.Kind, check.Value))], exercise.Hints);

    [Fact]
    public void There_are_csharp_exercises() => Assert.Contains(Exercises.Value, item => item.Exercise.Language == Languages.CSharp);

    [Theory]
    [MemberData(nameof(Labels))]
    public async Task Solution_passes_and_starter_does_not(string label)
    {
        var content = Exercises.Value.Single(item => item.Label == label).Exercise;
        Assert.SkipWhen(content.Language == Languages.Dart && !DartExerciseExecutionTests.Available, DartExerciseExecutionTests.SkipReason);

        var exercise = ToLesson(content);
        var english = content.English;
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
            Assert.True(codeRunner.LastStatus != ExecutionStatus.CompileError, $"Başlangıç kodu derlenmedi: {result.Error?.Message}");
            Assert.Contains(result.Checks!, check => !check.Passed);

            // Denetimlerin kullandığı adlar başlangıç kodunda tanımlı olmalı; yoksa öğrenci derleme hatası görür.
            Assert.DoesNotContain(result.Checks!, check => check.Error?.StartsWith("Denetim derlenemedi", StringComparison.Ordinal) == true);
        }
    }
}
