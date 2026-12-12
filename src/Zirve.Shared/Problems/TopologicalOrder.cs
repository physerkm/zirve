using System.Text.Json;

namespace Zirve.Shared.Problems;

/// <summary>
/// <see cref="CompareModes.TopologicalOrder"/> karşılaştırmasının kuralları. Fonksiyon <c>(int n, int[][] edges)</c>
/// alır; <c>[a, b]</c> kenarı, <c>b</c>'nin <c>a</c>'dan önce gelmesi gerektiğini söyler (ön koşul). Birden fazla geçerli
/// sıra olabileceği için sonuç tek bir beklenen diziyle karşılaştırılmaz:
/// <list type="bullet">
///   <item>Beklenen değer boş diziyse (döngü var, sıra yok) sonuç da boş dizi olmalıdır.</item>
///   <item>Değilse sonuç, <c>0..n-1</c> arasındaki her sayıyı tam bir kez içermeli ve bütün kenarlara uymalıdır.</item>
/// </list>
/// İçerik yüklenirken beklenen değerlerin kendisi de aynı kuralla doğrulanır; Runner sonuçları bununla değerlendirir.
/// </summary>
public static class TopologicalOrder
{
    public static bool Matches(JsonElement expected, JsonElement actual, JsonElement args)
    {
        if (expected.ValueKind != JsonValueKind.Array || actual.ValueKind != JsonValueKind.Array)
        {
            return false;
        }

        return expected.GetArrayLength() == 0 ? actual.GetArrayLength() == 0 : IsValidOrder(actual, args);
    }

    /// <summary>Sonuç, girdideki <c>n</c> düğümün bütün kenarlara uyan bir sıralaması mı?</summary>
    public static bool IsValidOrder(JsonElement order, JsonElement args)
    {
        if (!TryReadInput(args, out var count, out var edges)
            || order.ValueKind != JsonValueKind.Array
            || order.GetArrayLength() != count)
        {
            return false;
        }

        var position = new int[count];
        Array.Fill(position, -1);
        var index = 0;

        foreach (var item in order.EnumerateArray())
        {
            if (item.ValueKind != JsonValueKind.Number || !item.TryGetInt32(out var node) || node < 0 || node >= count || position[node] >= 0)
            {
                return false;
            }

            position[node] = index++;
        }

        foreach (var (after, before) in edges)
        {
            if (after < 0 || after >= count || before < 0 || before >= count || position[before] >= position[after])
            {
                return false;
            }
        }

        return true;
    }

    private static bool TryReadInput(JsonElement args, out int count, out List<(int After, int Before)> edges)
    {
        count = 0;
        edges = [];

        if (args.ValueKind != JsonValueKind.Array || args.GetArrayLength() != 2)
        {
            return false;
        }

        var first = args[0];
        var second = args[1];
        if (first.ValueKind != JsonValueKind.Number || !first.TryGetInt32(out count) || count < 0 || second.ValueKind != JsonValueKind.Array)
        {
            return false;
        }

        foreach (var edge in second.EnumerateArray())
        {
            if (edge.ValueKind != JsonValueKind.Array
                || edge.GetArrayLength() != 2
                || !edge[0].TryGetInt32(out var after)
                || !edge[1].TryGetInt32(out var before))
            {
                return false;
            }

            edges.Add((after, before));
        }

        return true;
    }
}
