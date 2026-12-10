using System.Diagnostics;
using System.Globalization;
using System.Text.Json;
using Microsoft.Extensions.Options;
using Zirve.Runner.Execution;
using Zirve.Shared;
using Zirve.Shared.Execution;

namespace Zirve.Runner.CSharp;

/// <summary>C# kodunu derler ve ayrı bir <c>dotnet</c> sürecinde çalıştırır.</summary>
public sealed class CSharpExecutor
{
    private readonly CSharpCompiler _compiler;
    private readonly RunnerOptions _options;
    private readonly WorkDirectory _workDirectory;
    private readonly Sandbox _sandbox;
    private readonly string _dotnetPath;
    private readonly string _runtimeConfig;

    public CSharpExecutor(CSharpCompiler compiler, IOptions<RunnerOptions> options, WorkDirectory workDirectory, Sandbox sandbox)
    {
        _compiler = compiler;
        _options = options.Value;
        _workDirectory = workDirectory;
        _sandbox = sandbox;
        _dotnetPath = ExecutableLocator.ResolveDotnet(_options.DotnetPath);
        _runtimeConfig = BuildRuntimeConfig();
    }

    public async Task<RawExecution> ExecuteAsync(ExecutionRequest request, SandboxLease? lease, CancellationToken cancellationToken)
    {
        var compiled = request.Mode == ExecutionMode.Exercise
            ? _compiler.CompileExercise(request.Code, request.Checks, request.Setup, _options.EnforceCSharpApiRestrictions)
            : _compiler.Compile(request.Code, request.Mode, _options.EnforceCSharpApiRestrictions);
        if (!compiled.Success)
        {
            return RawExecution.CompileError(compiled.Diagnostics);
        }

        var directory = _workDirectory.Create();

        try
        {
            await File.WriteAllBytesAsync(Path.Combine(directory, "run.dll"), compiled.Assembly!, cancellationToken);
            await File.WriteAllTextAsync(Path.Combine(directory, "run.runtimeconfig.json"), _runtimeConfig, cancellationToken);

            _sandbox.PrepareDirectory(directory, lease);

            // Nonce komut satırında değil stdin'deki yükte taşınır: /proc/<pid>/cmdline herkese açıktır.
            var nonce = Guid.NewGuid().ToString("N");
            var startInfo = _sandbox.Wrap(CreateStartInfo(directory), lease, _options.Isolation.ProcessMemoryMb);

            if (request.Mode == ExecutionMode.Exercise)
            {
                var exerciseOutcome = await ProcessRunner.RunAsync(
                    startInfo, nonce + "\n", TimeSpan.FromSeconds(_options.TestsTimeoutSeconds), _options.MaxOutputBytes, cancellationToken);

                return ExerciseResult(exerciseOutcome, nonce, compiled.CheckErrors);
            }

            if (request.Mode == ExecutionMode.Script)
            {
                var scriptOutcome = await ProcessRunner.RunAsync(
                    startInfo, stdin: null, TimeSpan.FromSeconds(_options.ScriptTimeoutSeconds), _options.MaxOutputBytes, cancellationToken);

                return ScriptResult(scriptOutcome);
            }

            var payload = BuildPayload(request, nonce);
            var outcome = await ProcessRunner.RunAsync(
                startInfo, payload, TimeSpan.FromSeconds(_options.TestsTimeoutSeconds), _options.MaxOutputBytes, cancellationToken);

            var parsed = HarnessOutput.Parse(outcome.Stdout, nonce);

            return new RawExecution
            {
                Status = outcome switch
                {
                    { OutputLimitExceeded: true } => ExecutionStatus.OutputLimit,
                    { TimedOut: true } => ExecutionStatus.Timeout,
                    _ when !parsed.Done => ExecutionStatus.RuntimeError,
                    _ => ExecutionStatus.Completed,
                },
                Message = parsed.Done ? null : DescribeCrash(outcome),
                Tests = parsed.Tests,
                Stderr = parsed.Done ? null : Truncate(outcome.Stderr, 2000),
                DurationMs = outcome.Duration.TotalMilliseconds,
            };
        }
        finally
        {
            _workDirectory.Delete(directory);
        }
    }

    private static RawExecution ExerciseResult(ProcessOutcome outcome, string nonce, IReadOnlyDictionary<int, string> checkErrors)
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
            Message = done ? null : parsed?.Crash?.Message ?? DescribeCrash(outcome),
            ErrorLine = done ? null : parsed?.Crash?.Line,
            ChecksStarted = parsed?.ChecksStarted == true,
            Tests = tests,
            Stdout = userOutput,
            Stderr = done ? null : Truncate(outcome.Stderr, 2000),
            DurationMs = outcome.Duration.TotalMilliseconds,
        };
    }

    private RawExecution ScriptResult(ProcessOutcome outcome)
    {
        var status = outcome switch
        {
            { OutputLimitExceeded: true } => ExecutionStatus.OutputLimit,
            { TimedOut: true } => ExecutionStatus.Timeout,
            { ExitCode: not 0 } => ExecutionStatus.RuntimeError,
            _ => ExecutionStatus.Completed,
        };

        return new RawExecution
        {
            Status = status,
            Message = status == ExecutionStatus.RuntimeError ? DescribeCrash(outcome) : null,
            Stdout = outcome.Stdout,
            Stderr = Truncate(outcome.Stderr, 8000),
            DurationMs = outcome.Duration.TotalMilliseconds,
        };
    }

    private ProcessStartInfo CreateStartInfo(string directory)
    {
        // Göreli yol: çalışma klasörünün adı komut satırında (herkese açık) görünmesin.
        var startInfo = new ProcessStartInfo(_dotnetPath) { WorkingDirectory = directory };
        startInfo.ArgumentList.Add("exec");
        startInfo.ArgumentList.Add("run.dll");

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
        environment["DOTNET_NOLOGO"] = "1";
        environment["DOTNET_CLI_TELEMETRY_OPTOUT"] = "1";
        environment["DOTNET_EnableDiagnostics"] = "0";
        environment["DOTNET_TieredPGO"] = "0";
        environment["DOTNET_gcServer"] = "0";
        environment["DOTNET_gcConcurrent"] = "0";
        environment["DOTNET_GCHeapHardLimit"] = (_options.MemoryLimitMb * 1024L * 1024L).ToString("X", CultureInfo.InvariantCulture);

        return startInfo;
    }

    private static string BuildPayload(ExecutionRequest request, string nonce)
    {
        var spec = request.Spec!;

        return JsonSerializer.Serialize(new
        {
            nonce,
            kind = spec.Kind,
            name = spec.Name,
            tests = request.Tests.Select(test => new { id = test.Id, args = test.Args, ops = test.Ops }),
        }, ZirveJson.Options);
    }

    private static string BuildRuntimeConfig()
    {
        var version = Environment.Version;

        return JsonSerializer.Serialize(new
        {
            runtimeOptions = new
            {
                tfm = $"net{version.Major}.0",
                framework = new { name = "Microsoft.NETCore.App", version = version.ToString(3) },
                configProperties = new Dictionary<string, object>
                {
                    ["System.GC.Server"] = false,
                    ["System.GC.Concurrent"] = false,
                    ["System.Runtime.TieredPGO"] = false,
                },
            },
        });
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

        if (outcome.Stderr.Contains("Stack overflow", StringComparison.OrdinalIgnoreCase))
        {
            return RunnerText.T(
                "Yığın taşması (stack overflow): büyük olasılıkla sonlanmayan bir özyineleme var.",
                "Stack overflow: most likely a recursion that never ends.");
        }

        if (outcome.Stderr.Contains("OutOfMemory", StringComparison.OrdinalIgnoreCase))
        {
            return RunnerText.T("Bellek sınırı aşıldı.", "Memory limit exceeded.");
        }

        var firstLine = outcome.Stderr.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).FirstOrDefault();
        return firstLine is null
            ? RunnerText.T(
                $"Program beklenmedik biçimde sonlandı (çıkış kodu {outcome.ExitCode}).",
                $"The program exited unexpectedly (exit code {outcome.ExitCode}).")
            : Truncate(firstLine, 500)!;
    }

    private static string? Truncate(string? text, int max) =>
        string.IsNullOrEmpty(text) ? null : text.Length <= max ? text : text[..max] + "…";
}
