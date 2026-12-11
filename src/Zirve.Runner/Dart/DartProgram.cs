using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using Zirve.Runner.Execution;
using Zirve.Shared.Execution;

namespace Zirve.Runner.Dart;

/// <summary>Derlenecek iki dosya ve satır eşlemesi.</summary>
/// <param name="Solution">Kullanıcının kodu, ardından hazırlık kodu (setup) ve denetimler: tek bir kitaplık.</param>
/// <param name="Entry">Koşucu: stdin'den nonce'u okur, kullanıcının <c>main</c>'ini ve denetimleri çalıştırır.</param>
/// <param name="UserLines">Kullanıcı kodunun satır sayısı; <c>solution.dart</c>'ta bu satırlar kullanıcınındır.</param>
/// <param name="CheckLines">Her denetimin <c>solution.dart</c>'taki ilk ve son satırı (çıkarılan denetimlerde yok).</param>
/// <param name="Shift">Kullanıcı kodunun içine eklenen içe aktarmaların satırı ve uzunluğu (sütunları düzeltmek için).</param>
internal sealed record DartProgramFiles(
    string Solution,
    string Entry,
    int UserLines,
    IReadOnlyDictionary<int, (int First, int Last)> CheckLines,
    (int Line, int Column, int Length) Shift);

/// <summary>Derleyicinin bildirdiği bir hata: hangi dosya, satır, sütun.</summary>
internal sealed record DartCompileError(string File, int Line, int Column, string Message);

/// <summary>
/// Dart alıştırmasını derlenecek dosyalara dönüştürür.
/// <para>
/// <c>solution.dart</c>: kullanıcının kodu olduğu gibi (satır numaraları korunur), ardından hazırlık kodu ve
/// denetimler. Denetimler kullanıcının kitaplığında derlendiği için onun <c>_</c> ile başlayan özel adlarını da görür.
/// Hazırlık kodunun içe aktarmaları ve denetimlerin kullandığı <c>dart:async</c>, kullanıcının son içe aktarmasının
/// (yoksa ilk satırın) hemen arkasına, aynı satıra eklenir.
/// </para>
/// <para>
/// <c>main.dart</c>: koşucu. <c>dart:io</c>'yu yalnızca o kullanır (stdin, ortam, çıkış kodu); kullanıcının kitaplığını
/// önekle içe aktardığı için kullanıcının kapsamına hiçbir ad sızmaz.
/// </para>
/// </summary>
internal static partial class DartProgram
{
    public const string SolutionFile = "solution.dart";
    public const string EntryFile = "main.dart";

    private const int CheckTimeoutMs = 2000;
    private const int MaxCheckOutput = 16 * 1024;

    public static (DartProgramFiles? Files, IReadOnlyList<CompileDiagnostic> Violations) Build(
        string code, IReadOnlyList<string> checks, IReadOnlySet<int> skipped, string? setup)
    {
        code = code.Replace("\r\n", "\n", StringComparison.Ordinal);
        setup = setup?.Replace("\r\n", "\n", StringComparison.Ordinal);

        var (userImports, violations) = DartSourceGuard.Scan(code);
        if (violations.Count > 0)
        {
            return (null, violations);
        }

        // Hazırlık kodu içerikten gelir; yine de aynı kurallara uyar ve içe aktarmaları kullanıcının koduna taşınır.
        var setupBody = setup ?? string.Empty;
        var hoisted = new StringBuilder(" import 'dart:async';");
        if (setup is not null)
        {
            var (setupImports, setupViolations) = DartSourceGuard.Scan(setup);
            if (setupViolations.Count > 0)
            {
                return (null, [.. setupViolations.Select(v => v with
                {
                    Line = 0,
                    Column = 0,
                    Message = RunnerText.T("Hazırlık kodu: ", "Setup code: ") + v.Message,
                })]);
            }

            var body = new StringBuilder(setup);
            foreach (var directive in setupImports.OrderByDescending(d => d.Start))
            {
                hoisted.Append(' ').Append(setup[directive.Start..directive.End]);
                // Satır sayısı değişmesin diye yönerge boşlukla örtülür.
                body.Remove(directive.Start, directive.End - directive.Start)
                    .Insert(directive.Start, new string(' ', directive.End - directive.Start));
            }

            setupBody = body.ToString();
        }

        var insertAt = userImports.Count == 0 ? 0 : userImports.Max(d => d.End);
        var shiftLine = 1 + code.AsSpan(0, insertAt).Count('\n');
        var lineStart = insertAt == 0 ? 0 : code.LastIndexOf('\n', insertAt - 1) + 1;
        var shiftColumn = insertAt - lineStart + 1;
        var insertion = insertAt == 0 ? hoisted.ToString().TrimStart() + " " : hoisted.ToString();

        var userLines = code.Count(c => c == '\n') + 1;
        var solution = new StringBuilder(code.Insert(insertAt, insertion));
        var line = userLines;

        void AppendLine(string text)
        {
            solution.Append('\n').Append(text);
            line += 1 + text.Count(c => c == '\n');
        }

        AppendLine("// ---- Zirve: hazırlık kodu ----");
        if (setupBody.Length > 0)
        {
            AppendLine(setupBody);
        }

        AppendLine("// ---- Zirve: denetimler ----");
        // Getter: her çağrıda yeni bir liste; kullanıcı kodu (aynı kitaplıkta) denetimleri değiştiremez.
        AppendLine("List<Future<bool> Function()?> get zirveChecks => <Future<bool> Function()?>[");

        var checkLines = new Dictionary<int, (int, int)>();
        for (var index = 0; index < checks.Count; index++)
        {
            if (skipped.Contains(index))
            {
                AppendLine("  null,");
                continue;
            }

            AppendLine("  () async {");
            AppendLine("    final bool zirveResult = await (");
            var first = line + 1;
            AppendLine(checks[index].Replace("\r\n", "\n", StringComparison.Ordinal).TrimEnd());
            checkLines[index] = (first, line);
            AppendLine("    );");
            AppendLine("    return zirveResult;");
            AppendLine("  },");
        }

        AppendLine("];");
        solution.Append('\n');

        var files = new DartProgramFiles(
            solution.ToString(),
            BuildEntry(code, userLines),
            userLines,
            checkLines,
            (shiftLine, shiftColumn, insertion.Length));

        return (files, []);
    }

    /// <summary>Derleyici çıktısındaki <c>dosya.dart:satır:sütun: Error: ileti</c> satırları.</summary>
    public static IReadOnlyList<DartCompileError> ParseErrors(string output)
    {
        var errors = new List<DartCompileError>();

        foreach (Match match in CompileErrorPattern().Matches(output.Replace("\r\n", "\n", StringComparison.Ordinal)))
        {
            errors.Add(new DartCompileError(
                match.Groups["file"].Value,
                int.Parse(match.Groups["line"].Value, CultureInfo.InvariantCulture),
                int.Parse(match.Groups["column"].Value, CultureInfo.InvariantCulture),
                match.Groups["message"].Value.Trim()));
        }

        return errors;
    }

    /// <summary>
    /// Kullanıcının <c>main</c> fonksiyonu: satır başında, isteğe bağlı dönüş tipiyle. Parametresi varsa boş bir
    /// argüman listesiyle çağrılır.
    /// </summary>
    private static string BuildEntry(string code, int userLines)
    {
        // main void da Future da döndürebilir; dinamik çağrı ikisini de aynı biçimde karşılar.
        var main = MainPattern().Match(code);
        var callMain = !main.Success
            ? string.Empty
            : "final dynamic userMain = zirve_user.main;\n    final Object? started = userMain("
              + (main.Groups["empty"].Success ? string.Empty : "<String>[]")
              + ");\n    if (started is Future) await started;";

        var source = EntryTemplate
            .Replace("__CALL_MAIN__", callMain, StringComparison.Ordinal)
            .Replace("__USER_LINES__", userLines.ToString(CultureInfo.InvariantCulture), StringComparison.Ordinal)
            .Replace("__CHECK_TIMEOUT_MS__", CheckTimeoutMs.ToString(CultureInfo.InvariantCulture), StringComparison.Ordinal)
            .Replace("__MAX_CHECK_OUTPUT__", MaxCheckOutput.ToString(CultureInfo.InvariantCulture), StringComparison.Ordinal);

        return source;
    }

    [GeneratedRegex(@"^(?:.*[/\\])?(?<file>solution|main)\.dart:(?<line>\d+):(?<column>\d+): Error: (?<message>.*)$", RegexOptions.Multiline)]
    private static partial Regex CompileErrorPattern();

    [GeneratedRegex(@"^(?:(?:void|dynamic|Future<void>|Future|FutureOr<void>)\s+)?main\s*\(\s*(?<empty>\))?", RegexOptions.Multiline)]
    private static partial Regex MainPattern();

    // Protokol C# alıştırma koşucusuyla aynıdır (bkz. CSharp/Harness/ExerciseHarness.cs): denetimlere geçerken
    // "\n<nonce>{"phase":"checks"}", her denetim için "<nonce>{json}", sonunda "<nonce>{"done":true}"; kullanıcı kodu
    // yakalanmamış bir hata fırlatırsa "<nonce>{"error":...,"line":...}" yazılır ve süreç 1 koduyla çıkar.
    // Çıktının sırası bozulmasın diye bütün satırlar, kullanıcının print'iyle aynı yoldan (Zone.root.print) yazılır.
    private const string EntryTemplate = """
        // Zirve alıştırma koşucusu (Runner tarafından üretildi).
        import 'dart:async';
        import 'dart:convert' as zirve_convert;
        import 'dart:io' as zirve_io;
        import 'solution.dart' as zirve_user;

        const int _userLines = __USER_LINES__;
        const int _checkTimeoutMs = __CHECK_TIMEOUT_MS__;
        const int _maxCheckOutput = __MAX_CHECK_OUTPUT__;

        String _nonce = '';
        bool _english = false;

        String _t(String turkish, String english) => _english ? english : turkish;

        void _write(String json) => Zone.root.print('$_nonce$json');

        String _json(String text) => zirve_convert.jsonEncode(text);

        int _userLine(StackTrace? trace) {
          if (trace == null) return 0;
          for (final match in RegExp(r'solution\.dart:(\d+)').allMatches(trace.toString())) {
            final line = int.parse(match.group(1)!);
            if (line <= _userLines) return line;
          }
          return 0;
        }

        String _describe(Object error) {
          if (error is StackOverflowError) {
            return _t('Yığın taşması (stack overflow): büyük olasılıkla sonlanmayan bir özyineleme var.',
                'Stack overflow: most likely a recursion that never ends.');
          }
          if (error is OutOfMemoryError) return _t('Bellek sınırı aşıldı.', 'Memory limit exceeded.');
          return error.toString();
        }

        class _Failure {
          _Failure(this.error, this.trace);
          final Object error;
          final StackTrace trace;
        }

        class _TimedOut {
          const _TimedOut();
        }

        Future<void> main() async {
          _nonce = (zirve_io.stdin.readLineSync() ?? '').trim();
          _english = zirve_io.Platform.environment['ZIRVE_LOCALE'] == 'en';

          final userDone = Completer<bool>();
          runZonedGuarded(() async {
            __CALL_MAIN__
            // Kullanıcı kodunun beklemeden bıraktığı mikro görevler ve sıfır süreli zamanlayıcılar bitsin.
            await Future<void>.delayed(Duration.zero);
            if (!userDone.isCompleted) userDone.complete(true);
          }, (Object error, StackTrace trace) {
            if (userDone.isCompleted) return;
            Zone.root.print('');
            _write('{"error":${_json(_describe(error))},"line":${_userLine(trace)}}');
            userDone.complete(false);
          });

          if (!await userDone.future) {
            zirve_io.exit(1);
          }

          // Kullanıcı kodu sonuna yeni satır koymadan yazmış olabilir; işaret satırı her zaman yeni bir satırda başlar.
          Zone.root.print('');
          _write('{"phase":"checks"}');

          final checks = zirve_user.zirveChecks;
          for (var id = 0; id < checks.length; id++) {
            final check = checks[id];
            if (check == null) continue; // Derlenemediği için çıkarılan denetim; sonucunu Runner yazar.

            final captured = StringBuffer();
            final outcome = Completer<Object?>();
            final watch = Stopwatch()..start();

            runZonedGuarded(() async {
              final value = await check();
              if (!outcome.isCompleted) outcome.complete(value);
            }, (Object error, StackTrace trace) {
              if (!outcome.isCompleted) outcome.complete(_Failure(error, trace));
            }, zoneSpecification: ZoneSpecification(print: (self, parent, zone, line) {
              if (captured.length < _maxCheckOutput) captured.writeln(line);
            }));

            final timer = Timer(const Duration(milliseconds: _checkTimeoutMs), () {
              if (!outcome.isCompleted) outcome.complete(const _TimedOut());
            });

            final value = await outcome.future;
            timer.cancel();
            watch.stop();

            final String result;
            if (value is _TimedOut) {
              result = '"timedOut":true';
            } else if (value is _Failure) {
              result = '"error":${_json(_describe(value.error))},"line":${_userLine(value.trace)}';
            } else {
              result = '"actual":${value == true}';
            }

            var text = captured.toString();
            if (text.length > _maxCheckOutput) text = text.substring(0, _maxCheckOutput);
            final ms = (watch.elapsedMicroseconds / 1000).toStringAsFixed(3);
            _write('{"id":$id,$result,"stdout":${_json(text)},"ms":$ms}');
          }

          _write('{"done":true}');

          // Kullanıcı kodunun bıraktığı zamanlayıcılar ya da süren bir denetim süreci açık tutmasın.
          zirve_io.exit(0);
        }
        """;
}
