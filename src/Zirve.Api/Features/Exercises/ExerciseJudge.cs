using System.Text.RegularExpressions;
using Zirve.Api.Features.Catalog;
using Zirve.Api.Infrastructure;
using Zirve.Shared.Execution;
using Zirve.Shared.Problems;

namespace Zirve.Api.Features.Exercises;

/// <summary>Konsol çıktısının bir satırı; arayüzdeki tarayıcı alıştırmalarının biçimiyle aynıdır.</summary>
public sealed record ExerciseLog(string Level, string Text);

public sealed record ExerciseError(string Message, int? Line);

public sealed record ExerciseCheckResult(
    string Name,
    string Kind,
    bool Passed,
    bool? Skipped = null,
    string? Error = null,
    string? Expected = null,
    string? Actual = null);

/// <summary>
/// Sunucuda çalışan alıştırmanın sonucu. Biçim, tarayıcıda çalışan alıştırmalarınkiyle (web/src/lib/exercises/execute.ts,
/// ExerciseRunResult) aynıdır; böylece arayüz iki yolu aynı biçimde gösterir.
/// </summary>
public sealed record ExerciseRunResponse(
    IReadOnlyList<ExerciseLog> Logs,
    ExerciseError? Error,
    IReadOnlyList<ExerciseCheckResult>? Checks,
    bool TimedOut);

/// <summary>
/// Sunucuda çalışan (C# ve Dart) ders alıştırmalarını Runner'da çalıştırır ve denetler: "test" denetimleri Runner'da kullanıcının koduyla aynı
/// programda, "output" (beklenen çıktı) ve "pattern" (kodda aranan düzenli ifade) denetimleri burada değerlendirilir.
/// </summary>
public static class ExerciseJudge
{
    private static readonly TimeSpan PatternTimeout = TimeSpan.FromSeconds(1);

    public static async Task<ExerciseRunResponse> RunAsync(
        LessonExercise exercise, string code, bool check, ICodeRunner runner, CancellationToken cancellationToken)
    {
        var tests = check ? exercise.Checks.Where(c => c.Kind == "test").ToList() : [];

        var result = await runner.ExecuteAsync(
            new ExecutionRequest
            {
                Language = exercise.Language,
                Mode = ExecutionMode.Exercise,
                Code = code,
                Checks = [.. tests.Select(test => test.Value)],
                Setup = exercise.Setup,
            },
            cancellationToken);

        var output = result.Stdout ?? string.Empty;
        var logs = SplitLines(output).Select(line => new ExerciseLog("log", line)).ToList();

        // Runner, denetimler sırasında biten çalıştırmalarda iletiyi sorumlu denetime taşır; ileti kaldıysa kod bitmedi.
        var timedOut = result.Status == ExecutionStatus.Timeout && result.Message is not null;
        var error = result.Status switch
        {
            ExecutionStatus.CompileError => CompileError(result.Diagnostics),
            ExecutionStatus.Completed or ExecutionStatus.Timeout => null,
            _ when result.Message is null => null,
            _ => new ExerciseError(result.Message, result.ErrorLine),
        };

        if (!check)
        {
            return new ExerciseRunResponse(logs, error, null, timedOut);
        }

        var codeFailed = error is not null || timedOut;
        var actualOutput = Normalize(output);
        var checks = new List<ExerciseCheckResult>(exercise.Checks.Count);
        var testIndex = 0;

        foreach (var item in exercise.Checks)
        {
            switch (item.Kind)
            {
                case "pattern":
                    checks.Add(new ExerciseCheckResult(item.Name, item.Kind, Matches(item.Value, code)));
                    break;

                case "test":
                    var outcome = result.Tests.FirstOrDefault(test => test.Id == testIndex);
                    testIndex++;
                    checks.Add(outcome is null || outcome.Status == TestStatus.Skipped || result.Status == ExecutionStatus.CompileError
                        ? new ExerciseCheckResult(item.Name, item.Kind, false, Skipped: true)
                        : new ExerciseCheckResult(
                            item.Name,
                            item.Kind,
                            outcome.Status == TestStatus.Passed,
                            Error: outcome.Status switch
                            {
                                TestStatus.Timeout => outcome.Error ?? Localization.Text("Denetim zamanında bitmedi.", "The check did not finish in time."),
                                TestStatus.Error => outcome.Error,
                                _ => null,
                            }));
                    break;

                default:
                    if (codeFailed)
                    {
                        checks.Add(new ExerciseCheckResult(item.Name, item.Kind, false, Skipped: true));
                        break;
                    }

                    var expected = Normalize(item.Value);
                    checks.Add(new ExerciseCheckResult(item.Name, item.Kind, expected == actualOutput, Expected: expected, Actual: actualOutput));
                    break;
            }
        }

        return new ExerciseRunResponse(logs, error, checks, timedOut);
    }

    private static ExerciseError CompileError(IReadOnlyList<CompileDiagnostic> diagnostics)
    {
        var message = string.Join('\n', diagnostics.Select(d =>
            d.Line > 0 ? $"{Localization.Text("Satır", "Line")} {d.Line}: {d.Message}" : d.Message));

        return new ExerciseError(
            message.Length > 0 ? message : Localization.Text("Kod derlenemedi.", "The code could not be compiled."),
            diagnostics.FirstOrDefault(d => d.Line > 0)?.Line);
    }

    private static bool Matches(string pattern, string code)
    {
        try
        {
            return Regex.IsMatch(code, pattern, RegexOptions.None, PatternTimeout);
        }
        catch (RegexMatchTimeoutException)
        {
            return false;
        }
    }

    private static IEnumerable<string> SplitLines(string output)
    {
        var text = output.Replace("\r\n", "\n", StringComparison.Ordinal);
        if (text.EndsWith('\n'))
        {
            text = text[..^1];
        }

        return text.Length == 0 ? [] : text.Split('\n');
    }

    /// <summary>Tarayıcıdaki karşılaştırmayla aynı: satır sonları birleştirilir, satır sonu boşlukları ve baş/son boşluk atılır.</summary>
    internal static string Normalize(string text) =>
        Regex.Replace(text.Replace("\r\n", "\n", StringComparison.Ordinal), "[ \t]+$", string.Empty, RegexOptions.Multiline).Trim();
}
