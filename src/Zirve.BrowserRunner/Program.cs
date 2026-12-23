using System.Diagnostics;
using System.Diagnostics.CodeAnalysis;
using System.Globalization;
using System.Reflection;
using System.Runtime.InteropServices.JavaScript;
using System.Runtime.Loader;
using System.Runtime.Versioning;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.CodeAnalysis;
using Zirve.CSharp;
using Zirve.Shared.Execution;

namespace Zirve.BrowserRunner;

/// <summary>
/// Tarayıcıda, bir Web Worker içinde çalışır. Kodu sunucuyla aynı derleyiciyle (<see cref="CSharpCompiler"/>, aynı
/// kurallar ve API kısıtlamaları) derler; ayrı ve toplanabilir bir yükleme bağlamında çalıştırır. Derleme ile
/// çalıştırma ayrıdır, çünkü süre sınırı yalnızca kullanıcı kodunun çalışmasına uygulanır; sınırı JS tarafı
/// worker'ı sonlandırarak uygular.
/// </summary>
[SupportedOSPlatform("browser")]
public static partial class Runner
{
    private const int MaxOutputChars = 64 * 1024;
    private const string ChecksStartedKey = "Zirve.Exercise.ChecksStarted";
    private const string ResultsKey = "Zirve.Exercise.Results";
    private const string TestsPayloadKey = "Zirve.Tests.Payload";
    private const string TestsEmitKey = "Zirve.Tests.Emit";

    private static CSharpCompiler? compiler;
    private static Compiled? pending;

    public static void Main()
    {
        // Çalışma zamanı JS'ten başlatılır; iş JSExport metotlarıyla yapılır.
    }

    /// <summary>
    /// Derleyiciyi kurar ve küçük programlar derleyerek ısıtır: ilk derleme, derleyici kodunun ilk kez çalışması
    /// yüzünden belirgin biçimde yavaştır. Kullanıcı daha kod yazarken arka planda çağrılır.
    /// </summary>
    [JSExport]
    public static int Prepare()
    {
        var watch = Stopwatch.StartNew();
        if (compiler is null)
        {
            // Sunucu kullanıcı kodunu ortam değişkenleri temizlenmiş bir süreçte çalıştırır; varsayılan kültür orada
            // sabit kültürdür. Tarayıcının dili (ör. tr-TR) sonucu değiştirmesin: "3.5" sunucuda da tarayıcıda da "3.5".
            // Kod açıkça bir kültür isterse (new CultureInfo("tr-TR")) kültür verisi yüklü olduğundan çalışır.
            CultureInfo.DefaultThreadCurrentCulture = CultureInfo.InvariantCulture;
            CultureInfo.DefaultThreadCurrentUICulture = CultureInfo.InvariantCulture;
            CultureInfo.CurrentCulture = CultureInfo.InvariantCulture;
            CultureInfo.CurrentUICulture = CultureInfo.InvariantCulture;

            // Hata ayıklama bilgisi kapalı: tek iş parçacığında üretilemez (bkz. CSharpCompiler). Bu yüzden çalışma
            // hatalarının satırı tarayıcıda bilinmez; derleme hatalarının satırları etkilenmez.
            compiler = new CSharpCompiler(
                LoadReferences(),
                new CSharpHarnessSources(Exercise: LoadEmbeddedSource("ExerciseHarness.cs"), Tests: LoadEmbeddedSource("TestHarnessMain.cs")),
                debugInformation: false);
            compiler.Compile("Console.WriteLine(new List<int> { 1 }.Select(x => $\"{x}\").First());", ExecutionMode.Script, enforceRestrictions: true);
            compiler.CompileExercise("var x = 1;", ["x == 1"], setup: null, enforceRestrictions: true);
        }

        return (int)watch.ElapsedMilliseconds;
    }

    /// <summary>Serbest kodu (deneme alanı) derler; başarılıysa <see cref="RunAsync"/> için saklar.</summary>
    [JSExport]
    public static string Compile(string code, string locale) =>
        CompileWith(locale, c => c.Compile(code, ExecutionMode.Script, enforceRestrictions: true));

    /// <summary>
    /// Ders alıştırmasını derler: <paramref name="checksJson"/> içindeki "test" denetimleri kullanıcının koduyla aynı
    /// programa, sunucudakiyle aynı biçimde eklenir.
    /// </summary>
    [JSExport]
    public static string CompileExercise(string code, string checksJson, string? setup, string locale)
    {
        var checks = JsonSerializer.Deserialize(checksJson, RunnerJson.Default.StringArray) ?? [];
        return CompileWith(locale, c => c.CompileExercise(code, checks, setup, enforceRestrictions: true));
    }

    /// <summary>Problem çözümünü test koşucusuyla birlikte derler; başarılıysa <see cref="RunTestsAsync"/> için saklar.</summary>
    [JSExport]
    public static string CompileTests(string code, string locale) =>
        CompileWith(locale, c => c.Compile(code, ExecutionMode.Tests, enforceRestrictions: true));

    /// <summary>
    /// Son başarılı test derlemesini <paramref name="payload"/> içindeki testlerle (sunucudaki koşucunun yük biçimi:
    /// kind, name, tests) çalıştırır. Her testin sonucu biter bitmez <see cref="ReportTest"/> ile JS'e iletilir;
    /// dönen değer yalnızca toplam süre ve testlerin dışındaki hatadır.
    /// </summary>
    [JSExport]
    public static async Task<string> RunTestsAsync(string payload)
    {
        var compiled = pending ?? throw new InvalidOperationException("Önce derlenmeli.");
        pending = null;
        RunnerText.Use(compiled.Locale);
        // Ortak koşucu iletilerin dilini sunucudaki gibi ortam değişkeninden okur.
        Environment.SetEnvironmentVariable("ZIRVE_LOCALE", compiled.Locale);
        AppContext.SetData(TestsPayloadKey, payload);
        AppContext.SetData(TestsEmitKey, (Action<string>)ReportTest);

        var watch = Stopwatch.StartNew();
        var originalOut = Console.Out;
        var originalError = Console.Error;
        var context = new AssemblyLoadContext("user-code", isCollectible: true);
        RunError? error = null;

        try
        {
            using var stream = new MemoryStream(compiled.Image, writable: false);
            await InvokeEntryPointAsync(Load(context, stream));
        }
        catch (Exception exception)
        {
            var inner = exception is TargetInvocationException { InnerException: { } real } ? real : exception;
            error = new RunError($"{inner.GetType().Name}: {inner.Message}", Line: null);
        }
        finally
        {
            // Koşucu çıktıyı test başına yakalamak için Console'u değiştirir.
            Console.SetOut(originalOut);
            Console.SetError(originalError);
            AppContext.SetData(TestsPayloadKey, null);
            AppContext.SetData(TestsEmitKey, null);
            context.Unload();
        }

        return JsonSerializer.Serialize(new TestsResponse(watch.ElapsedMilliseconds, error), RunnerJson.Default.TestsResponse);
    }

    /// <summary>Bir testin sonucunu (JSON) worker'a iletir; worker sayfaya gönderir (csharp.worker.ts: "zirve" modülü).</summary>
    [JSImport("reportTest", "zirve")]
    private static partial void ReportTest(string result);

    private static string CompileWith(string locale, Func<CSharpCompiler, CSharpCompileResult> compile)
    {
        Prepare();
        RunnerText.Use(locale);
        pending = null;

        var watch = Stopwatch.StartNew();
        var result = compile(compiler!);
        var compileMs = watch.ElapsedMilliseconds;

        if (result.Success)
        {
            pending = new Compiled(result.Assembly!, result.CheckErrors, locale);
        }

        return JsonSerializer.Serialize(
            new CompileResponse(result.Success, compileMs, [.. result.Diagnostics.Select(d => new CompileError(d.Line, d.Column, d.Message))]),
            RunnerJson.Default.CompileResponse);
    }

    /// <summary>Son başarılı derlemeyi çalıştırır.</summary>
    [JSExport]
    public static async Task<string> RunAsync()
    {
        var compiled = pending ?? throw new InvalidOperationException("Önce derlenmeli.");
        pending = null;
        // İletilerin dili derlemede seçilir; çalıştırma JS'ten ayrı bir çağrıyla geldiği için yeniden ayarlanır.
        RunnerText.Use(compiled.Locale);

        AppContext.SetData(ChecksStartedKey, null);
        AppContext.SetData(ResultsKey, null);

        var watch = Stopwatch.StartNew();
        // Sunucudaki gibi standart çıktı ve hata çıktısı ayrı tutulur; alıştırma denetimleri yalnızca standart çıktıya bakar.
        var output = new BoundedWriter(MaxOutputChars);
        var errorOutput = new BoundedWriter(MaxOutputChars);
        var originalOut = Console.Out;
        var originalError = Console.Error;
        var context = new AssemblyLoadContext("user-code", isCollectible: true);
        RunError? error = null;

        try
        {
            Console.SetOut(output);
            Console.SetError(errorOutput);
            using var stream = new MemoryStream(compiled.Image, writable: false);
            await InvokeEntryPointAsync(Load(context, stream));
        }
        catch (Exception exception)
        {
            var inner = exception is TargetInvocationException { InnerException: { } real } ? real : exception;
            // Satır bilinmez: tarayıcıda hata ayıklama bilgisi üretilemiyor (bkz. Prepare).
            error = new RunError($"{inner.GetType().Name}: {inner.Message}", Line: null);
        }
        finally
        {
            Console.SetOut(originalOut);
            Console.SetError(originalError);
            context.Unload();
        }

        var tests = AppContext.GetData(ResultsKey) is string json
            ? JsonSerializer.Deserialize(json, RunnerJson.Default.ListCheckResult) ?? []
            : [];
        tests.AddRange(compiled.CheckErrors.Select(pair => new CheckResult
        {
            Id = pair.Key,
            Error = RunnerText.T("Denetim derlenemedi: ", "The check could not be compiled: ") + pair.Value,
        }));

        return JsonSerializer.Serialize(
            new RunResponse(
                watch.ElapsedMilliseconds,
                output.ToString(),
                errorOutput.ToString(),
                output.Truncated || errorOutput.Truncated,
                error,
                AppContext.GetData(ChecksStartedKey) is true,
                tests),
            RunnerJson.Default.RunResponse);
    }

    // Kullanıcı kodunun başvurabildiği bütün kütüphaneler projede TrimmerRootAssembly ile budamadan korunur.
    [UnconditionalSuppressMessage("Trimming", "IL2026", Justification = "Kullanıcıya açık kütüphaneler kök olarak korunuyor.")]
    private static Assembly Load(AssemblyLoadContext context, Stream image) => context.LoadFromStream(image);

    [UnconditionalSuppressMessage("Trimming", "IL2075", Justification = "Kullanıcı derlemesi budanmaz; çalışma anında yüklenir.")]
    private static async Task InvokeEntryPointAsync(Assembly assembly)
    {
        var entry = assembly.EntryPoint ?? throw new InvalidOperationException("Giriş noktası bulunamadı.");

        // Üst düzey 'await' kullanan kodda derleyicinin giriş noktası, asıl Task'ı engelleyerek bekler. Tarayıcıda tek
        // iş parçacığı olduğundan bu kilitlenir; bu yüzden asıl asenkron metot (<Main>$) bulunup await edilir.
        var target = entry.DeclaringType?.GetMethod("<Main>$", BindingFlags.Static | BindingFlags.NonPublic | BindingFlags.Public)
                     is { } asyncMain && typeof(Task).IsAssignableFrom(asyncMain.ReturnType)
            ? asyncMain
            : entry;

        object?[]? arguments = target.GetParameters().Length == 0 ? null : [Array.Empty<string>()];
        if (target.Invoke(null, arguments) is Task task)
        {
            await task;
        }
    }

    /// <summary>Kullanıcı kodunun başvuru derlemeleri: SDK'nın hedefleme paketinden alınıp bu derlemeye gömülür.</summary>
    private static List<MetadataReference> LoadReferences()
    {
        var assembly = typeof(Runner).Assembly;
        return
        [
            .. assembly.GetManifestResourceNames()
                .Where(name => name.StartsWith("ref/", StringComparison.Ordinal))
                .Select(name =>
                {
                    using var stream = assembly.GetManifestResourceStream(name)!;
                    return (MetadataReference)MetadataReference.CreateFromStream(stream, filePath: name);
                }),
        ];
    }

    private static string LoadEmbeddedSource(string name)
    {
        using var stream = typeof(Runner).Assembly.GetManifestResourceStream(name)
                           ?? throw new InvalidOperationException($"Gömülü kaynak bulunamadı: {name}.");
        using var reader = new StreamReader(stream, Encoding.UTF8);
        return reader.ReadToEnd();
    }

    private sealed record Compiled(byte[] Image, IReadOnlyDictionary<int, string> CheckErrors, string Locale);
}

public sealed record CompileError(int Line, int Column, string Message);

public sealed record CompileResponse(bool Compiled, long CompileMs, IReadOnlyList<CompileError> Errors);

public sealed record RunError(string Message, int? Line);

/// <summary>Bir "test" denetiminin sonucu; biçimi sunucudaki koşucunun protokolüyle aynıdır.</summary>
public sealed record CheckResult
{
    public int Id { get; init; }
    public bool? Actual { get; init; }
    public string? Error { get; init; }
    public int? Line { get; init; }
    public string? Stdout { get; init; }
    public double? Ms { get; init; }
}

/// <summary>Problem testlerinin çalıştırılması bitti; test sonuçları ayrı ayrı iletildi.</summary>
public sealed record TestsResponse(long RunMs, RunError? Error);

/// <summary>Çalıştırmanın sonucu. <see cref="OutputTruncated"/>: çıktı sınırı aşıldı, fazlası atıldı.</summary>
public sealed record RunResponse(
    long RunMs,
    string Output,
    string ErrorOutput,
    bool OutputTruncated,
    RunError? Error,
    bool ChecksStarted,
    IReadOnlyList<CheckResult> Tests);

[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase, DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull)]
[JsonSerializable(typeof(CompileResponse))]
[JsonSerializable(typeof(RunResponse))]
[JsonSerializable(typeof(TestsResponse))]
[JsonSerializable(typeof(List<CheckResult>))]
[JsonSerializable(typeof(string[]))]
internal sealed partial class RunnerJson : JsonSerializerContext;

/// <summary>Sonsuz yazdırma belleği doldurmasın diye çıktıyı sınırlar.</summary>
internal sealed class BoundedWriter(int limit) : StringWriter(CultureInfo.InvariantCulture)
{
    public bool Truncated { get; private set; }

    public override void Write(char value)
    {
        if (GetStringBuilder().Length < limit)
        {
            base.Write(value);
        }
        else if (!Truncated)
        {
            Truncated = true;
            base.Write(RunnerText.T("\n[çıktı kesildi]", "\n[output truncated]"));
        }
    }

    public override void Write(string? value)
    {
        foreach (var character in value ?? "")
        {
            Write(character);
        }
    }

    public override void Write(char[] buffer, int index, int count)
    {
        for (var i = 0; i < count; i++)
        {
            Write(buffer[index + i]);
        }
    }
}
