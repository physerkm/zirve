using System.Collections.Immutable;
using System.Diagnostics;
using System.Diagnostics.CodeAnalysis;
using System.Globalization;
using System.Reflection;
using System.Runtime.InteropServices.JavaScript;
using System.Runtime.Loader;
using System.Text;
using System.Text.Json;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.Emit;

namespace Zirve.BrowserRunner;

/// <summary>
/// Tarayıcıda, bir Web Worker içinde çalışır. Kullanıcının C# kodunu Roslyn ile bellekte derler, ayrı ve
/// toplanabilir bir yükleme bağlamında çalıştırır, konsol çıktısını yakalar. Süre sınırı JS tarafındadır:
/// sonsuz döngüde ana sayfa worker'ı sonlandırır.
/// </summary>
[System.Runtime.Versioning.SupportedOSPlatform("browser")]
public static partial class Runner
{
    private const int MaxOutputChars = 64 * 1024;
    private const int MaxErrors = 20;

    private const string GlobalUsings = """
        global using System;
        global using System.Collections.Generic;
        global using System.Linq;
        global using System.Text;
        global using System.Threading.Tasks;
        """;

    private static readonly CSharpParseOptions ParseOptions =
        CSharpParseOptions.Default.WithLanguageVersion(LanguageVersion.Latest);

    private static ImmutableArray<MetadataReference>? references;
    private static SyntaxTree? globalUsingsTree;
    private static byte[]? compiled;

    public static void Main()
    {
        // Çalışma zamanı JS'ten başlatılır; iş JSExport metotlarıyla yapılır.
    }

    /// <summary>
    /// Başvuru derlemelerini yükler ve küçük bir programı derleyerek derleyiciyi ısıtır: ilk derleme, derleyici
    /// kodunun ilk kez çalışması yüzünden belirgin biçimde yavaştır. Kullanıcı daha kod yazarken arka planda çağrılır.
    /// </summary>
    [JSExport]
    public static int Prepare()
    {
        var watch = Stopwatch.StartNew();
        if (references is null)
        {
            references = LoadReferences();
            globalUsingsTree = CSharpSyntaxTree.ParseText(GlobalUsings, ParseOptions, "GlobalUsings.cs");
            Emit(CSharpSyntaxTree.ParseText("Console.WriteLine(new List<int> { 1 }.Select(x => $\"{x}\").First());", ParseOptions), out _);
        }

        return (int)watch.ElapsedMilliseconds;
    }

    /// <summary>
    /// Kodu derler; başarılıysa derlemeyi <see cref="RunAsync"/> için saklar. Derleme ile çalıştırma ayrıdır, çünkü
    /// süre sınırı yalnızca kullanıcı kodunun çalışmasına uygulanır.
    /// </summary>
    [JSExport]
    public static string Compile(string code)
    {
        Prepare();
        compiled = null;

        var watch = Stopwatch.StartNew();
        var userTree = CSharpSyntaxTree.ParseText(code, ParseOptions, "Program.cs", Encoding.UTF8);
        var emit = Emit(userTree, out var image);
        var compileMs = watch.ElapsedMilliseconds;

        if (!emit.Success)
        {
            var errors = emit.Diagnostics
                .Where(d => d.Severity == DiagnosticSeverity.Error)
                .OrderBy(d => d.Location.SourceTree == userTree ? 0 : 1)
                .ThenBy(d => d.Location.SourceSpan.Start)
                .Take(MaxErrors)
                .Select(d => new CompileError(
                    d.Location.SourceTree == userTree ? d.Location.GetLineSpan().StartLinePosition.Line + 1 : 0,
                    $"{d.Id}: {d.GetMessage(CultureInfo.InvariantCulture)}"))
                .ToList();
            return JsonSerializer.Serialize(new CompileResult(false, compileMs, errors), RunnerJson.Default.CompileResult);
        }

        compiled = image;
        return JsonSerializer.Serialize(new CompileResult(true, compileMs, []), RunnerJson.Default.CompileResult);
    }

    /// <summary>Son başarılı derlemeyi ayrı, toplanabilir bir yükleme bağlamında çalıştırır.</summary>
    [JSExport]
    public static async Task<string> RunAsync()
    {
        var image = compiled ?? throw new InvalidOperationException("Önce Compile çağrılmalı.");
        compiled = null;

        var watch = Stopwatch.StartNew();
        var output = new BoundedWriter(MaxOutputChars);
        var originalOut = Console.Out;
        var originalError = Console.Error;
        var context = new AssemblyLoadContext("user-code", isCollectible: true);
        string? exception = null;

        try
        {
            Console.SetOut(output);
            Console.SetError(output);
            using var stream = new MemoryStream(image, writable: false);
            await InvokeEntryPointAsync(Load(context, stream));
        }
        catch (Exception error)
        {
            var inner = error is TargetInvocationException { InnerException: { } real } ? real : error;
            exception = $"{inner.GetType().FullName}: {inner.Message}";
        }
        finally
        {
            Console.SetOut(originalOut);
            Console.SetError(originalError);
            context.Unload();
        }

        return JsonSerializer.Serialize(new RunResult(watch.ElapsedMilliseconds, output.ToString(), exception), RunnerJson.Default.RunResult);
    }

    private static EmitResult Emit(SyntaxTree userTree, out byte[] image)
    {
        var compilation = CSharpCompilation.Create(
            "run",
            [userTree, globalUsingsTree!],
            references!.Value,
            new CSharpCompilationOptions(
                OutputKind.ConsoleApplication,
                optimizationLevel: OptimizationLevel.Release,
                allowUnsafe: false,
                nullableContextOptions: NullableContextOptions.Disable,
                concurrentBuild: false,
                deterministic: true));

        using var stream = new MemoryStream();
        var result = compilation.Emit(stream);
        image = stream.ToArray();
        return result;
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
        var result = target.Invoke(null, arguments);
        if (result is Task task)
        {
            await task;
        }
    }

    private static ImmutableArray<MetadataReference> LoadReferences()
    {
        var assembly = typeof(Runner).Assembly;
        var builder = ImmutableArray.CreateBuilder<MetadataReference>();
        foreach (var name in assembly.GetManifestResourceNames().Where(n => n.StartsWith("ref/", StringComparison.Ordinal)))
        {
            using var stream = assembly.GetManifestResourceStream(name)!;
            builder.Add(MetadataReference.CreateFromStream(stream, filePath: name));
        }

        return builder.Count > 0
            ? builder.ToImmutable()
            : throw new InvalidOperationException("Başvuru derlemeleri bulunamadı.");
    }

}

public sealed record CompileError(int Line, string Message);

public sealed record CompileResult(bool Compiled, long CompileMs, IReadOnlyList<CompileError> Errors);

public sealed record RunResult(long RunMs, string Output, string? Exception);

[System.Text.Json.Serialization.JsonSourceGenerationOptions(PropertyNamingPolicy = System.Text.Json.Serialization.JsonKnownNamingPolicy.CamelCase)]
[System.Text.Json.Serialization.JsonSerializable(typeof(CompileResult))]
[System.Text.Json.Serialization.JsonSerializable(typeof(RunResult))]
internal sealed partial class RunnerJson : System.Text.Json.Serialization.JsonSerializerContext;

/// <summary>Sonsuz yazdırma belleği doldurmasın diye çıktıyı sınırlar.</summary>
internal sealed class BoundedWriter(int limit) : StringWriter(CultureInfo.InvariantCulture)
{
    private bool truncated;

    public override void Write(char value)
    {
        if (GetStringBuilder().Length < limit)
        {
            base.Write(value);
        }
        else if (!truncated)
        {
            truncated = true;
            base.Write("\n[çıktı kesildi]");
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
