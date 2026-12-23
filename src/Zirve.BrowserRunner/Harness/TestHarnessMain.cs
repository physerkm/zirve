// Tarayıcıdaki problem testlerinin giriş noktası; kullanıcı koduyla ve ortak koşucuyla (src/Zirve.CSharp/Harness/
// TestHarness.cs) birlikte derlenir. Sunucudaki karşılığı src/Zirve.Runner/CSharp/Harness/TestHarnessMain.cs.
//
// Yükü ve her testin sonucunu iletecek işlevi çalıştırıcı (Program.cs) AppContext üzerinden verir: sonuçlar biter
// bitmez worker'dan sayfaya gider, böylece sayfa süreyi aşan testi bilir. Süreç olmadığından Environment.Exit yoktur.
using System.Text.Json;

namespace ZirveHarness
{
    internal static partial class Program
    {
        private static int Main(string[] args)
        {
            var payload = (string)AppContext.GetData("Zirve.Tests.Payload");
            var emit = (Action<string>)AppContext.GetData("Zirve.Tests.Emit");

            using var document = JsonDocument.Parse(payload);
            RunTests(document.RootElement, emit);
            return 0;
        }
    }
}
