// Bu dosya Zirve.Runner'a kaynak olarak gömülür ve ders alıştırmalarında kullanıcı koduyla BİRLİKTE derlenir.
// Runner projesinin kendisine derlenmez (csproj: Compile Remove).
//
// Akış: modül başlatıcısı stdin'deki nonce'u okur ve kullanıcı kodu çalışmadan önce hazırlanır. Derleyici, kullanıcının
// son üst düzey (top-level) deyiminin hemen arkasına "await ZirveExercise.Harness.RunAsync(...)" çağrısını ekler; böylece
// denetimler kod bittikten sonra, kullanıcının yerel değişken ve fonksiyonlarını da görerek çalışır.
//
// Protokol: denetimlere geçerken stdout'a "\n<nonce>{"phase":"checks"}" yazılır; öncesi kullanıcının çıktısıdır. Her
// denetim için "<nonce>{json}" satırı, en sonda "<nonce>{"done":true}" gelir. Kullanıcı kodu yakalanmamış bir hata
// fırlatırsa "<nonce>{"error":...,"line":...}" satırı yazılır.
using System.Diagnostics;
using System.IO;
using System.Runtime.CompilerServices;
using System.Text.Json;

namespace ZirveExercise
{
    internal static class Harness
    {
        private const int CheckTimeoutMs = 2000;
        private const int MaxCheckOutput = 16 * 1024;
        private const string UserFile = "Solution.cs";

        private static readonly bool English = Environment.GetEnvironmentVariable("ZIRVE_LOCALE") == "en";

        private static string _nonce = string.Empty;
        private static TextWriter _output = TextWriter.Null;

        private static string T(string turkish, string english) => English ? english : turkish;

        [ModuleInitializer]
        internal static void Initialize()
        {
            var utf8 = new UTF8Encoding(false);
            using (var reader = new StreamReader(Console.OpenStandardInput(), utf8))
            {
                _nonce = (reader.ReadLine() ?? string.Empty).Trim();
            }

            _output = new StreamWriter(Console.OpenStandardOutput(), utf8) { AutoFlush = true, NewLine = "\n" };
            Console.SetIn(new StringReader(string.Empty));
            Console.SetOut(new StreamWriter(Console.OpenStandardOutput(), utf8) { AutoFlush = true });
            Console.SetError(new StreamWriter(Console.OpenStandardError(), utf8) { AutoFlush = true });

            // Kullanıcının kodundaki yakalanmamış hata: satırıyla birlikte bildirilir, süreç yine de çöker.
            AppDomain.CurrentDomain.UnhandledException += (_, args) =>
            {
                var exception = args.ExceptionObject as Exception;
                var message = exception is null ? T("Bilinmeyen hata", "Unknown error") : exception.GetType().Name + ": " + exception.Message;
                _output.Write("\n");
                Write("{\"error\":" + JsonSerializer.Serialize(message) + ",\"line\":" + UserLine(exception) + "}");
            };
        }

        public static async Task RunAsync(Func<Task<bool>>[] checks)
        {
            // Kullanıcı kodu sonuna yeni satır koymadan yazmış olabilir; işaret satırı her zaman yeni bir satırda başlar.
            _output.Write("\n");
            Write("{\"phase\":\"checks\"}");

            // Denetimler sırasında kullanıcı kodunun yazdıkları sonuç satırlarını bozmasın.
            var capture = new StringWriter();
            Console.SetOut(capture);
            Console.SetError(capture);

            for (var id = 0; id < checks.Length; id++)
            {
                var check = checks[id];
                if (check == null)
                {
                    continue; // Derlenemediği için çıkarılan denetim; sonucunu Runner yazar.
                }

                var watch = Stopwatch.StartNew();
                string result;

                try
                {
                    // Eşzamanlı sonsuz bir döngü de süre sınırına takılsın diye denetim iş parçacığı havuzunda çalışır.
                    var task = Task.Run(() => check());
                    if (await Task.WhenAny(task, Task.Delay(CheckTimeoutMs)) != task)
                    {
                        result = "\"timedOut\":true";
                    }
                    else
                    {
                        result = "\"actual\":" + (await task ? "true" : "false");
                    }
                }
                catch (Exception ex)
                {
                    var inner = ex is AggregateException { InnerException: not null } aggregate ? aggregate.InnerException : ex;
                    result = "\"error\":" + JsonSerializer.Serialize(inner.GetType().Name + ": " + inner.Message) + ",\"line\":" + UserLine(inner);
                }

                watch.Stop();
                var text = capture.ToString();
                capture.GetStringBuilder().Clear();
                if (text.Length > MaxCheckOutput)
                {
                    text = text.Substring(0, MaxCheckOutput);
                }

                Write("{\"id\":" + id + "," + result + ",\"stdout\":" + JsonSerializer.Serialize(text)
                      + ",\"ms\":" + watch.Elapsed.TotalMilliseconds.ToString("0.###", System.Globalization.CultureInfo.InvariantCulture) + "}");
            }

            Write("{\"done\":true}");

            // Kullanıcı kodunun bıraktığı ön plan iş parçacıkları ya da süren bir denetim süreci açık tutmasın.
            Environment.Exit(0);
        }

        private static void Write(string json) => _output.WriteLine(_nonce + json);

        /// <summary>Hatanın kullanıcı kodundaki (Solution.cs) en üstteki satırı; bulunamazsa 0.</summary>
        private static int UserLine(Exception exception)
        {
            if (exception is null)
            {
                return 0;
            }

            foreach (var frame in new StackTrace(exception, true).GetFrames())
            {
                var file = frame.GetFileName();
                if (file != null && file.EndsWith(UserFile, StringComparison.Ordinal) && frame.GetFileLineNumber() > 0)
                {
                    return frame.GetFileLineNumber();
                }
            }

            return 0;
        }
    }
}
