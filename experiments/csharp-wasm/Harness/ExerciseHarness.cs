// Bu dosya tarayıcı çalıştırıcısına kaynak olarak gömülür ve ders alıştırmalarında kullanıcı koduyla BİRLİKTE derlenir.
// Çalıştırıcının kendisine derlenmez (csproj: Compile Remove).
//
// Sunucudaki koşucuyla (src/Zirve.Runner/CSharp/Harness/ExerciseHarness.cs) aynı imzayı taşır: derleyici kullanıcının
// son üst düzey deyiminin arkasına "await ZirveExercise.Harness.RunAsync(...)" çağrısını ekler. Farkı haberleşmededir:
// tarayıcıda ayrı süreç, stdin ya da stdout yoktur; sonuçlar AppContext üzerinden aynı süreçteki çalıştırıcıya bırakılır.
// Süre sınırı tek tek denetimlerde değil, bütün çalıştırmada uygulanır: tek iş parçacıklı WebAssembly'de eşzamanlı bir
// sonsuz döngü kesilemez; sayfa worker'ı sonlandırır. Hata satırı bildirilmez: tarayıcıda hata ayıklama bilgisi
// üretilemiyor (bkz. Zirve.CSharp.CSharpCompiler).
using System.Diagnostics;
using System.IO;
using System.Text.Json;

namespace ZirveExercise
{
    internal static class Harness
    {
        private const int MaxCheckOutput = 16 * 1024;

        public static async Task RunAsync(Func<Task<bool>>[] checks)
        {
            AppContext.SetData("Zirve.Exercise.ChecksStarted", true);

            // Denetimler sırasında kullanıcı kodunun yazdıkları kullanıcının çıktısına karışmasın.
            var originalOut = Console.Out;
            var originalError = Console.Error;
            var capture = new StringWriter();
            Console.SetOut(capture);
            Console.SetError(capture);

            var results = new List<string>(checks.Length);
            try
            {
                for (var id = 0; id < checks.Length; id++)
                {
                    var check = checks[id];
                    if (check == null)
                    {
                        continue; // Derlenemediği için çıkarılan denetim; sonucunu çalıştırıcı yazar.
                    }

                    var watch = Stopwatch.StartNew();
                    string result;
                    try
                    {
                        result = "\"actual\":" + (await check() ? "true" : "false");
                    }
                    catch (Exception ex)
                    {
                        var inner = ex is AggregateException { InnerException: not null } aggregate ? aggregate.InnerException : ex;
                        result = "\"error\":" + JsonSerializer.Serialize(inner.GetType().Name + ": " + inner.Message);
                    }

                    watch.Stop();
                    var text = capture.ToString();
                    capture.GetStringBuilder().Clear();
                    if (text.Length > MaxCheckOutput)
                    {
                        text = text.Substring(0, MaxCheckOutput);
                    }

                    results.Add("{\"id\":" + id + "," + result + ",\"stdout\":" + JsonSerializer.Serialize(text)
                                + ",\"ms\":" + watch.Elapsed.TotalMilliseconds.ToString("0.###", System.Globalization.CultureInfo.InvariantCulture) + "}");
                }
            }
            finally
            {
                Console.SetOut(originalOut);
                Console.SetError(originalError);
                AppContext.SetData("Zirve.Exercise.Results", "[" + string.Join(",", results) + "]");
            }
        }
    }
}
