using System.Text.Json.Nodes;

namespace PrintDesigns.Domain;

/// <summary>
/// The parts of a general design that its copies may not change. The version that was copied decides what is
/// locked, never the copy. The designer (tree.ts) applies the same rules, but only this check can be trusted.
/// </summary>
public static class DesignLocks
{
    public static void EnsureKept(string originalJson, JsonObject copy)
    {
        var original = JsonNode.Parse(originalJson)!.AsObject();
        var broken = new List<string>();
        var used = new HashSet<string>();

        if (IsTrue(original["pageLocked"]))
        {
            Texts(original["page"], used);
            foreach (var part in new[] { "pageLocked", "page", "theme" })
                if (!JsonNode.DeepEquals(original[part], copy[part])) broken.Add($"{part}: is locked");
        }
        foreach (var section in new[] { "header", "body", "footer" })
            Blocks(Objects(original[section]), Objects(copy[section]), broken, used);
        Data(original, copy, broken, used);

        if (broken.Count > 0) throw new PrintDesignException(403, "ELEMENT_LOCKED", broken.Take(20).ToList());
    }

    /// <summary>Blocks that are locked, or hold a locked one, stay in their list and in their order.</summary>
    private static void Blocks(List<JsonObject> original, List<JsonObject> copy, List<string> broken, HashSet<string> used)
    {
        var fixedBlocks = original.Where(HoldsLock).ToList();
        if (fixedBlocks.Count == 0) return;
        var ids = fixedBlocks.Select(Id).ToList();
        var found = copy.Where(b => ids.Contains(Id(b))).ToList();
        if (!ids.SequenceEqual(found.Select(Id))) broken.Add($"{string.Join(", ", ids)}: moved or removed");

        foreach (var block in fixedBlocks)
        {
            if (IsTrue(block["locked"])) Texts(block, used);
            if (found.FirstOrDefault(b => Id(b) == Id(block)) is not { } now) continue;
            if (IsTrue(block["locked"]))
            {
                if (!JsonNode.DeepEquals(block, now)) broken.Add($"{Id(block)}: is locked");
                continue;
            }
            // Only the other blocks inside a holder may change: a condition or a size on it could hide the locked one.
            if (!JsonNode.DeepEquals(Shell(block), Shell(now))) { broken.Add($"{Id(block)}: holds a locked element"); continue; }
            var (before, after) = (Objects(block["columns"]), Objects(now["columns"]));
            for (var i = 0; i < before.Count; i++) Blocks(Objects(before[i]["blocks"]), Objects(after[i]["blocks"]), broken, used);
            Items(Objects(block["items"]), Objects(now["items"]), broken, used);
        }
    }

    /// <summary>In a free area the place and the size of a locked block are locked too.</summary>
    private static void Items(List<JsonObject> original, List<JsonObject> copy, List<string> broken, HashSet<string> used)
    {
        foreach (var item in original)
        {
            if (item["block"] is not JsonObject block || !IsTrue(block["locked"])) continue;
            Texts(block, used);
            var same = copy.Where(i => i["block"] is JsonObject b && Id(b) == Id(block)).ToList();
            if (same.Count != 1 || !JsonNode.DeepEquals(item, same[0])) broken.Add($"{Id(block)}: is locked");
        }
    }

    /// <summary>A locked table is worth little if its dataset can be filtered differently, so what it reads is locked as well.</summary>
    private static void Data(JsonObject original, JsonObject copy, List<string> broken, HashSet<string> used)
    {
        foreach (var set in Objects(original["datasets"]).Where(d => used.Contains($"datasets.{Id(d)}")))
        {
            foreach (var filter in Objects(set["filters"]))
                foreach (var name in new[] { "param", "param2" })
                    if (Text(filter[name]) is { } id) used.Add($"params.{id}");
            Same(set, Objects(copy["datasets"]).Where(d => Id(d) == Id(set)), $"datasets.{Id(set)}");
        }
        foreach (var p in Objects(original["params"]).Where(p => used.Contains($"params.{Id(p)}")))
            Same(p, Objects(copy["params"]).Where(x => Id(x) == Id(p)), $"params.{Id(p)}");
        foreach (var c in Objects(original["calculated"]).Where(c => used.Contains(Text(c["list"]) ?? "")))
            Same(c, Objects(copy["calculated"]).Where(x => Text(x["list"]) == Text(c["list"]) && Text(x["code"]) == Text(c["code"])), $"calculated.{Text(c["code"])}");

        void Same(JsonObject before, IEnumerable<JsonObject> matches, string at)
        {
            var now = matches.ToList();
            if (now.Count != 1 || !JsonNode.DeepEquals(before, now[0])) broken.Add($"{at}: is used by a locked element");
        }
    }

    private static bool HoldsLock(JsonObject block) => IsTrue(block["locked"])
        || Objects(block["columns"]).Any(c => Objects(c["blocks"]).Any(HoldsLock))
        || Objects(block["items"]).Any(i => i["block"] is JsonObject b && HoldsLock(b));

    /// <summary>The block without the blocks inside it.</summary>
    private static JsonObject Shell(JsonObject block)
    {
        var shell = block.DeepClone().AsObject();
        shell.Remove("items");
        foreach (var column in Objects(shell["columns"])) column.Remove("blocks");
        return shell;
    }

    private static void Texts(JsonNode? node, HashSet<string> into)
    {
        if (node is JsonObject o) foreach (var (_, value) in o) Texts(value, into);
        else if (node is JsonArray a) foreach (var value in a) Texts(value, into);
        else if (Text(node) is { } text)
        {
            into.Add(text);
            foreach (var (path, _) in TextFields.In(text)) into.Add(path);
        }
    }

    private static List<JsonObject> Objects(JsonNode? list) => (list as JsonArray)?.OfType<JsonObject>().ToList() ?? [];
    private static string? Text(JsonNode? node) => node is JsonValue v && v.TryGetValue<string>(out var s) ? s : null;
    private static string Id(JsonObject block) => Text(block["id"]) ?? "";
    private static bool IsTrue(JsonNode? node) => node is JsonValue v && v.TryGetValue<bool>(out var b) && b;
}
