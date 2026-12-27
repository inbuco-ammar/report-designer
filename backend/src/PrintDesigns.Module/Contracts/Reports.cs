namespace PrintDesigns.Contracts;

/// <summary>
/// A table or view that report authors may use. Only these relations and columns can ever appear in
/// generated SQL. Joins between tables belong in the view, not in the designer.
/// </summary>
public sealed record ReportSource(string Code, string Relation, string NameAr, string NameEn, IReadOnlyList<ReportField> Fields);

public sealed record ReportField(string Code, string Column, FieldType Type, string LabelAr, string LabelEn);

/// <summary>The few places where databases write SQL differently.</summary>
public interface ISqlDialect
{
    string Number(string column);
    string Month(string column);
    string Year(string column);
    object Date(DateOnly value);
    string Limit(string sql, int rows);
}

public sealed class OracleDialect : ISqlDialect
{
    public string Number(string column) => column;
    public string Month(string column) => $"TO_CHAR({column}, 'YYYY-MM')";
    public string Year(string column) => $"TO_CHAR({column}, 'YYYY')";
    public object Date(DateOnly value) => value.ToDateTime(TimeOnly.MinValue);
    public string Limit(string sql, int rows) => $"{sql} FETCH FIRST {rows} ROWS ONLY";
}
