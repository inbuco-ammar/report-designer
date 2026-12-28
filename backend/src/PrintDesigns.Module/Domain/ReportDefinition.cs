using System.Text.Json;
using System.Text.RegularExpressions;
using PrintDesigns.Contracts;

namespace PrintDesigns.Domain;

/// <summary>What a design may refer to: ready-made fields and the approved report sources.</summary>
public sealed record DesignScope(IReadOnlyList<FieldDefinition> Fields, IReadOnlyList<ReportSource> Sources);

public sealed record Label(string? Ar, string? En);

public sealed record ReportColumn(string? Code, string? Field, string? Step, string? Agg, Label? Label);
public sealed record ReportFilter(string? Field, string? Op, string? Value, string? Value2, string? Param, string? Param2);
public sealed record ReportSort(string? Column, string? Dir);
public sealed record ReportDataset(
    string? Id, Label? Name, string? Source, string? Match,
    List<ReportColumn>? Columns, List<ReportFilter>? Filters, List<ReportSort>? Sort, int Limit);
public sealed record ReportParam(string? Id, Label? Label, string? Type, string? Default, bool Required);
public sealed record CalculatedField(string? List, string? Code, Label? Label, string? Type, string? Expression);

/// <summary>The data half of a report design: datasets, run-time parameters and calculated fields.</summary>
public sealed partial record ReportDefinition(List<ReportDataset>? Datasets, List<ReportParam>? Params, List<CalculatedField>? Calculated)
{
    public const string DocumentType = "REPORT";
    public const int MaxRows = 5000;
    /// <summary>An Excel file has no pages to draw, so it takes far longer lists.</summary>
    public const int MaxExportRows = 50_000;

    public static readonly string[] Aggregates = ["NONE", "SUM", "AVG", "MIN", "MAX", "COUNT", "COUNT_DISTINCT"];
    public static readonly string[] Steps = ["NONE", "MONTH", "YEAR"];
    public static readonly string[] Operators =
        ["EQ", "NE", "GT", "GTE", "LT", "LTE", "BETWEEN", "CONTAINS", "STARTS_WITH", "IN", "IS_EMPTY", "NOT_EMPTY"];

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    [GeneratedRegex("^[a-z][a-z0-9_]{0,29}$")]
    private static partial Regex CodePattern();

    [GeneratedRegex(@"\[([^\]]*)\]")]
    private static partial Regex References();

    public static ReportDefinition Parse(string designJson) =>
        JsonSerializer.Deserialize<ReportDefinition>(designJson, Json) ?? new(null, null, null);

    /// <summary>Checks the definition and returns the fields it adds: <c>params.*</c> and <c>datasets.*</c>.</summary>
    public static IReadOnlyList<FieldDefinition> Check(JsonElement root, string documentType, DesignScope scope, Action<string, string> error)
    {
        ReportDefinition d;
        try { d = root.Deserialize<ReportDefinition>(Json)!; }
        catch (JsonException) { error("data", "is not in the expected form"); return []; }

        var datasets = d.Datasets ?? [];
        var parameters = d.Params ?? [];
        var calculated = d.Calculated ?? [];
        if (documentType != DocumentType && (datasets.Count > 0 || parameters.Count > 0)) { error("datasets", "are only for reports"); return []; }
        if (datasets.Count > 10) error("datasets", "at most 10");
        if (parameters.Count > 20) error("params", "at most 20");
        if (calculated.Count > 40) error("calculated", "at most 40");

        var fields = new List<FieldDefinition>();
        var seen = new HashSet<string>();

        foreach (var p in parameters)
        {
            var at = $"params.{p.Id}";
            if (!IsCode(p.Id) || !seen.Add(at)) error(at, "needs its own id");
            if (p.Type is not ("TEXT" or "NUMBER" or "DATE")) error(at, "unknown type");
            CheckLabel(p.Label, at, error);
            fields.Add(new(at, p.Type switch { "NUMBER" => FieldType.Number, "DATE" => FieldType.Date, _ => FieldType.Text }, p.Label?.Ar ?? "", p.Label?.En ?? ""));
        }

        foreach (var set in datasets)
        {
            var at = $"datasets.{set.Id}";
            if (!IsCode(set.Id) || !seen.Add(at)) error(at, "needs its own id");
            CheckLabel(set.Name, at, error);
            var source = scope.Sources.FirstOrDefault(s => s.Code == set.Source);
            if (source is null) { error(at, "unknown source"); continue; }
            if (set.Match is not (null or "ALL" or "ANY")) error(at, "match must be ALL or ANY");
            if (set.Limit is < 0 or > MaxRows) error(at, $"limit must be between 0 and {MaxRows}");
            fields.Add(new(at, FieldType.List, set.Name?.Ar ?? "", set.Name?.En ?? "", CheckDataset(set, source, parameters, at, error)));
        }

        foreach (var c in calculated)
        {
            var at = $"calculated.{c.Code}";
            var index = fields.FindIndex(f => f.Path == c.List && f.Type == FieldType.List);
            var list = index >= 0 ? fields[index] : scope.Fields.FirstOrDefault(f => f.Path == c.List && f.Type == FieldType.List);
            if (list is null) { error(at, "unknown list"); continue; }
            if (!IsCode(c.Code) || list.Children!.Any(f => f.Path == c.Code)) error(at, "needs its own code");
            if (c.Type is not ("text" or "number" or "currency" or "percent")) error(at, "unknown type");
            CheckLabel(c.Label, at, error);
            if (string.IsNullOrWhiteSpace(c.Expression) || c.Expression.Length > 500) error(at, "needs an expression of up to 500 letters");
            else
                foreach (Match m in References().Matches(c.Expression))
                    if (list.Children!.All(f => f.Path != m.Groups[1].Value)) error(at, $"unknown field '{m.Groups[1].Value}'");

            var type = c.Type switch { "number" => FieldType.Number, "currency" => FieldType.Currency, "percent" => FieldType.Percent, _ => FieldType.Text };
            var extended = list with { Children = [.. list.Children!, new(c.Code ?? "", type, c.Label?.Ar ?? "", c.Label?.En ?? "")] };
            if (index >= 0) fields[index] = extended;
            else fields.Add(extended);
        }
        return fields;
    }

    private static List<FieldDefinition> CheckDataset(ReportDataset set, ReportSource source, List<ReportParam> parameters, string at, Action<string, string> error)
    {
        var children = new List<FieldDefinition>();
        var columns = set.Columns ?? [];
        if (columns.Count is < 1 or > 40) error(at, "needs 1 to 40 columns");
        foreach (var c in columns)
        {
            var here = $"{at}.{c.Code}";
            if (!IsCode(c.Code) || children.Any(x => x.Path == c.Code)) error(here, "needs its own code");
            CheckLabel(c.Label, here, error);
            var agg = c.Agg ?? "NONE";
            var step = c.Step ?? "NONE";
            if (!Aggregates.Contains(agg)) error(here, "unknown calculation");
            if (!Steps.Contains(step)) error(here, "unknown date step");
            var field = source.Fields.FirstOrDefault(f => f.Code == c.Field);
            if (field is null && !(agg == "COUNT" && c.Field is null)) { error(here, $"unknown field '{c.Field}'"); continue; }
            if (agg is "SUM" or "AVG" && !IsNumeric(field!.Type)) error(here, "only numbers can be added up");
            if (step != "NONE" && field?.Type != FieldType.Date) error(here, "a date step needs a date");
            children.Add(new(c.Code ?? "", ColumnType(field, agg, step), c.Label?.Ar ?? "", c.Label?.En ?? ""));
        }

        if ((set.Filters?.Count ?? 0) > 20) error(at, "at most 20 filters");
        foreach (var f in set.Filters ?? [])
        {
            var here = $"{at}.filter";
            var field = source.Fields.FirstOrDefault(x => x.Code == f.Field);
            if (field is null) { error(here, $"unknown field '{f.Field}'"); continue; }
            if (!Operators.Contains(f.Op)) error(here, "unknown operator");
            if (f.Op is "CONTAINS" or "STARTS_WITH" && field.Type != FieldType.Text) error(here, "this operator is only for text");
            foreach (var id in new[] { f.Param, f.Param2 })
                if (id is not null && parameters.All(p => p.Id != id)) error(here, $"unknown parameter '{id}'");
            if ((f.Value?.Length ?? 0) > 500 || (f.Value2?.Length ?? 0) > 500) error(here, "value is too long");
        }

        if ((set.Sort?.Count ?? 0) > 5) error(at, "at most 5 sort levels");
        foreach (var s in set.Sort ?? [])
        {
            if (columns.All(c => c.Code != s.Column)) error($"{at}.sort", $"unknown column '{s.Column}'");
            if (s.Dir is not ("ASC" or "DESC")) error($"{at}.sort", "must be ASC or DESC");
        }
        return children;
    }

    public static FieldType ColumnType(ReportField? field, string agg, string step) =>
        agg is "COUNT" or "COUNT_DISTINCT" ? FieldType.Number : step != "NONE" ? FieldType.Text : field!.Type;

    public static bool IsNumeric(FieldType t) => t is FieldType.Number or FieldType.Currency or FieldType.Percent;

    private static bool IsCode(string? s) => s is not null && CodePattern().IsMatch(s);

    private static void CheckLabel(Label? l, string at, Action<string, string> error)
    {
        if (l?.Ar is null || l.En is null || l.Ar.Length > 200 || l.En.Length > 200) error(at, "needs Arabic and English names");
    }
}
