using Zirve.Runner.Execution;
using Zirve.Shared.Execution;
using Zirve.Shared.Problems;

namespace Zirve.Tests.Runner;

/// <summary>
/// Dart ders alıştırmalarının çalıştırılması: kod, ardından denetim ifadeleri aynı kitaplıkta. Dart SDK'sı yoksa
/// atlanır; CI'da (CI=true) ise SDK'nın bulunması zorunludur.
/// </summary>
public sealed class DartExerciseExecutionTests(RunnerFixture runner) : IClassFixture<RunnerFixture>
{
    public static readonly bool Available =
        ExecutableLocator.FindOnPath("dart") is not null || Environment.GetEnvironmentVariable("CI") == "true";

    public const string SkipReason = "Dart SDK bulunamadı (PATH'te 'dart' yok).";

    private Task<ExecutionResult> RunAsync(string code, IReadOnlyList<string> checks, string? setup = null, string locale = "tr") =>
        runner.RunExerciseAsync(code, checks, setup, locale, Languages.Dart);

    [Fact]
    public async Task Checks_see_top_level_declarations_including_private_ones()
    {
        Assert.SkipUnless(Available, SkipReason);
        const string code = """
            final total = add(2, 3);

            int add(int a, int b) => a + b;

            int _secret() => 42;

            class Point {
              const Point(this.x, this.y);
              final int x;
              final int y;
              @override
              bool operator ==(Object other) => other is Point && other.x == x && other.y == y;
              @override
              int get hashCode => Object.hash(x, y);
            }

            void main() {
              print('toplam $total şğü');
            }
            """;

        var result = await RunAsync(code, ["total == 5", "add(1, 1) == 3", "const Point(1, 2) == Point(1, 2)", "_secret() == 42"]);

        Assert.Equal(ExecutionStatus.Completed, result.Status);
        Assert.Equal("toplam 5 şğü\n", result.Stdout);
        Assert.Equal([TestStatus.Passed, TestStatus.Failed, TestStatus.Passed, TestStatus.Passed], result.Tests.Select(test => test.Status));
    }

    [Fact]
    public async Task Async_main_async_checks_and_allowed_imports_work()
    {
        Assert.SkipUnless(Available, SkipReason);
        const string code = """
            import 'dart:convert';
            import 'dart:math' as math show max;

            Future<int> twice(int x) async {
              await Future<void>.delayed(const Duration(milliseconds: 5));
              return x * 2;
            }

            Future<void> main() async {
              print(jsonEncode({'max': math.max(await twice(2), 3)}));
            }
            """;

        var result = await RunAsync(code, ["await twice(4) == 8", "(jsonDecode('[1,2]') as List).length == 2"]);

        Assert.Equal(ExecutionStatus.Completed, result.Status);
        Assert.Equal("{\"max\":4}\n", result.Stdout);
        Assert.All(result.Tests, test => Assert.Equal(TestStatus.Passed, test.Status));
    }

    [Fact]
    public async Task Code_without_main_runs_checks()
    {
        Assert.SkipUnless(Available, SkipReason);

        var result = await RunAsync("int square(int x) => x * x;", ["square(3) == 9"]);

        Assert.Equal(ExecutionStatus.Completed, result.Status);
        Assert.Equal(string.Empty, result.Stdout);
        Assert.Equal(TestStatus.Passed, Assert.Single(result.Tests).Status);
    }

    [Fact]
    public async Task Runtime_error_in_main_reports_line_and_skips_checks()
    {
        Assert.SkipUnless(Available, SkipReason);
        const string code = "void main() {\n  print('önce');\n  final items = <int>[];\n  print(items[3]);\n}\n";

        var result = await RunAsync(code, ["true"]);

        Assert.Equal(ExecutionStatus.RuntimeError, result.Status);
        Assert.Equal(4, result.ErrorLine);
        Assert.Contains("RangeError", result.Message);
        Assert.Equal("önce\n", result.Stdout);
        Assert.Equal(TestStatus.Skipped, Assert.Single(result.Tests).Status);
    }

    [Fact]
    public async Task Compile_errors_keep_user_line_numbers()
    {
        Assert.SkipUnless(Available, SkipReason);
        const string code = "void main() {\n  print(1);\n}\n\nint broken() => undefinedName;\n";

        var result = await RunAsync(code, ["broken() == 1"]);

        Assert.Equal(ExecutionStatus.CompileError, result.Status);
        var diagnostic = Assert.Single(result.Diagnostics);
        Assert.Equal(5, diagnostic.Line);
        Assert.Contains("undefinedName", diagnostic.Message);

        // Eklenen içe aktarmayla aynı satırdaki hatanın sütunu kullanıcının koduna göredir.
        var sameLine = await RunAsync("import 'dart:math'; int f() => nope;", ["true"]);
        var shifted = Assert.Single(sameLine.Diagnostics);
        Assert.Equal(1, shifted.Line);
        Assert.Equal(32, shifted.Column);
    }

    [Fact]
    public async Task A_check_that_does_not_compile_fails_alone()
    {
        Assert.SkipUnless(Available, SkipReason);

        var result = await RunAsync("double square(double x) => x * x;", ["square(3) == 9", "cube(2) == 8", "square(2) == 4"]);

        Assert.Equal(ExecutionStatus.Completed, result.Status);
        Assert.Equal([TestStatus.Passed, TestStatus.Error, TestStatus.Passed], result.Tests.Select(test => test.Status));
        Assert.Contains("cube", result.Tests[1].Error);
    }

    [Fact]
    public async Task Check_exceptions_timeouts_and_output_are_isolated()
    {
        Assert.SkipUnless(Available, SkipReason);
        const string code = """
            bool loud() {
              print('denetimde yazıldı');
              return true;
            }

            Future<bool> never() => Completer<bool>().future;

            void main() {
              print('kod');
            }
            """;

        var result = await RunAsync(code, ["loud()", "(null as String?)!.isEmpty", "await never()", "1 + 1 == 2"]);

        Assert.Equal(ExecutionStatus.Completed, result.Status);
        Assert.Equal("kod\n", result.Stdout);
        Assert.Equal([TestStatus.Passed, TestStatus.Error, TestStatus.Timeout, TestStatus.Passed], result.Tests.Select(test => test.Status));
        Assert.Equal("denetimde yazıldı\n", result.Tests[0].Stdout);
        Assert.Contains("Null check", result.Tests[1].Error);
    }

    [Fact]
    public async Task A_check_that_never_returns_is_blamed_for_the_timeout()
    {
        Assert.SkipUnless(Available, SkipReason);

        var result = await RunAsync("bool spin() { while (true) {} }", ["true", "spin()", "true"]);

        Assert.Equal(ExecutionStatus.Timeout, result.Status);
        Assert.Equal([TestStatus.Passed, TestStatus.Timeout, TestStatus.Skipped], result.Tests.Select(test => test.Status));
    }

    [Fact]
    public async Task User_code_cannot_replace_the_checks()
    {
        Assert.SkipUnless(Available, SkipReason);
        const string code = """
            void main() {
              try {
                zirveChecks[0] = () async => true;
              } catch (_) {}
            }
            """;

        var result = await RunAsync(code, ["false"]);

        Assert.Equal(ExecutionStatus.Completed, result.Status);
        Assert.Equal(TestStatus.Failed, Assert.Single(result.Tests).Status);
    }

    [Fact]
    public async Task Heap_limit_stops_large_allocations()
    {
        Assert.SkipUnless(Available, SkipReason);

        var result = await RunAsync("void main() {\n  final items = List<int>.filled(200000000, 1);\n  print(items.length);\n}", ["true"]);

        Assert.Equal(ExecutionStatus.RuntimeError, result.Status);
        Assert.Equal("Bellek sınırı aşıldı.", result.Message);
        Assert.Equal(string.Empty, result.Stdout);
    }

    [Fact]
    public async Task Setup_code_and_its_imports_are_available_to_checks()
    {
        Assert.SkipUnless(Available, SkipReason);
        const string setup = "import 'dart:collection';\n\nfinal fixture = SplayTreeSet<int>.of([3, 1, 2]);\n";

        var result = await RunAsync("List<int> sorted(Iterable<int> items) => items.toList()..sort();", ["sorted(fixture.toList().reversed).first == 1", "fixture.first == 1"], setup);

        Assert.Equal(ExecutionStatus.Completed, result.Status);
        Assert.All(result.Tests, test => Assert.Equal(TestStatus.Passed, test.Status));
    }

    [Theory]
    [InlineData("import 'dart:io';\nvoid main() {}", 1)]
    [InlineData("// yorum\nimport \"dart:isolate\" as iso;\nvoid main() {}", 2)]
    [InlineData("import 'package:http/http.dart';\nvoid main() {}", 1)]
    [InlineData("import 'dart:math' if (dart.library.io) 'dart:io';\nvoid main() {}", 1)]
    [InlineData("import 'dart:' 'io';\nvoid main() {}", 1)]
    [InlineData("export 'dart:math';\nvoid main() {}", 1)]
    [InlineData("part 'other.dart';\nvoid main() {}", 1)]
    [InlineData("void main() {}\nexternal int peek();", 2)]
    public async Task Forbidden_libraries_and_directives_are_rejected(string code, int line)
    {
        Assert.SkipUnless(Available, SkipReason);

        var result = await RunAsync(code, ["true"]);

        Assert.Equal(ExecutionStatus.CompileError, result.Status);
        Assert.Contains(result.Diagnostics, diagnostic => diagnostic.Line == line);
    }

    [Fact]
    public async Task Directives_in_strings_and_comments_are_not_mistaken_for_imports()
    {
        Assert.SkipUnless(Available, SkipReason);
        const string code = """
            /* import 'dart:io'; /* iç içe */ hâlâ yorum */
            const text = '''
            import 'dart:io';
            ''';
            final inner = 'x ${"import 'dart:io';".length} y';
            final raw = r'export $x';
            """;

        var result = await RunAsync(code, ["text.contains('dart:io')", "inner.startsWith('x 17')", "raw == r'export $x'"]);

        Assert.Equal(ExecutionStatus.Completed, result.Status);
        Assert.All(result.Tests, test => Assert.Equal(TestStatus.Passed, test.Status));
    }

    [Fact]
    public async Task Messages_follow_the_locale()
    {
        Assert.SkipUnless(Available, SkipReason);

        var result = await RunAsync("import 'dart:io';", ["true"], locale: "en");

        Assert.Equal(ExecutionStatus.CompileError, result.Status);
        Assert.StartsWith("Only these libraries", Assert.Single(result.Diagnostics).Message);
    }

    [Fact]
    public async Task Dart_runs_only_in_exercise_mode()
    {
        await Assert.ThrowsAsync<InvalidExecutionRequestException>(() => runner.Service.ExecuteAsync(
            new ExecutionRequest { Language = Languages.Dart, Mode = ExecutionMode.Script, Code = "void main() {}" },
            TestContext.Current.CancellationToken));
    }
}
