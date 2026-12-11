using Zirve.Shared.Execution;

namespace Zirve.Runner.Execution;

/// <summary>
/// Alıştırma koşucularının (C# ve Dart) ortak çıktı protokolünü ham sonuca dönüştürür: ilk nonce işaretinden öncesi
/// kullanıcının çıktısıdır; sonrası denetim sonuçları (bkz. CSharp/Harness/ExerciseHarness.cs).
/// </summary>
internal static class ExerciseOutput
{
    /// <param name="checkErrors">Derlenemediği için programdan çıkarılan denetimler (sıra → derleyici iletisi).</param>
    /// <param name="describeCrash">Koşucu bir hata bildirmeden biten süreç için dile özgü açıklama.</param>
    public static RawExecution Build(
        ProcessOutcome outcome, string nonce, IReadOnlyDictionary<int, string> checkErrors, Func<ProcessOutcome, string> describeCrash)
    {
        // Koşucunun ilk işaretinden öncesi kullanıcı kodunun çıktısıdır; işaret her zaman yeni bir satırda başlar.
        var stdout = outcome.Stdout.Replace("\r\n", "\n", StringComparison.Ordinal);
        var marker = stdout.IndexOf(nonce, StringComparison.Ordinal);
        var userOutput = marker < 0 ? stdout : stdout[..marker];
        if (marker >= 0 && userOutput.EndsWith('\n'))
        {
            userOutput = userOutput[..^1];
        }

        var parsed = marker < 0 ? null : HarnessOutput.Parse(stdout[marker..], nonce);
        var done = parsed?.Done == true;

        var tests = (parsed?.Tests ?? []).ToList();
        tests.AddRange(checkErrors.Select(pair => new RawTestResult
        {
            Id = pair.Key,
            Error = RunnerText.T("Denetim derlenemedi: ", "The check could not be compiled: ") + pair.Value,
        }));

        return new RawExecution
        {
            Status = outcome switch
            {
                { OutputLimitExceeded: true } => ExecutionStatus.OutputLimit,
                { TimedOut: true } => ExecutionStatus.Timeout,
                _ when !done => ExecutionStatus.RuntimeError,
                _ => ExecutionStatus.Completed,
            },
            Message = done ? null : parsed?.Crash?.Message ?? describeCrash(outcome),
            ErrorLine = done ? null : parsed?.Crash?.Line,
            ChecksStarted = parsed?.ChecksStarted == true,
            Tests = tests,
            Stdout = userOutput,
            Stderr = done ? null : Truncate(outcome.Stderr, 2000),
            DurationMs = outcome.Duration.TotalMilliseconds,
        };
    }

    public static string? Truncate(string? text, int max) =>
        string.IsNullOrEmpty(text) ? null : text.Length <= max ? text : text[..max] + "…";
}
