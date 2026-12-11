using Zirve.Shared.Execution;
using Zirve.Shared.Problems;

namespace Zirve.Tests.Runner;

/// <summary>C# ders alıştırmalarının çalıştırılması (ExecutionMode.Exercise): kod, ardından denetim ifadeleri.</summary>
public sealed class ExerciseExecutionTests(RunnerFixture runner) : IClassFixture<RunnerFixture>
{
    [Fact]
    public async Task Checks_see_top_level_locals_functions_and_types()
    {
        const string code = """
            var total = Add(2, 3);
            Console.WriteLine($"toplam {total} şğü");

            int Add(int a, int b) => a + b;

            public record Point(int X, int Y);
            """;

        var result = await runner.RunExerciseAsync(code, ["total == 5", "Add(1, 1) == 3", "new Point(1, 2) == new Point(1, 2)"]);

        Assert.Equal(ExecutionStatus.Completed, result.Status);
        Assert.Equal("toplam 5 şğü\n", result.Stdout);
        Assert.Equal([TestStatus.Passed, TestStatus.Failed, TestStatus.Passed], result.Tests.Select(test => test.Status));
    }

    [Fact]
    public async Task Code_without_top_level_statements_and_async_checks_work()
    {
        const string code = """
            public static class Math2
            {
                public static async Task<int> TwiceAsync(int x)
                {
                    await Task.Delay(10);
                    return x * 2;
                }
            }
            """;

        var result = await runner.RunExerciseAsync(code, ["await Math2.TwiceAsync(4) == 8"]);

        Assert.Equal(ExecutionStatus.Completed, result.Status);
        Assert.Equal(string.Empty, result.Stdout);
        Assert.Equal(TestStatus.Passed, Assert.Single(result.Tests).Status);
    }

    [Fact]
    public async Task Runtime_error_in_user_code_reports_line_and_skips_checks()
    {
        const string code = "Console.WriteLine(\"önce\");\nint[] items = [];\nConsole.WriteLine(items[3]);\n";

        var result = await runner.RunExerciseAsync(code, ["true"]);

        Assert.Equal(ExecutionStatus.RuntimeError, result.Status);
        Assert.Equal(3, result.ErrorLine);
        Assert.Contains("IndexOutOfRangeException", result.Message);
        Assert.Equal("önce\n", result.Stdout);
        Assert.Equal(TestStatus.Skipped, Assert.Single(result.Tests).Status);
    }

    [Fact]
    public async Task Compile_errors_keep_user_line_numbers()
    {
        const string code = "Console.WriteLine(1);\n\npublic class A\n{\n    public int M() => undefinedName;\n}\n";

        var result = await runner.RunExerciseAsync(code, ["new A().M() == 1"]);

        Assert.Equal(ExecutionStatus.CompileError, result.Status);
        var diagnostic = Assert.Single(result.Diagnostics);
        Assert.Equal(5, diagnostic.Line);

        // Son deyimin sonundaki eksik ';' tam ekleme noktasındadır ama kullanıcının hatasıdır.
        var missingSemicolon = await runner.RunExerciseAsync("Console.WriteLine(1);\nConsole.WriteLine(2)", ["true"]);
        Assert.Equal(ExecutionStatus.CompileError, missingSemicolon.Status);
        Assert.Contains(missingSemicolon.Diagnostics, d => d.Line == 2 && d.Message.StartsWith("CS1002", StringComparison.Ordinal));
    }

    [Fact]
    public async Task A_check_that_does_not_compile_fails_alone()
    {
        const string code = "public static class Shapes { public static double Square(double x) => x * x; }";

        var result = await runner.RunExerciseAsync(code, ["Shapes.Square(3) == 9", "Shapes.Cube(2) == 8"]);

        Assert.Equal(ExecutionStatus.Completed, result.Status);
        Assert.Equal(TestStatus.Passed, result.Tests[0].Status);
        Assert.Equal(TestStatus.Error, result.Tests[1].Status);
        Assert.Contains("CS0117", result.Tests[1].Error);
    }

    [Fact]
    public async Task Check_exceptions_timeouts_and_output_are_isolated()
    {
        const string code = """
            Console.Write("kod");
            static class Work
            {
                public static bool Loud() { Console.WriteLine("denetimde yazıldı"); return true; }
                public static bool Spin() { while (true) { } }
            }
            """;

        var result = await runner.RunExerciseAsync(code, ["Work.Loud()", "((string)null).Length == 0", "Work.Spin()", "1 + 1 == 2"]);

        Assert.Equal(ExecutionStatus.Completed, result.Status);
        Assert.Equal("kod", result.Stdout);
        Assert.Equal([TestStatus.Passed, TestStatus.Error, TestStatus.Timeout, TestStatus.Passed], result.Tests.Select(test => test.Status));
        Assert.Contains("NullReferenceException", result.Tests[1].Error);
    }

    [Fact]
    public async Task Setup_types_are_available_and_restrictions_apply_only_to_user_code()
    {
        const string setup = "public static class Fixtures { public static int[] Numbers => [3, 1, 2]; }";
        const string code = "var sorted = Fixtures.Numbers.Order().ToArray();";

        var ok = await runner.RunExerciseAsync(code, ["sorted.SequenceEqual(new[] { 1, 2, 3 })", "typeof(Fixtures).Name == \"Fixtures\""], setup);
        Assert.Equal(TestStatus.Passed, ok.Tests[0].Status);
        Assert.Equal(TestStatus.Passed, ok.Tests[1].Status);

        var banned = await runner.RunExerciseAsync("System.IO.File.ReadAllText(\"/etc/passwd\");", ["true"]);
        Assert.Equal(ExecutionStatus.CompileError, banned.Status);
    }

    [Fact]
    public async Task Exercise_mode_is_for_server_languages_only()
    {
        await Assert.ThrowsAsync<Zirve.Runner.Execution.InvalidExecutionRequestException>(() => runner.Service.ExecuteAsync(
            new ExecutionRequest { Language = Languages.JavaScript, Mode = ExecutionMode.Exercise, Code = "1", Checks = ["true"] },
            TestContext.Current.CancellationToken));
    }
}
