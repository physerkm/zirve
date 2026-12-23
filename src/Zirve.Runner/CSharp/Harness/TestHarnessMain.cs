// Sunucudaki problem testlerinin giriş noktası; kullanıcı koduyla ve ortak koşucuyla (src/Zirve.CSharp/Harness/
// TestHarness.cs) birlikte derlenir. Runner projesinin kendisine derlenmez (csproj: Compile Remove).
//
// Protokol: stdin'den JSON yük okunur; her test için stdout'a "<nonce>{json}" satırı, en sonda "<nonce>{"done":true}"
// yazılır. Nonce, kullanıcının kendi yazdırdığı satırların sonuç sanılmasını önler.
using System.IO;
using System.Text.Json;

namespace ZirveHarness
{
    internal static partial class Program
    {
        private static int Main(string[] args)
        {
            var utf8 = new UTF8Encoding(false);
            var output = new StreamWriter(Console.OpenStandardOutput(), utf8) { AutoFlush = true, NewLine = "\n" };

            string payloadText;
            using (var reader = new StreamReader(Console.OpenStandardInput(), utf8))
            {
                payloadText = reader.ReadToEnd();
            }

            using var payload = JsonDocument.Parse(payloadText);
            var root = payload.RootElement;
            var nonce = root.TryGetProperty("nonce", out var nonceElement) ? nonceElement.GetString() : string.Empty;

            RunTests(root, result => output.WriteLine(nonce + result));

            output.WriteLine(nonce + "{\"done\":true}");
            output.Flush();

            // Bütün sonuçlar yazıldı: kullanıcı kodunun bıraktığı ön plan thread'leri süreci süre sınırına kadar
            // açık tutmasın (aksi halde her testi sonuçlanmış bir çalıştırma "zaman aşımı" görünür).
            Environment.Exit(0);
            return 0;
        }
    }
}
