using System.ComponentModel.DataAnnotations;
using System.Text.Json;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using Zirve.Api.Data;
using Zirve.Api.Features.Catalog;
using Zirve.Api.Infrastructure;
using Zirve.Shared.Problems;

namespace Zirve.Api.Features.Exercises;

public sealed class ExerciseRunRequest
{
    [Required(ErrorMessageResourceType = typeof(ValidationMessages), ErrorMessageResourceName = nameof(ValidationMessages.CodeRequired))]
    [StringLength(50_000, ErrorMessageResourceType = typeof(ValidationMessages), ErrorMessageResourceName = nameof(ValidationMessages.CodeTooLong))]
    public string Code { get; set; } = string.Empty;

    /// <summary>true: denetimleri de çalıştır ("Kontrol et"); false: yalnızca kodu çalıştır.</summary>
    public bool Check { get; set; }
}

/// <summary>
/// Sunucuda çalışan ders alıştırmaları (C# ve Dart). Diğer diller tarayıcıda çalıştığı için bu uç noktayı kullanmaz.
/// Denetimler istemciden alınmaz; dersin içeriğinden okunur.
/// </summary>
public static class ExerciseEndpoints
{
    public static RouteGroupBuilder MapExerciseEndpoints(this RouteGroupBuilder api)
    {
        api.MapPost("/tracks/{trackSlug}/lessons/{lessonSlug}/exercises/{index:int}/run", RunAsync)
            .RequireAuthorization()
            .RequireRateLimiting(RateLimitPolicies.Execute)
            .WithTags("Öğrenme yolları")
            .WithSummary("Dersin sunucuda çalışan (C# ya da Dart) alıştırmasını çalıştırır; istenirse denetler.");

        return api;
    }

    private static async Task<Results<Ok<ExerciseRunResponse>, NotFound>> RunAsync(
        string trackSlug,
        string lessonSlug,
        int index,
        ExerciseRunRequest request,
        AppDbContext db,
        ICodeRunner runner,
        CancellationToken cancellationToken)
    {
        var en = Localization.IsEnglish;

        var json = await db.Lessons
            .AsNoTracking()
            .Where(lesson => lesson.Track.Slug == trackSlug && lesson.Slug == lessonSlug)
            .Select(lesson => en ? lesson.ExercisesEn : lesson.Exercises)
            .FirstOrDefaultAsync(cancellationToken);

        var exercises = json is null ? [] : JsonSerializer.Deserialize<List<LessonExercise>>(json, JsonSerializerOptions.Web) ?? [];
        var exercise = index >= 0 && index < exercises.Count ? exercises[index] : null;

        if (exercise is null || exercise.Type != "code" || !Languages.ServerExercises.Contains(exercise.Language))
        {
            return TypedResults.NotFound();
        }

        return TypedResults.Ok(await ExerciseJudge.RunAsync(exercise, request.Code, request.Check, runner, cancellationToken));
    }
}
