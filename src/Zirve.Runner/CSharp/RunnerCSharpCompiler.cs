using System.Text;
using Zirve.CSharp;

namespace Zirve.Runner.CSharp;

/// <summary>
/// Sunucu ortamının C# derleyicisi: başvurular çalışan sürecin kendi çalışma zamanından, koşucular Runner'a gömülü
/// kaynaklardan gelir. Koşucular ayrı bir <c>dotnet</c> sürecinde stdin/stdout ile haberleşir.
/// </summary>
public static class RunnerCSharpCompiler
{
    // Deneme alanında Türkçe karakterler bozulmasın diye çıktı akışları UTF-8'e sabitlenir.
    private const string ScriptInitializer = """
        internal static class ZirveScriptInitializer
        {
            [System.Runtime.CompilerServices.ModuleInitializer]
            internal static void Initialize()
            {
                var utf8 = new System.Text.UTF8Encoding(false);
                System.Console.SetOut(new System.IO.StreamWriter(System.Console.OpenStandardOutput(), utf8) { AutoFlush = true });
                System.Console.SetError(new System.IO.StreamWriter(System.Console.OpenStandardError(), utf8) { AutoFlush = true });
            }
        }
        """;

    public static CSharpCompiler Create() =>
        new(
            CSharpCompiler.LoadRuntimeReferences(),
            new CSharpHarnessSources(
                Exercise: LoadEmbeddedSource("Zirve.Runner.ExerciseHarness.cs"),
                Tests: LoadEmbeddedSource("Zirve.Runner.TestHarnessMain.cs"),
                ScriptPrelude: ScriptInitializer));

    private static string LoadEmbeddedSource(string name)
    {
        using var stream = typeof(RunnerCSharpCompiler).Assembly.GetManifestResourceStream(name)
                           ?? throw new InvalidOperationException($"Gömülü kaynak bulunamadı: {name}.");
        using var reader = new StreamReader(stream, Encoding.UTF8);
        return reader.ReadToEnd();
    }
}
