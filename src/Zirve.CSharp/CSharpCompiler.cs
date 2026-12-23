using System.Collections.Immutable;
using System.Globalization;
using System.Text;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;
using Microsoft.CodeAnalysis.Emit;
using Microsoft.CodeAnalysis.Text;
using Zirve.Shared.Execution;

namespace Zirve.CSharp;

public sealed record CSharpCompileResult(byte[]? Assembly, IReadOnlyList<CompileDiagnostic> Diagnostics)
{
    public bool Success => Assembly is not null;

    /// <summary>Alıştırma kipinde derlenemediği için programdan çıkarılan denetimler (sıra → derleyici iletisi).</summary>
    public IReadOnlyDictionary<int, string> CheckErrors { get; init; } = new Dictionary<int, string>();
}

/// <summary>
/// Kullanıcı kodunun yanına derlenen ve ortama göre değişen kaynaklar. Sunucu, süreç içinde stdin/stdout ile
/// haberleşen koşucuları; tarayıcı, sonuçları bellekte tutan koşucuları verir. Alıştırma koşucusu
/// <c>ZirveExercise.Harness.RunAsync(Func&lt;Task&lt;bool&gt;&gt;[])</c> metodunu tanımlamalıdır. Problem testlerini
/// çalıştıran kısım her ortamda aynıdır ve derleyiciyle gelir (Harness/TestHarness.cs); ortam yalnızca
/// <c>ZirveHarness.Program</c> sınıfının <c>Main</c> giriş noktasını verir: yükü okur, <c>RunTests</c>'i çağırır ve
/// sonuçları iletir.
/// </summary>
/// <param name="Exercise">Ders alıştırmalarının koşucusu.</param>
/// <param name="Tests">Problem testlerinin giriş noktası; yoksa test kipi desteklenmez.</param>
/// <param name="ScriptPrelude">Serbest kipte kullanıcı koduna eklenen kaynak (ör. çıktı kodlamasını ayarlayan başlatıcı).</param>
public sealed record CSharpHarnessSources(string Exercise, string? Tests = null, string? ScriptPrelude = null);

/// <summary>
/// Kullanıcının C# kodunu Roslyn ile bellekte derler. Test modunda kod, test koşucusuyla birlikte tek bir
/// çalıştırılabilir derlemeye dönüştürülür. Başvuru derlemeleri ve koşucular ortama özgüdür ve oluşturucuya verilir;
/// derleme kuralları (dil sürümü, eklenen denetimler, API kısıtlamaları) her ortamda aynıdır.
/// </summary>
public sealed class CSharpCompiler
{
    public const string UserFileName = "Solution.cs";
    private const int MaxDiagnostics = 20;

    /// <summary>
    /// Kullanıcı kodunun başvurabileceği derlemeler. Burada olmayan bir derlemedeki tipler
    /// (ör. System.Net.Http, System.Diagnostics.Process) hiç derlenemez.
    /// </summary>
    public static readonly IReadOnlyList<string> AllowedAssemblies =
    [
        "System.Private.CoreLib",
        "System.Runtime",
        "System.Console",
        "System.Collections",
        "System.Collections.Concurrent",
        "System.Collections.Immutable",
        "System.Collections.NonGeneric",
        "System.Linq",
        "System.Linq.Expressions",
        "System.Memory",
        "System.Numerics.Vectors",
        "System.ObjectModel",
        "System.Runtime.Extensions",
        "System.Runtime.Numerics",
        "System.Text.Json",
        "System.Text.Encodings.Web",
        "System.Text.RegularExpressions",
        "System.Threading",
        "System.Threading.Channels",
        "System.Threading.Tasks",
        "System.Threading.Tasks.Parallel",
        "System.Threading.Thread",
        // Microsoft.CSharp bilerek yok: dynamic bağlama üyeleri adıyla çözer ve API denetimini atlatır.
    ];

    private const string GlobalUsings = """
        global using System;
        global using System.Collections.Generic;
        global using System.Linq;
        global using System.Text;
        global using System.Threading.Tasks;
        """;

    private static readonly CSharpParseOptions ParseOptions =
        CSharpParseOptions.Default.WithLanguageVersion(LanguageVersion.Latest);

    private readonly ImmutableArray<MetadataReference> _references;
    private readonly SyntaxTree _globalUsingsTree;
    private readonly SyntaxTree? _harnessTree;
    private readonly SyntaxTree? _harnessEntryTree;
    private readonly SyntaxTree _exerciseHarnessTree;
    private readonly SyntaxTree? _scriptPreludeTree;
    private readonly EmitOptions _emitOptions;

    /// <param name="references">Kullanıcı kodunun başvurabileceği derlemeler; yalnızca <see cref="AllowedAssemblies"/> içindekiler olmalı.</param>
    /// <param name="harness">Ortama özgü koşucu kaynakları.</param>
    /// <param name="debugInformation">
    /// Çalışma hatalarının kullanıcı kodundaki satırını bulmak için gömülü hata ayıklama bilgisi (PDB) üretilir mi?
    /// Tek iş parçacıklı ortamlarda (tarayıcıdaki WebAssembly) kapatılmalıdır: Roslyn bu bilgiyi üretirken kaynak
    /// sağlamasını <c>Task.Run</c> ile hesaplayıp sonucunu eşzamanlı bekler; tek iş parçacığında bu bekleme bitemez.
    /// </param>
    public CSharpCompiler(IEnumerable<MetadataReference> references, CSharpHarnessSources harness, bool debugInformation = true)
    {
        ArgumentNullException.ThrowIfNull(references);
        ArgumentNullException.ThrowIfNull(harness);

        _references = [.. references];
        if (_references.IsEmpty)
        {
            throw new ArgumentException("C# derlemesi için en az bir başvuru derlemesi gerekir.", nameof(references));
        }

        _globalUsingsTree = Parse(GlobalUsings, "GlobalUsings.cs");
        _exerciseHarnessTree = Parse(harness.Exercise, "ExerciseHarness.cs");
        _harnessTree = harness.Tests is null ? null : Parse(LoadEmbeddedSource("Zirve.CSharp.TestHarness.cs"), "Harness.cs");
        _harnessEntryTree = harness.Tests is null ? null : Parse(harness.Tests, "HarnessMain.cs");
        _scriptPreludeTree = harness.ScriptPrelude is null ? null : Parse(harness.ScriptPrelude, "ScriptPrelude.cs");
        _emitOptions = debugInformation
            ? new EmitOptions(debugInformationFormat: DebugInformationFormat.Embedded)
            : new EmitOptions();
    }

    /// <summary>
    /// Çalışan sürecin kendi çalışma zamanı derlemelerinden <see cref="AllowedAssemblies"/> içindekileri yükler.
    /// Dosya sistemine erişilebilen ortamlar (sunucu) için; tarayıcı başvuruları kendisi verir.
    /// </summary>
    public static IReadOnlyList<MetadataReference> LoadRuntimeReferences()
    {
        if (AppContext.GetData("TRUSTED_PLATFORM_ASSEMBLIES") is not string trusted || trusted.Length == 0)
        {
            throw new InvalidOperationException("Çalışma zamanı derlemeleri bulunamadı (TRUSTED_PLATFORM_ASSEMBLIES boş).");
        }

        var allowed = new HashSet<string>(AllowedAssemblies, StringComparer.OrdinalIgnoreCase);

        return trusted
            .Split(Path.PathSeparator, StringSplitOptions.RemoveEmptyEntries)
            .Where(path => allowed.Contains(Path.GetFileNameWithoutExtension(path)))
            .Select(path => (MetadataReference)MetadataReference.CreateFromFile(path))
            .ToList();
    }

    public CSharpCompileResult Compile(string code, ExecutionMode mode, bool enforceRestrictions)
    {
        var userTree = Parse(code, UserFileName);

        SyntaxTree[] trees = mode == ExecutionMode.Tests
            ? [userTree, _globalUsingsTree, _harnessTree ?? throw new NotSupportedException("Bu ortamda test kipi desteklenmiyor."), _harnessEntryTree!]
            : _scriptPreludeTree is null
                ? [userTree, _globalUsingsTree]
                : [userTree, _globalUsingsTree, _scriptPreludeTree];

        var compilation = CreateCompilation(trees, mode == ExecutionMode.Tests ? "ZirveHarness.Program" : null);

        using var assembly = new MemoryStream();
        var emitResult = compilation.Emit(assembly, options: _emitOptions);

        if (!emitResult.Success)
        {
            return new CSharpCompileResult(null, Errors(emitResult.Diagnostics, userTree, inserted: null));
        }

        if (enforceRestrictions)
        {
            var violations = ApiRestrictionAnalyzer.Analyze(compilation, userTree);
            if (violations.Count > 0)
            {
                return new CSharpCompileResult(null, violations);
            }
        }

        return new CSharpCompileResult(assembly.ToArray(), []);
    }

    /// <summary>
    /// Ders alıştırmasını derler: <paramref name="checks"/> ifadeleri kullanıcının son üst düzey deyiminin arkasına (hiç
    /// yoksa ilk tip bildiriminin önüne) eklenir ve ExerciseHarness tarafından sırayla değerlendirilir. Eklenen satırlar
    /// <c>#line</c> yönergeleriyle gizlenir; kullanıcının satır numaraları değişmez. Kullanıcı kodu derlenip yalnızca bazı
    /// denetimler derlenemiyorsa (ör. beklenen metot silinmiş) o denetimler çıkarılır ve hataları
    /// <see cref="CSharpCompileResult.CheckErrors"/> içinde döner.
    /// </summary>
    public CSharpCompileResult CompileExercise(string code, IReadOnlyList<string> checks, string? setup, bool enforceRestrictions)
    {
        var failed = new Dictionary<int, string>();
        var setupTree = string.IsNullOrWhiteSpace(setup) ? null : Parse(setup, "Setup.cs");

        while (true)
        {
            var (source, inserted, checkSpans) = BuildExerciseSource(code, checks, failed);
            var userTree = Parse(source, UserFileName);

            SyntaxTree[] trees = setupTree is null
                ? [userTree, _globalUsingsTree, _exerciseHarnessTree]
                : [userTree, _globalUsingsTree, _exerciseHarnessTree, setupTree];

            // Hata satırları doğru çıksın diye iyileştirmesiz derlenir: Release, üst düzey deyimlerin satır bilgisini bozar.
            var compilation = CreateCompilation(trees, mainTypeName: null, OptimizationLevel.Debug);

            using var assembly = new MemoryStream();
            var emitResult = compilation.Emit(assembly, options: _emitOptions);

            if (!emitResult.Success)
            {
                var errors = emitResult.Diagnostics.Where(d => d.Severity == DiagnosticSeverity.Error).ToList();

                // Bütün hatalar belirli denetimlerin içindeyse o denetimler çıkarılıp yeniden derlenir.
                var blamed = errors
                    .Select(error => (Error: error, Check: error.Location.SourceTree == userTree
                        ? Array.FindIndex(checkSpans, span => span.Contains(error.Location.SourceSpan))
                        : -1))
                    .ToList();

                if (blamed.Count > 0 && blamed.All(item => item.Check >= 0))
                {
                    foreach (var (error, check) in blamed)
                    {
                        failed.TryAdd(check, $"{error.Id}: {error.GetMessage(CultureInfo.InvariantCulture)}");
                    }

                    continue;
                }

                return new CSharpCompileResult(null, Errors(errors, userTree, inserted));
            }

            if (enforceRestrictions)
            {
                var violations = ApiRestrictionAnalyzer.Analyze(compilation, userTree, inserted);
                if (violations.Count > 0)
                {
                    return new CSharpCompileResult(null, violations);
                }
            }

            return new CSharpCompileResult(assembly.ToArray(), []) { CheckErrors = failed };
        }
    }

    private static (string Source, TextSpan Inserted, TextSpan[] Checks) BuildExerciseSource(
        string code, IReadOnlyList<string> checks, IReadOnlyDictionary<int, string> skipped)
    {
        var text = SourceText.From(code);
        var root = (CompilationUnitSyntax)CSharpSyntaxTree.ParseText(text, ParseOptions).GetRoot();
        var position = root.Members.OfType<GlobalStatementSyntax>().LastOrDefault()?.Span.End
                       ?? root.Members.FirstOrDefault()?.SpanStart
                       ?? code.Length;
        var line = text.Lines.GetLinePosition(position).Line + 1;

        var builder = new StringBuilder();
        builder.Append("\n#line hidden\nawait global::ZirveExercise.Harness.RunAsync(new global::System.Func<global::System.Threading.Tasks.Task<bool>>[]\n{\n");

        var spans = new TextSpan[checks.Count];
        for (var index = 0; index < checks.Count; index++)
        {
            if (skipped.ContainsKey(index))
            {
                builder.Append("null,\n");
                continue;
            }

            var start = position + builder.Length;
            builder.Append("async () => (\n").Append(checks[index]).Append("\n),\n");
            spans[index] = TextSpan.FromBounds(start, position + builder.Length);
        }

        // Eklenen satırlardan sonra gelen metin, kullanıcının kodundaki satır numarasıyla devam eder.
        builder.Append("});\n#line ").Append(line.ToString(CultureInfo.InvariantCulture)).Append('\n');

        return (code.Insert(position, builder.ToString()), new TextSpan(position, builder.Length), spans);
    }

    private CSharpCompilation CreateCompilation(SyntaxTree[] trees, string? mainTypeName, OptimizationLevel optimization = OptimizationLevel.Release)
    {
        var options = new CSharpCompilationOptions(
            OutputKind.ConsoleApplication,
            mainTypeName: mainTypeName,
            optimizationLevel: optimization,
            allowUnsafe: false,
            nullableContextOptions: NullableContextOptions.Disable,
            concurrentBuild: false,
            deterministic: true);

        return CSharpCompilation.Create("run", trees, _references, options);
    }


    private static List<CompileDiagnostic> Errors(IEnumerable<Diagnostic> diagnostics, SyntaxTree userTree, TextSpan? inserted) =>
        diagnostics
            .Where(d => d.Severity == DiagnosticSeverity.Error)
            .OrderBy(d => d.Location.SourceTree == userTree ? 0 : 1)
            .ThenBy(d => d.Location.SourceSpan.Start)
            .Take(MaxDiagnostics)
            .Select(d => ToDiagnostic(d, userTree, inserted))
            .ToList();

    private static CompileDiagnostic ToDiagnostic(Diagnostic diagnostic, SyntaxTree userTree, TextSpan? inserted)
    {
        var message = $"{diagnostic.Id}: {diagnostic.GetMessage(CultureInfo.InvariantCulture)}";

        if (diagnostic.Location.SourceTree != userTree)
        {
            return new CompileDiagnostic(0, 0, message);
        }

        // Alıştırma denetimlerinin eklendiği satırlar kullanıcının kodunda yok. Eklemenin tam başlangıcındaki hata
        // (ör. son deyimin sonunda eksik ';') kullanıcınındır: eklenen metin bir satır sonuyla başlar.
        var start = diagnostic.Location.SourceSpan.Start;
        if (inserted is { } span && start > span.Start && start < span.End)
        {
            return new CompileDiagnostic(0, 0, RunnerText.T("Denetimler derlenemedi: ", "The checks could not be compiled: ") + message);
        }

        var position = diagnostic.Location.GetMappedLineSpan().StartLinePosition;
        return new CompileDiagnostic(position.Line + 1, position.Character + 1, message);
    }

    private static string LoadEmbeddedSource(string name)
    {
        using var stream = typeof(CSharpCompiler).Assembly.GetManifestResourceStream(name)
                           ?? throw new InvalidOperationException($"Gömülü kaynak bulunamadı: {name}.");
        using var reader = new StreamReader(stream, Encoding.UTF8);
        return reader.ReadToEnd();
    }

    private static SyntaxTree Parse(string source, string path) =>
        CSharpSyntaxTree.ParseText(SourceText.From(source, Encoding.UTF8), ParseOptions, path);
}
