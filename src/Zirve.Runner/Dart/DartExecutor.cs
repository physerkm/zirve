using System.Diagnostics;
using System.Globalization;
using Microsoft.Extensions.Options;
using Zirve.Runner.Execution;
using Zirve.Shared.Execution;

namespace Zirve.Runner.Dart;

/// <summary>
/// Dart ders alıştırmalarını çalıştırır: kod önce <c>dart compile kernel</c> ile derlenir (derleyici kullanıcı kodunu
/// çalıştırmaz), sonra derlenmiş program ayrı bir <c>dart</c> sürecinde süre, bellek ve çıktı sınırlarıyla çalışır.
/// İki adım da aynı yalıtım yuvasında, Runner'ın ortam değişkenleri temizlenmiş olarak çalışır.
/// </summary>
public sealed class DartExecutor
{
    private const string KernelFile = "main.dill";
    private const int MaxDiagnostics = 20;

    private readonly RunnerOptions _options;
    private readonly WorkDirectory _workDirectory;
    private readonly Sandbox _sandbox;
    private readonly string _dartPath;

    public DartExecutor(IOptions<RunnerOptions> options, WorkDirectory workDirectory, Sandbox sandbox)
    {
        _options = options.Value;
        _workDirectory = workDirectory;
        _sandbox = sandbox;
        _dartPath = ExecutableLocator.Resolve(_options.DartPath);
    }

    public async Task<RawExecution> ExecuteAsync(ExecutionRequest request, SandboxLease? lease, CancellationToken cancellationToken)
    {
        if (!File.Exists(_dartPath))
        {
            return new RawExecution
            {
                Status = ExecutionStatus.InternalError,
                Message = RunnerText.T(
                    "Dart SDK bulunamadı; Dart alıştırmaları bu sunucuda çalıştırılamıyor.",
                    "The Dart SDK wasn't found; Dart exercises can't run on this server."),
            };
        }

        var directory = _workDirectory.Create();

        try
        {
            var failedChecks = new Dictionary<int, string>();
            var compileTime = TimeSpan.Zero;

            while (true)
            {
                var (files, violations) = DartProgram.Build(request.Code, request.Checks, failedChecks.Keys.ToHashSet(), request.Setup);
                if (files is null)
                {
                    return RawExecution.CompileError(violations);
                }

                await File.WriteAllTextAsync(Path.Combine(directory, DartProgram.SolutionFile), files.Solution, cancellationToken);
                await File.WriteAllTextAsync(Path.Combine(directory, DartProgram.EntryFile), files.Entry, cancellationToken);
                File.Delete(Path.Combine(directory, KernelFile));
                _sandbox.PrepareDirectory(directory, lease);

                var compile = await ProcessRunner.RunAsync(
                    Wrap(CompileStartInfo(directory), lease),
                    stdin: null,
                    TimeSpan.FromSeconds(_options.DartCompileTimeoutSeconds),
                    _options.MaxOutputBytes,
                    cancellationToken);
                compileTime += compile.Duration;

                if (compile.TimedOut)
                {
                    return new RawExecution
                    {
                        Status = ExecutionStatus.Timeout,
                        Message = RunnerText.T("Derleme süre sınırını aştı.", "Compilation exceeded the time limit."),
                        DurationMs = compileTime.TotalMilliseconds,
                    };
                }

                var errors = DartProgram.ParseErrors(compile.Stdout + "\n" + compile.Stderr);
                if (errors.Count == 0 && File.Exists(Path.Combine(directory, KernelFile)))
                {
                    break;
                }

                if (errors.Count == 0)
                {
                    var detail = ExerciseOutput.Truncate((compile.Stderr + "\n" + compile.Stdout).Trim(), 2000);
                    return RawExecution.CompileError(
                        [new CompileDiagnostic(0, 0, detail ?? RunnerText.T("Kod derlenemedi.", "The code could not be compiled."))]);
                }

                // Bütün hatalar belirli denetimlerin içindeyse o denetimler çıkarılıp yeniden derlenir.
                var blamed = errors.Select(error => (Error: error, Check: CheckOf(files, error))).ToList();
                if (blamed.All(item => item.Check >= 0))
                {
                    foreach (var (error, check) in blamed)
                    {
                        failedChecks.TryAdd(check, error.Message);
                    }

                    continue;
                }

                return RawExecution.CompileError(Diagnostics(files, blamed.Where(item => item.Check < 0).Select(item => item.Error)));
            }

            // Nonce komut satırında değil stdin'de taşınır: /proc/<pid>/cmdline herkese açıktır.
            var nonce = Guid.NewGuid().ToString("N");
            var outcome = await ProcessRunner.RunAsync(
                Wrap(RunStartInfo(directory), lease),
                nonce + "\n",
                TimeSpan.FromSeconds(_options.TestsTimeoutSeconds),
                _options.MaxOutputBytes,
                cancellationToken);

            return ExerciseOutput.Build(outcome, nonce, failedChecks, DescribeCrash);
        }
        finally
        {
            _workDirectory.Delete(directory);
        }
    }

    /// <summary>Hata bir denetimin satırlarındaysa o denetimin sırası; değilse -1.</summary>
    private static int CheckOf(DartProgramFiles files, DartCompileError error)
    {
        if (error.File != "solution")
        {
            return -1;
        }

        foreach (var (check, (first, last)) in files.CheckLines)
        {
            if (error.Line >= first && error.Line <= last)
            {
                return check;
            }
        }

        return -1;
    }

    /// <summary>Kullanıcının satırındaki hatalar o satırla, hazırlık kodundaki ya da koşucudaki hatalar satırsız gösterilir.</summary>
    private static List<CompileDiagnostic> Diagnostics(DartProgramFiles files, IEnumerable<DartCompileError> errors)
    {
        var result = new List<CompileDiagnostic>();

        foreach (var error in errors)
        {
            if (error.File == "solution" && error.Line <= files.UserLines)
            {
                var column = error.Line == files.Shift.Line && error.Column > files.Shift.Column
                    ? Math.Max(files.Shift.Column, error.Column - files.Shift.Length)
                    : error.Column;
                result.Add(new CompileDiagnostic(error.Line, column, error.Message));
            }
            else
            {
                result.Add(new CompileDiagnostic(0, 0, RunnerText.T("Alıştırma derlenemedi: ", "The exercise could not be compiled: ") + error.Message));
            }

            if (result.Count >= MaxDiagnostics)
            {
                break;
            }
        }

        return [.. result.Distinct()];
    }

    private ProcessStartInfo CompileStartInfo(string directory)
    {
        var startInfo = CreateStartInfo(directory);
        startInfo.ArgumentList.Add("compile");
        startInfo.ArgumentList.Add("kernel");
        startInfo.ArgumentList.Add(DartProgram.EntryFile);
        startInfo.ArgumentList.Add("-o");
        startInfo.ArgumentList.Add(KernelFile);
        return startInfo;
    }

    private ProcessStartInfo RunStartInfo(string directory)
    {
        var startInfo = CreateStartInfo(directory);
        startInfo.ArgumentList.Add($"--old_gen_heap_size={_options.MemoryLimitMb.ToString(CultureInfo.InvariantCulture)}");
        startInfo.ArgumentList.Add(KernelFile);
        return startInfo;
    }

    private ProcessStartInfo Wrap(ProcessStartInfo startInfo, SandboxLease? lease) =>
        _sandbox.Wrap(startInfo, lease, _options.Isolation.DartProcessMemoryMb);

    private ProcessStartInfo CreateStartInfo(string directory)
    {
        // Göreli yollar: çalışma klasörünün adı komut satırında (herkese açık) görünmesin.
        var startInfo = new ProcessStartInfo(_dartPath) { WorkingDirectory = directory };

        // Runner'ın ortam değişkenleri (bağlantı dizeleri, anahtarlar) kullanıcı koduna sızmasın.
        var environment = startInfo.Environment;
        var systemRoot = environment.TryGetValue("SystemRoot", out var value) ? value : null;
        environment.Clear();

        if (!string.IsNullOrEmpty(systemRoot))
        {
            environment["SystemRoot"] = systemRoot;
        }

        environment[RunnerText.EnvironmentVariable] = RunnerText.Locale;
        environment["TEMP"] = directory;
        environment["TMP"] = directory;
        environment["TMPDIR"] = directory;
        environment["HOME"] = directory;
        environment["NO_COLOR"] = "1";

        return startInfo;
    }

    private static string DescribeCrash(ProcessOutcome outcome)
    {
        if (outcome.OutputLimitExceeded)
        {
            return RunnerText.T("Çıktı sınırı aşıldı.", "Output limit exceeded.");
        }

        if (outcome.TimedOut)
        {
            return RunnerText.T("Süre sınırı aşıldı.", "Time limit exceeded.");
        }

        if (outcome.Stderr.Contains("Out of Memory", StringComparison.OrdinalIgnoreCase)
            || outcome.Stderr.Contains("Exhausted heap space", StringComparison.OrdinalIgnoreCase))
        {
            return RunnerText.T("Bellek sınırı aşıldı.", "Memory limit exceeded.");
        }

        var firstLine = outcome.Stderr.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).FirstOrDefault();
        return firstLine is null
            ? RunnerText.T(
                $"Program beklenmedik biçimde sonlandı (çıkış kodu {outcome.ExitCode}).",
                $"The program exited unexpectedly (exit code {outcome.ExitCode}).")
            : ExerciseOutput.Truncate(firstLine, 500)!;
    }
}
