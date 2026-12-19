using Zirve.Api.Data.Entities;
using Zirve.Shared.Problems;

namespace Zirve.Api.Content;

public sealed class ContentOptions
{
    public const string SectionName = "Content";

    /// <summary>İçerik klasörü. Boşsa uygulama kökünden yukarı doğru "content" klasörü aranır.</summary>
    public string? Path { get; set; }
}

/// <summary>İçerik dosyalarında bir ya da daha fazla hata bulunduğunda fırlatılır; bütün hataları birlikte taşır.</summary>
public sealed class ContentException(IReadOnlyList<string> errors)
    : Exception($"İçerik dosyalarında {errors.Count} hata bulundu:{Environment.NewLine}- {string.Join(Environment.NewLine + "- ", errors)}")
{
    public IReadOnlyList<string> Errors { get; } = errors;
}

public sealed record ContentBundle(
    IReadOnlyList<TrackContent> Tracks,
    IReadOnlyList<QuizContent> Quizzes,
    IReadOnlyList<ProblemContent> Problems,
    string Hash);

public sealed record TrackContent(
    string Slug,
    string Title,
    string Description,
    string Icon,
    string Accent,
    string Category,
    int Order,
    IReadOnlyList<ModuleContent> Modules,
    TrackText? English = null);

public sealed record ModuleContent(
    string Slug,
    string Title,
    string Description,
    int Order,
    IReadOnlyList<LessonContent> Lessons,
    TrackText? English = null);

public sealed record LessonContent(
    string Slug,
    string Title,
    string Summary,
    ContentLevel Level,
    int Order,
    string Markdown,
    LessonText? English = null,
    IReadOnlyList<ExerciseContent>? Exercises = null)
{
    /// <summary>Dersin sonunda önerilen problemlerin slug'ları, gösterilecek sırayla.</summary>
    public IReadOnlyList<string> Problems { get; init; } = [];
}

/// <summary>
/// Dersin bir bölümüne bağlı alıştırma ya da soru. <see cref="Section"/>, Türkçe dersteki "## " başlıklarının 0 tabanlı
/// sırasıdır; İngilizce derste de aynı sıradaki başlığa denk gelir. <see cref="Type"/> "code" (kod alıştırması) ya da
/// "choice" (çoktan seçmeli soru) olur; sorularda soru metni <see cref="Instructions"/>'tadır, kod alanları boştur.
/// <see cref="ServerOnly"/>: C# alıştırması tarayıcıda çalıştırılamaz (ör. bellek ayırmayı ölçer; tarayıcıdaki .NET
/// yorumlayıcısında sonuç farklıdır), yalnızca sunucuda çalışır.
/// </summary>
public sealed record ExerciseContent(
    int Section,
    string Title,
    string Language,
    string Instructions,
    string Starter,
    string Solution,
    string? Setup,
    IReadOnlyList<ExerciseCheck> Checks,
    IReadOnlyList<string> Hints,
    ExerciseText? English = null,
    string Type = ExerciseTypes.Code,
    ExerciseChoice? Choice = null,
    bool ServerOnly = false);

public static class ExerciseTypes
{
    public const string Code = "code";
    public const string Choice = "choice";
}

/// <summary>Çoktan seçmeli sorunun seçenekleri, doğru seçeneğin 0 tabanlı sırası ve açıklaması.</summary>
public sealed record ExerciseChoice(IReadOnlyList<string> Options, int Answer, string Explanation);

/// <summary>Alıştırmanın bir denetimi. <see cref="Kind"/>: test (doğru olması gereken ifade), output (beklenen çıktı) ya da pattern (kodda geçmesi gereken düzenli ifade).</summary>
public sealed record ExerciseCheck(string Name, string Kind, string Value);

/// <summary>Alıştırmanın İngilizce metinleri; kod verilmezse Türkçe dosyadaki kod kullanılır. Sorularda Options ve Explanation da çevrilir.</summary>
public sealed record ExerciseText(
    string Title,
    string Instructions,
    IReadOnlyList<string> CheckNames,
    IReadOnlyList<string> Hints,
    string? Starter,
    string? Solution,
    IReadOnlyList<string>? Options = null,
    string? Explanation = null);

public sealed record QuizContent(
    string Slug,
    string TrackSlug,
    string Title,
    string Description,
    ContentLevel Level,
    int? TimeLimitMinutes,
    int Order,
    IReadOnlyList<QuestionContent> Questions,
    TrackText? English = null);

public sealed record QuestionContent(
    string Text,
    string Explanation,
    Difficulty Difficulty,
    IReadOnlyList<OptionContent> Options,
    QuestionText? English = null)
{
    public bool IsMultiple => Options.Count(option => option.IsCorrect) > 1;
}

public sealed record OptionContent(string Text, bool IsCorrect);

public sealed record ProblemContent(
    string Slug,
    int Number,
    string Title,
    Difficulty Difficulty,
    IReadOnlyList<string> Tags,
    IReadOnlyList<string> Languages,
    ProblemSpec Spec,
    string Statement,
    IReadOnlyList<string> Hints,
    string? Editorial,
    IReadOnlyDictionary<string, string> Solutions,
    IReadOnlyList<StoredTest> Tests,
    ProblemText? English = null);

// ------------------------------------------------------------------ İngilizce çeviriler (content/en/)
// Yalnızca çevrilen metinleri taşır; sıra, düzey, süre, cevaplar, imza ve testler Türkçe dosyadan gelir.
// Bir içeriğin çevirisi yoksa English null'dır ve İngilizce sitede Türkçe metin gösterilir.

/// <summary>Yol, bölüm ya da testin İngilizce başlığı ve açıklaması.</summary>
public sealed record TrackText(string Title, string Description);

public sealed record LessonText(string Title, string Summary, string Markdown);

/// <summary>Şıklar Türkçe dosyadaki sırayla birebir eşleşir.</summary>
public sealed record QuestionText(string Text, string Explanation, IReadOnlyList<string> Options);

public sealed record ProblemText(
    string Title,
    string Statement,
    IReadOnlyList<string> Hints,
    string? Editorial,
    IReadOnlyDictionary<string, string> Solutions);
