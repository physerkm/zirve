using System.Text.RegularExpressions;

namespace Zirve.Api.Content;

/// <summary>
/// Derslere bağlı alıştırmaları okur.
/// <code>
/// content/
///   exercises/{yol}/{bölüm}/NN-slug.yaml      dersle aynı yol ve dosya adı; exercises: [...]
///   en/exercises/{yol}/{bölüm}/NN-slug.yaml   İngilizce metinler (aynı sırayla); kod verilmezse Türkçesi kullanılır
/// </code>
/// Alıştırmalar tarayıcıda çalışır; bu yüzden yalnızca JavaScript ve TypeScript desteklenir. Her alıştırma
/// dersteki bir "## " başlığına bağlanır ve arayüzde o bölümün yanında gösterilir.
/// </summary>
public static partial class ContentLoader
{
    private static readonly string[] ExerciseLanguages = ["javascript", "typescript"];

    private static List<TrackContent> AttachExercises(string root, List<TrackContent> tracks, List<string> errors)
    {
        var directory = Path.Combine(root, "exercises");
        if (!Directory.Exists(directory))
        {
            return tracks;
        }

        var exercises = new Dictionary<(string Track, string Module, string Lesson), List<ExerciseContent>>();

        foreach (var file in Directory.EnumerateFiles(directory, "*", SearchOption.AllDirectories).Order(StringComparer.Ordinal))
        {
            var where = Relative(root, file);
            var (lesson, parts) = FindLessonFor(directory, file, tracks);

            if (lesson is null)
            {
                errors.Add($"{where}: Türkçe karşılığı olan bir ders yok (exercises/yol/bölüm/NN-slug.yaml, ders dosyasıyla aynı ad).");
                continue;
            }

            var meta = ReadYaml<ExerciseFileYaml>(where, File.ReadAllText(file), errors);
            if (meta is null)
            {
                continue;
            }

            if (meta.Exercises.Count == 0)
            {
                errors.Add($"{where}: en az bir alıştırma olmalı.");
                continue;
            }

            var turkishSections = SectionHeadings(lesson.Markdown);
            var englishSections = lesson.English is null ? null : SectionHeadings(lesson.English.Markdown);

            // Alıştırma, bölümün sırasıyla eşleştiği için İngilizce dersin "## " başlık sayısı Türkçesiyle aynı olmalı.
            if (englishSections is not null && englishSections.Count != turkishSections.Count)
            {
                errors.Add($"{where}: İngilizce derste {englishSections.Count}, Türkçe derste {turkishSections.Count} '## ' başlığı var; "
                           + "alıştırmaların doğru bölüme bağlanması için sayılar eşit olmalı.");
            }

            var list = new List<ExerciseContent>();

            foreach (var (exercise, index) in meta.Exercises.Select((e, i) => (e, i)))
            {
                var parsed = ParseExercise(exercise, turkishSections, $"{where} › alıştırma {index + 1}", errors);
                if (parsed is not null)
                {
                    list.Add(parsed);
                }
            }

            exercises[(parts[0], parts[1], lesson.Slug)] = list;
        }

        ApplyEnglishExercises(root, tracks, exercises, errors);

        return [.. tracks.Select(track => track with
        {
            Modules = [.. track.Modules.Select(module => module with
            {
                Lessons = [.. module.Lessons.Select(lesson =>
                    exercises.TryGetValue((track.Slug, module.Slug, lesson.Slug), out var list) ? lesson with { Exercises = list } : lesson)],
            })],
        })];
    }

    private static ExerciseContent? ParseExercise(ExerciseYaml exercise, List<string> sections, string where, List<string> errors)
    {
        var before = errors.Count;

        Require(exercise.Section, where, "section", errors);
        Require(exercise.Title, where, "title", errors);
        Require(exercise.Instructions, where, "instructions", errors);
        Require(exercise.Solution, where, "solution", errors);

        var section = sections.IndexOf(exercise.Section.Trim());
        if (!string.IsNullOrWhiteSpace(exercise.Section) && section < 0)
        {
            errors.Add($"{where}: derste '## {exercise.Section.Trim()}' başlığı yok.");
        }

        if (!ExerciseLanguages.Contains(exercise.Language))
        {
            errors.Add($"{where}: language {string.Join(" ya da ", ExerciseLanguages)} olmalı.");
        }

        if (exercise.Checks.Count == 0)
        {
            errors.Add($"{where}: en az bir denetim (checks) olmalı.");
        }

        var checks = new List<ExerciseCheck>();

        foreach (var (check, index) in exercise.Checks.Select((c, i) => (c, i)))
        {
            var label = $"{where} › denetim {index + 1}";
            Require(check.Name, label, "name", errors);

            var kinds = new (string Kind, string? Value)[] { ("test", check.Test), ("output", check.Output), ("pattern", check.Pattern) }
                .Where(pair => pair.Value is not null)
                .ToList();

            if (kinds.Count != 1 || string.IsNullOrWhiteSpace(kinds[0].Value))
            {
                errors.Add($"{label}: test, output ve pattern alanlarından yalnızca biri dolu olmalı.");
                continue;
            }

            var (kind, value) = kinds[0];

            if (kind == "pattern")
            {
                try
                {
                    _ = new Regex(value!);
                }
                catch (ArgumentException ex)
                {
                    errors.Add($"{label}: pattern geçerli bir düzenli ifade değil: {ex.Message}");
                }
            }

            // YAML blok değerlerinin sonundaki satır sonu atılır; çıktı da karşılaştırılmadan önce aynı şekilde kırpılır.
            checks.Add(new ExerciseCheck(check.Name.Trim(), kind, value!.Replace("\r\n", "\n", StringComparison.Ordinal).Trim()));
        }

        if (exercise.Hints.Any(string.IsNullOrWhiteSpace))
        {
            errors.Add($"{where}: boş ipucu var.");
        }

        if (errors.Count > before)
        {
            return null;
        }

        return new ExerciseContent(
            section,
            exercise.Title.Trim(),
            exercise.Language,
            exercise.Instructions.Trim(),
            TrimCode(exercise.Starter),
            TrimCode(exercise.Solution),
            string.IsNullOrWhiteSpace(exercise.Setup) ? null : TrimCode(exercise.Setup),
            checks,
            [.. exercise.Hints.Select(hint => hint.Trim())]);
    }

    private static void ApplyEnglishExercises(
        string root,
        List<TrackContent> tracks,
        Dictionary<(string Track, string Module, string Lesson), List<ExerciseContent>> exercises,
        List<string> errors)
    {
        var directory = Path.Combine(root, EnglishDirectory, "exercises");
        if (!Directory.Exists(directory))
        {
            return;
        }

        foreach (var file in Directory.EnumerateFiles(directory, "*", SearchOption.AllDirectories).Order(StringComparer.Ordinal))
        {
            var where = Relative(root, file);
            var (lesson, parts) = FindLessonFor(directory, file, tracks);

            if (lesson is null || !exercises.TryGetValue((parts[0], parts[1], lesson.Slug), out var list))
            {
                errors.Add($"{where}: Türkçe karşılığı olan bir alıştırma dosyası değil (yol, bölüm ve dosya adı aynı olmalı).");
                continue;
            }

            var meta = ReadYaml<ExerciseTextFileYaml>(where, File.ReadAllText(file), errors);
            if (meta is null)
            {
                continue;
            }

            if (meta.Exercises.Count != list.Count)
            {
                errors.Add($"{where}: {list.Count} alıştırma bekleniyor, {meta.Exercises.Count} var.");
                continue;
            }

            for (var index = 0; index < list.Count; index++)
            {
                var text = meta.Exercises[index];
                var turkish = list[index];
                var label = $"{where} › alıştırma {index + 1}";
                var before = errors.Count;

                Require(text.Title, label, "title", errors);
                Require(text.Instructions, label, "instructions", errors);

                if (text.Checks.Count != turkish.Checks.Count || text.Checks.Any(string.IsNullOrWhiteSpace))
                {
                    errors.Add($"{label}: {turkish.Checks.Count} denetim adı bekleniyor, {text.Checks.Count} var.");
                }

                if (text.Hints.Count != turkish.Hints.Count || text.Hints.Any(string.IsNullOrWhiteSpace))
                {
                    errors.Add($"{label}: {turkish.Hints.Count} ipucu bekleniyor, {text.Hints.Count} var.");
                }

                if (errors.Count == before)
                {
                    list[index] = turkish with
                    {
                        English = new ExerciseText(
                            text.Title.Trim(),
                            text.Instructions.Trim(),
                            [.. text.Checks.Select(name => name.Trim())],
                            [.. text.Hints.Select(hint => hint.Trim())],
                            string.IsNullOrWhiteSpace(text.Starter) ? null : TrimCode(text.Starter),
                            string.IsNullOrWhiteSpace(text.Solution) ? null : TrimCode(text.Solution)),
                    };
                }
            }
        }
    }

    /// <summary><c>{kök}/{yol}/{bölüm}/NN-slug.yaml</c> dosyasının bağlı olduğu dersi bulur.</summary>
    private static (LessonContent? Lesson, string[] Parts) FindLessonFor(string directory, string file, List<TrackContent> tracks)
    {
        var parts = Path.GetRelativePath(directory, file).Replace('\\', '/').Split('/');
        var match = parts.Length == 3 ? NumberedFileName().Match(parts[2]) : null;

        if (match is not { Success: true } || match.Groups[3].Value != "yaml")
        {
            return (null, parts);
        }

        var lesson = tracks.FirstOrDefault(t => t.Slug == parts[0])?.Modules.FirstOrDefault(m => m.Slug == parts[1])
            ?.Lessons.FirstOrDefault(l => l.Slug == match.Groups[2].Value && l.Order == int.Parse(match.Groups[1].Value));

        return (lesson, parts);
    }

    /// <summary>
    /// Markdown'daki "## " başlıklarını sırasıyla döndürür; kod blokları içindekiler sayılmaz. Arayüzdeki bölme
    /// (web/src/lib/exercises/sections.ts) aynı kuralı uygular.
    /// </summary>
    internal static List<string> SectionHeadings(string markdown)
    {
        var headings = new List<string>();
        var inFence = false;

        foreach (var line in markdown.Replace("\r\n", "\n", StringComparison.Ordinal).Split('\n'))
        {
            if (line.TrimStart().StartsWith("```", StringComparison.Ordinal))
            {
                inFence = !inFence;
                continue;
            }

            if (!inFence && line.StartsWith("## ", StringComparison.Ordinal))
            {
                headings.Add(line[3..].Trim());
            }
        }

        return headings;
    }

    // Kod bloklarının girintisi korunur; yalnızca baştaki ve sondaki boş satırlar atılır.
    private static string TrimCode(string code) => code.Replace("\r\n", "\n", StringComparison.Ordinal).Trim('\n').TrimEnd();

    // ================================================================ YAML modelleri

    private sealed class ExerciseFileYaml
    {
        public List<ExerciseYaml> Exercises { get; set; } = [];
    }

    private sealed class ExerciseYaml
    {
        /// <summary>Alıştırmanın bağlı olduğu "## " başlığının metni.</summary>
        public string Section { get; set; } = string.Empty;

        public string Title { get; set; } = string.Empty;

        public string Language { get; set; } = "javascript";

        public string Instructions { get; set; } = string.Empty;

        public string Starter { get; set; } = string.Empty;

        public string Solution { get; set; } = string.Empty;

        /// <summary>Kullanıcının kodundan önce çalışan, görünmeyen hazırlık kodu (ör. sahte fetch).</summary>
        public string Setup { get; set; } = string.Empty;

        public List<ExerciseCheckYaml> Checks { get; set; } = [];

        public List<string> Hints { get; set; } = [];
    }

    private sealed class ExerciseCheckYaml
    {
        public string Name { get; set; } = string.Empty;

        public string? Test { get; set; }

        public string? Output { get; set; }

        public string? Pattern { get; set; }
    }

    private sealed class ExerciseTextFileYaml
    {
        public List<ExerciseTextYaml> Exercises { get; set; } = [];
    }

    private sealed class ExerciseTextYaml
    {
        public string Title { get; set; } = string.Empty;

        public string Instructions { get; set; } = string.Empty;

        /// <summary>Denetim adları, Türkçe dosyadaki sırayla.</summary>
        public List<string> Checks { get; set; } = [];

        public List<string> Hints { get; set; } = [];

        public string Starter { get; set; } = string.Empty;

        public string Solution { get; set; } = string.Empty;
    }
}
