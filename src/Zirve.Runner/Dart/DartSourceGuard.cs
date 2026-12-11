using Zirve.Runner.Execution;
using Zirve.Shared.Execution;

namespace Zirve.Runner.Dart;

/// <summary>Kaynaktaki bir <c>import</c> yönergesi: metindeki yeri ve içe aktardığı kitaplık.</summary>
internal sealed record DartDirective(string Uri, int Start, int End);

/// <summary>
/// Dart kaynağını derlemeden önce denetler (derinlemesine savunma; asıl sınır Runner'ın süreç yalıtımıdır). Dart'ta
/// dosya, ağ, süreç ve yerel kod erişimi yalnızca içe aktarılan kitaplıklarla (<c>dart:io</c>, <c>dart:ffi</c>,
/// <c>dart:isolate</c> …) mümkündür. Bu yüzden yalnızca izin verilen <c>dart:</c> kitaplıkları içe aktarılabilir;
/// <c>export</c>, <c>part</c> ve <c>external</c> bildirimleri reddedilir.
/// <para>
/// Denetim basit bir sözcük çözümleyicisiyle yapılır: yorumlar, ham ve üç tırnaklı dizgiler ve dizgi içindeki
/// <c>${...}</c> ifadeleri doğru atlanır; böylece bir yönerge yorum ya da dizgi hilesiyle gizlenemez.
/// </para>
/// </summary>
internal static class DartSourceGuard
{
    public static readonly IReadOnlyList<string> AllowedLibraries =
        ["dart:core", "dart:async", "dart:collection", "dart:convert", "dart:math", "dart:typed_data"];

    private enum Kind { Identifier, String, Symbol }

    private readonly record struct Token(Kind Kind, string Text, int Start, int End, bool Interpolated = false);

    /// <summary>Kaynağı tarar: izin verilen içe aktarmalar ve kurallara aykırı yerler.</summary>
    public static (IReadOnlyList<DartDirective> Imports, IReadOnlyList<CompileDiagnostic> Violations) Scan(string source)
    {
        var imports = new List<DartDirective>();
        var violations = new List<CompileDiagnostic>();
        List<Token> tokens;

        try
        {
            tokens = Tokenize(source);
        }
        catch (FormatException)
        {
            // Kapanmamış dizgi ya da yorum: derleyici zaten hata verecek; denetlenecek yönerge kalmadı.
            return (imports, violations);
        }

        for (var i = 0; i < tokens.Count; i++)
        {
            var token = tokens[i];
            if (token.Kind != Kind.Identifier)
            {
                continue;
            }

            if (token.Text == "external")
            {
                violations.Add(At(source, token.Start, RunnerText.T(
                    "'external' bildirimleri kullanılamaz.", "'external' declarations aren't allowed.")));
                continue;
            }

            // Konuma bakılmaz: yönergenin önünde üst veri (@...) olabilir; bir fonksiyon gövdesinde ise "import 'x'"
            // zaten geçerli Dart değildir.
            if (i + 1 >= tokens.Count)
            {
                continue;
            }

            var next = tokens[i + 1];

            switch (token.Text)
            {
                case "export" when next.Kind == Kind.String:
                case "part" when next.Kind == Kind.String || next is { Kind: Kind.Identifier, Text: "of" }:
                    violations.Add(At(source, token.Start, RunnerText.T(
                        $"'{token.Text}' yönergesi kullanılamaz.", $"The '{token.Text}' directive isn't allowed.")));
                    break;

                case "import" when next.Kind == Kind.String:
                    var end = ReadImportTail(tokens, i + 2, out var plain);
                    if (!plain || next.Interpolated || !AllowedLibraries.Contains(next.Text))
                    {
                        violations.Add(At(source, token.Start, RunnerText.T(
                            $"Yalnızca şu kitaplıklar içe aktarılabilir: {string.Join(", ", AllowedLibraries)}.",
                            $"Only these libraries can be imported: {string.Join(", ", AllowedLibraries)}.")));
                    }
                    else
                    {
                        imports.Add(new DartDirective(next.Text, token.Start, end));
                    }

                    break;
            }
        }

        return (imports, violations);
    }

    /// <summary>
    /// <c>import 'uri'</c> sonrasını <c>;</c>'e kadar okur. Yalnızca <c>as ad</c>, <c>show</c> ve <c>hide</c> listeleri
    /// sade sayılır; bitişik dizgiler, koşullu (<c>if</c>) ve ertelenmiş (<c>deferred</c>) içe aktarmalar sayılmaz.
    /// </summary>
    private static int ReadImportTail(List<Token> tokens, int index, out bool plain)
    {
        plain = true;

        for (; index < tokens.Count; index++)
        {
            var token = tokens[index];
            if (token is { Kind: Kind.Symbol, Text: ";" })
            {
                return token.End;
            }

            if (token.Kind == Kind.String || token is { Kind: Kind.Identifier, Text: "if" or "deferred" })
            {
                plain = false;
            }
            else if (token.Kind == Kind.Symbol && token.Text != ",")
            {
                plain = false;
            }
        }

        plain = false;
        return tokens.Count == 0 ? 0 : tokens[^1].End;
    }

    private static CompileDiagnostic At(string source, int index, string message)
    {
        var line = 1;
        var column = 1;

        for (var i = 0; i < index && i < source.Length; i++)
        {
            if (source[i] == '\n')
            {
                line++;
                column = 1;
            }
            else
            {
                column++;
            }
        }

        return new CompileDiagnostic(line, column, message);
    }

    private static List<Token> Tokenize(string source)
    {
        var tokens = new List<Token>();
        var position = 0;
        TokenizeUntil(source, ref position, tokens, stopAtBrace: false);
        return tokens;
    }

    /// <summary>
    /// <paramref name="stopAtBrace"/> ise eşi olmayan ilk <c>}</c>'de durur (dizgi içindeki <c>${...}</c> ifadesinin sonu).
    /// </summary>
    private static void TokenizeUntil(string source, ref int position, List<Token> tokens, bool stopAtBrace)
    {
        var depth = 0;

        while (position < source.Length)
        {
            var c = source[position];

            if (char.IsWhiteSpace(c))
            {
                position++;
                continue;
            }

            if (c == '/' && Peek(source, position + 1) == '/')
            {
                while (position < source.Length && source[position] != '\n')
                {
                    position++;
                }

                continue;
            }

            if (c == '/' && Peek(source, position + 1) == '*')
            {
                SkipBlockComment(source, ref position);
                continue;
            }

            if (c is '\'' or '"' || (c == 'r' && Peek(source, position + 1) is '\'' or '"'))
            {
                tokens.Add(ReadString(source, ref position));
                continue;
            }

            if (char.IsLetter(c) || c is '_' or '$')
            {
                var start = position;
                while (position < source.Length && (char.IsLetterOrDigit(source[position]) || source[position] is '_' or '$'))
                {
                    position++;
                }

                tokens.Add(new Token(Kind.Identifier, source[start..position], start, position));
                continue;
            }

            if (c == '{')
            {
                depth++;
            }
            else if (c == '}')
            {
                if (stopAtBrace && depth == 0)
                {
                    position++;
                    return;
                }

                depth--;
            }

            tokens.Add(new Token(Kind.Symbol, c.ToString(), position, position + 1));
            position++;
        }

        if (stopAtBrace)
        {
            throw new FormatException("Kapanmamış dizgi ifadesi.");
        }
    }

    private static void SkipBlockComment(string source, ref int position)
    {
        // Dart'ta blok yorumlar iç içe olabilir.
        var depth = 0;

        while (position < source.Length)
        {
            if (source[position] == '/' && Peek(source, position + 1) == '*')
            {
                depth++;
                position += 2;
            }
            else if (source[position] == '*' && Peek(source, position + 1) == '/')
            {
                depth--;
                position += 2;
                if (depth == 0)
                {
                    return;
                }
            }
            else
            {
                position++;
            }
        }

        throw new FormatException("Kapanmamış yorum.");
    }

    private static Token ReadString(string source, ref int position)
    {
        var start = position;
        var raw = source[position] == 'r';
        if (raw)
        {
            position++;
        }

        var quote = source[position];
        var triple = Peek(source, position + 1) == quote && Peek(source, position + 2) == quote;
        position += triple ? 3 : 1;

        var text = new System.Text.StringBuilder();
        var interpolated = false;

        while (position < source.Length)
        {
            var c = source[position];

            if (triple ? c == quote && Peek(source, position + 1) == quote && Peek(source, position + 2) == quote : c == quote)
            {
                position += triple ? 3 : 1;
                return new Token(Kind.String, text.ToString(), start, position, interpolated);
            }

            if (!triple && c == '\n')
            {
                break;
            }

            if (!raw && c == '\\')
            {
                text.Append(Peek(source, position + 1));
                position += 2;
                continue;
            }

            if (!raw && c == '$')
            {
                interpolated = true;
                if (Peek(source, position + 1) == '{')
                {
                    position += 2;
                    TokenizeUntil(source, ref position, [], stopAtBrace: true);
                    continue;
                }
            }

            text.Append(c);
            position++;
        }

        throw new FormatException("Kapanmamış dizgi.");
    }

    private static char Peek(string source, int index) => index < source.Length ? source[index] : '\0';
}
