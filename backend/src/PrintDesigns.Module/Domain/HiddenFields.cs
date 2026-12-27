using System.Text.Json.Nodes;
using PrintDesigns.Contracts;

namespace PrintDesigns.Domain;

/// <summary>
/// Fields that the platform admin keeps from tenants. Hiding stops new use only: a design that already has the
/// field keeps it, so that an invoice in use never loses a value overnight.
/// </summary>
public static class HiddenFields
{
    private const string SourcePrefix = "SOURCE:";

    public static string SourceScope(string code) => SourcePrefix + code;

    /// <summary>A field inside a list is written as <c>invoice.lines/quantity</c>.</summary>
    public static bool Exists(string scope, string path, IReadOnlyList<FieldDefinition> fields, IReadOnlyList<ReportSource> sources)
    {
        if (scope.StartsWith(SourcePrefix, StringComparison.Ordinal))
            return sources.Any(s => SourceScope(s.Code) == scope && s.Fields.Any(f => f.Code == path));
        return fields.Any(f => f.Path == path || f.Children?.Any(c => $"{f.Path}/{c.Path}" == path) == true);
    }

    /// <summary>What is left for a tenant. Lists and sources with nothing left in them go too.</summary>
    public static DesignScope Without(DesignScope scope, string documentType, IReadOnlyCollection<PrintHiddenField> hidden)
    {
        if (hidden.Count == 0) return scope;
        var keys = hidden.Select(h => (h.Scope, h.Path)).ToHashSet();
        bool Shown(string path) => !keys.Contains((documentType, path));

        var fields = new List<FieldDefinition>();
        foreach (var f in scope.Fields.Where(f => Shown(f.Path)))
        {
            if (f.Children is null) { fields.Add(f); continue; }
            var children = f.Children.Where(c => Shown($"{f.Path}/{c.Path}")).ToList();
            if (children.Count > 0) fields.Add(f with { Children = children });
        }
        var sources = scope.Sources
            .Select(s => s with { Fields = s.Fields.Where(f => !keys.Contains((SourceScope(s.Code), f.Code))).ToList() })
            .Where(s => s.Fields.Count > 0).ToList();
        return new(fields, sources);
    }

    /// <summary>True when the design needs this field: without it, the design is no longer valid.</summary>
    public static bool UsedIn(string json, string documentType, DesignScope full, PrintHiddenField field)
    {
        var name = field.Path[(field.Path.LastIndexOf('/') + 1)..];
        if (!json.Contains(name, StringComparison.Ordinal)) return false;
        return DesignValidator.Validate(json, documentType, Without(full, documentType, [field])).Count
            > DesignValidator.Validate(json, documentType, full).Count;
    }

    /// <summary>Takes the values out of a document's data before it goes to the tenant's browser.</summary>
    public static void Strip(JsonObject data, IEnumerable<PrintHiddenField> hidden)
    {
        foreach (var path in hidden.Select(h => h.Path))
        {
            var slash = path.IndexOf('/');
            if (slash < 0) { Remove(data, path); continue; }
            if (Find(data, path[..slash]) is JsonArray rows)
                foreach (var row in rows.OfType<JsonObject>()) Remove(row, path[(slash + 1)..]);
        }
    }

    private static JsonNode? Find(JsonNode? from, string path)
    {
        foreach (var part in path.Split('.')) from = (from as JsonObject)?[part];
        return from;
    }

    private static void Remove(JsonObject from, string path)
    {
        var dot = path.LastIndexOf('.');
        if ((dot < 0 ? from : Find(from, path[..dot])) is JsonObject parent) parent.Remove(path[(dot + 1)..]);
    }
}
