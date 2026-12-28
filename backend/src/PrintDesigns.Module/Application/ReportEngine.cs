using System.Data.Common;
using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using PrintDesigns.Contracts;
using PrintDesigns.Domain;
using PrintDesigns.Infrastructure;

namespace PrintDesigns.Application;

public sealed record GeneratedSql(string Text, IReadOnlyList<object> Values);

/// <summary>
/// Turns a dataset into one parameterized SELECT. Relation and column names come only from the approved
/// source, and every user value travels as a parameter.
/// </summary>
public static class ReportSql
{
    public static GeneratedSql Build(ReportDataset set, ReportSource source, IReadOnlyDictionary<string, string?> parameters, ISqlDialect sql, int maxRows)
    {
        var values = new List<object>();
        string Bind(object value) { values.Add(value); return $":p{values.Count - 1}"; }

        var columns = set.Columns!;
        var expressions = columns.Select(c => Expression(c, source, sql)).ToList();
        var text = $"SELECT {string.Join(", ", expressions.Select((e, i) => $"{e} AS C{i}"))} FROM {source.Relation}";

        var conditions = (set.Filters ?? []).Select(f => Condition(f, source, parameters, sql, Bind)).OfType<string>().ToList();
        if (conditions.Count > 0) text += $" WHERE {string.Join(set.Match == "ANY" ? " OR " : " AND ", conditions)}";

        if (columns.Any(c => (c.Agg ?? "NONE") != "NONE"))
        {
            var keys = expressions.Where((_, i) => (columns[i].Agg ?? "NONE") == "NONE").Distinct().ToList();
            if (keys.Count > 0) text += $" GROUP BY {string.Join(", ", keys)}";
        }

        if (set.Sort is { Count: > 0 } sort)
            text += $" ORDER BY {string.Join(", ", sort.Select(s => $"C{columns.FindIndex(c => c.Code == s.Column)} {(s.Dir == "DESC" ? "DESC" : "ASC")}"))}";

        return new(sql.Limit(text, maxRows), values);
    }

    private static string Expression(ReportColumn c, ReportSource source, ISqlDialect sql)
    {
        var agg = c.Agg ?? "NONE";
        if (agg == "COUNT") return "COUNT(*)";
        var field = source.Fields.First(f => f.Code == c.Field);
        var column = c.Step switch
        {
            "MONTH" => sql.Month(field.Column),
            "YEAR" => sql.Year(field.Column),
            _ => ReportDefinition.IsNumeric(field.Type) ? sql.Number(field.Column) : field.Column,
        };
        return agg switch
        {
            "NONE" => column,
            "COUNT_DISTINCT" => $"COUNT(DISTINCT {column})",
            _ => $"{agg}({column})",
        };
    }

    /// <summary>Returns null when the filter depends on an optional parameter that was left empty.</summary>
    private static string? Condition(ReportFilter f, ReportSource source, IReadOnlyDictionary<string, string?> parameters, ISqlDialect sql, Func<object, string> bind)
    {
        var field = source.Fields.First(x => x.Code == f.Field);
        var column = ReportDefinition.IsNumeric(field.Type) ? sql.Number(field.Column) : field.Column;
        if (f.Op == "IS_EMPTY") return $"{column} IS NULL";
        if (f.Op == "NOT_EMPTY") return $"{column} IS NOT NULL";

        var first = f.Param is null ? f.Value : parameters.GetValueOrDefault(f.Param);
        var second = f.Param2 is null ? f.Value2 : parameters.GetValueOrDefault(f.Param2);

        string Compare(string op, string value)
        {
            if (field.Type != FieldType.Date) return $"{column} {op} {bind(Convert(field, value))}";
            // A stored date may carry a time, so whole days are compared as ranges.
            var day = ParseDate(value, field.Code);
            var start = sql.Date(day);
            var next = sql.Date(day.AddDays(1));
            return op switch
            {
                "=" => $"({column} >= {bind(start)} AND {column} < {bind(next)})",
                "<>" => $"({column} < {bind(start)} OR {column} >= {bind(next)})",
                ">" => $"{column} >= {bind(next)}",
                "<=" => $"{column} < {bind(next)}",
                _ => $"{column} {op} {bind(start)}",
            };
        }

        if (f.Op == "BETWEEN")
        {
            var parts = new List<string>();
            if (!string.IsNullOrWhiteSpace(first)) parts.Add(Compare(">=", first));
            if (!string.IsNullOrWhiteSpace(second)) parts.Add(Compare("<=", second));
            return parts.Count == 0 ? null : $"({string.Join(" AND ", parts)})";
        }

        if (string.IsNullOrWhiteSpace(first)) return null;
        switch (f.Op)
        {
            case "IN":
                var items = first.Split([',', '،'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).Take(100).ToList();
                return items.Count == 0 ? null : $"({string.Join(" OR ", items.Select(i => Compare("=", i)))})";
            case "CONTAINS": return $"LOWER({column}) LIKE LOWER({bind($"%{EscapeLike(first)}%")}) ESCAPE '\\'";
            case "STARTS_WITH": return $"LOWER({column}) LIKE LOWER({bind($"{EscapeLike(first)}%")}) ESCAPE '\\'";
            default:
                return Compare(f.Op switch { "EQ" => "=", "NE" => "<>", "GT" => ">", "GTE" => ">=", "LT" => "<", "LTE" => "<=", _ => throw new InvalidOperationException(f.Op) }, first);
        }
    }

    private static object Convert(ReportField field, string value)
    {
        if (!ReportDefinition.IsNumeric(field.Type)) return value;
        return decimal.TryParse(value, NumberStyles.Number, CultureInfo.InvariantCulture, out var n) ? n
            : throw PrintDesignException.Invalid($"{field.Code}: '{value}' is not a number");
    }

    private static DateOnly ParseDate(string value, string name) =>
        DateOnly.TryParseExact(value, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d) ? d
            : throw PrintDesignException.Invalid($"{name}: '{value}' is not a date");

    private static string EscapeLike(string s) => s.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_");
}

/// <summary>Runs a report's datasets and returns the data its design draws.</summary>
public sealed class ReportEngine(DocumentCatalog catalog, IPrintDesignsDatabase database, TimeProvider clock)
{
    /// <summary>The design must already have passed <see cref="DesignValidator"/>.</summary>
    public async Task<JsonObject> RunAsync(string designJson, Dictionary<string, string?>? given, Brand brand, TenantDesignsDbContext db, CancellationToken ct, bool export = false)
    {
        var report = ReportDefinition.Parse(designJson);
        var parameters = Resolve(report, given);
        var datasets = new JsonObject();
        var truncated = new JsonArray();

        var connection = db.Database.GetDbConnection();
        await db.Database.OpenConnectionAsync(ct);
        try
        {
            foreach (var set in report.Datasets ?? [])
            {
                var source = catalog.Sources.First(s => s.Code == set.Source);
                var max = set.Limit > 0 ? set.Limit : export ? ReportDefinition.MaxExportRows : ReportDefinition.MaxRows;
                var query = ReportSql.Build(set, source, parameters, database.Dialect, max + 1);
                var rows = await ReadAsync(connection, query, set, source, ct);
                if (rows.Count > max)
                {
                    rows.RemoveAt(rows.Count - 1);
                    if (set.Limit == 0) truncated.Add(set.Id);
                }
                datasets[set.Id!] = rows;
            }
        }
        finally { await db.Database.CloseConnectionAsync(); }
        return Compose(brand, report, parameters, datasets, truncated);
    }

    /// <summary>Made-up rows for the platform admin, who has no tenant and must not see tenant data.</summary>
    public JsonObject Sample(string designJson)
    {
        var report = ReportDefinition.Parse(designJson);
        var datasets = new JsonObject();
        foreach (var set in report.Datasets ?? [])
        {
            var source = catalog.Sources.First(s => s.Code == set.Source);
            var rows = new JsonArray();
            for (var i = 0; i < Math.Min(set.Limit > 0 ? set.Limit : 12, 12); i++)
            {
                var row = new JsonObject();
                foreach (var c in set.Columns!) row[c.Code!] = SampleValue(c, source.Fields.FirstOrDefault(f => f.Code == c.Field), i);
                rows.Add(row);
            }
            datasets[set.Id!] = rows;
        }
        return Compose(DocumentCatalog.SampleBrand, report, Resolve(report, null, strict: false), datasets, []);
    }

    private static JsonNode? SampleValue(ReportColumn c, ReportField? field, int i)
    {
        if (c.Agg is "COUNT" or "COUNT_DISTINCT") return 3 + i * 5 % 11;
        return c.Step switch
        {
            "MONTH" => $"2026-{i + 1:00}",
            "YEAR" => $"{2026 - i}",
            _ => field!.Type switch
            {
                FieldType.Date => $"2026-{i + 1:00}-15",
                FieldType.Percent => 0.15m,
                FieldType.Number => 1 + i * 3 % 7,
                FieldType.Currency => 1000m + i * 737 % 2900,
                _ => $"{c.Label?.Ar} {(char)('A' + i % 4)}",
            },
        };
    }

    private static JsonObject Compose(Brand brand, ReportDefinition report, Dictionary<string, string?> parameters, JsonObject datasets, JsonArray truncated)
    {
        var values = new JsonObject();
        foreach (var p in report.Params ?? []) values[p.Id!] = parameters[p.Id!];
        return DocumentCatalog.Compose(brand, new JsonObject { ["params"] = values, ["datasets"] = datasets, ["truncated"] = truncated });
    }

    private Dictionary<string, string?> Resolve(ReportDefinition report, Dictionary<string, string?>? given, bool strict = true)
    {
        var today = DateOnly.FromDateTime(clock.GetLocalNow().DateTime);
        var result = new Dictionary<string, string?>();
        foreach (var p in report.Params ?? [])
        {
            var value = given is not null && given.TryGetValue(p.Id!, out var v) ? v : p.Default;
            value = value switch
            {
                "@today" => Iso(today),
                "@monthStart" => Iso(new DateOnly(today.Year, today.Month, 1)),
                "@yearStart" => Iso(new DateOnly(today.Year, 1, 1)),
                _ => string.IsNullOrWhiteSpace(value) ? null : value.Trim(),
            };
            if (strict && p.Required && value is null) throw PrintDesignException.Invalid($"params.{p.Id}: is required");
            result[p.Id!] = value;
        }
        return result;
    }

    private static string Iso(DateOnly d) => d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    private static async Task<JsonArray> ReadAsync(DbConnection connection, GeneratedSql query, ReportDataset set, ReportSource source, CancellationToken ct)
    {
        await using var command = connection.CreateCommand();
        command.CommandText = query.Text;
        command.CommandTimeout = 30;
        for (var i = 0; i < query.Values.Count; i++)
        {
            var p = command.CreateParameter();
            p.ParameterName = $"p{i}";
            p.Value = query.Values[i];
            command.Parameters.Add(p);
        }

        var types = set.Columns!.Select(c => ReportDefinition.ColumnType(source.Fields.FirstOrDefault(f => f.Code == c.Field), c.Agg ?? "NONE", c.Step ?? "NONE")).ToList();
        var rows = new JsonArray();
        await using var reader = await command.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct))
        {
            var row = new JsonObject();
            for (var i = 0; i < types.Count; i++)
                row[set.Columns![i].Code!] = await reader.IsDBNullAsync(i, ct) ? null : ToNode(reader.GetValue(i), types[i]);
            rows.Add(row);
        }
        return rows;
    }

    private static JsonNode? ToNode(object value, FieldType type)
    {
        if (ReportDefinition.IsNumeric(type)) return Math.Round(System.Convert.ToDecimal(value, CultureInfo.InvariantCulture), 4);
        return value is DateTime d ? d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) : System.Convert.ToString(value, CultureInfo.InvariantCulture);
    }
}
