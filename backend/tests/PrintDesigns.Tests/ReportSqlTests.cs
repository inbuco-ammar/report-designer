using PrintDesigns.Application;
using PrintDesigns.Contracts;
using PrintDesigns.Domain;

namespace PrintDesigns.Tests;

public class ReportSqlTests
{
    private static readonly ReportSource Source = new("S", "SALES_V", "", "",
    [
        new("date", "ISSUE_DATE", FieldType.Date, "", ""),
        new("branch", "BRANCH", FieldType.Text, "", ""),
        new("total", "TOTAL", FieldType.Currency, "", ""),
    ]);

    private static readonly Dictionary<string, string?> NoParams = [];

    private static ReportDataset Set(List<ReportColumn> columns, List<ReportFilter>? filters = null, List<ReportSort>? sort = null, string match = "ALL") =>
        new("ds", null, "S", match, columns, filters, sort, 0);

    private static readonly List<ReportColumn> Summary = [new("month", "date", "MONTH", "NONE", null), new("total", "total", "NONE", "SUM", null)];

    [Fact]
    public void Groups_by_the_columns_that_are_not_calculated()
    {
        var sql = ReportSql.Build(Set(Summary, sort: [new("total", "DESC")]), Source, NoParams, new OracleDialect(), 10);
        Assert.Equal("SELECT TO_CHAR(ISSUE_DATE, 'YYYY-MM') AS C0, SUM(TOTAL) AS C1 FROM SALES_V " +
                     "GROUP BY TO_CHAR(ISSUE_DATE, 'YYYY-MM') ORDER BY C1 DESC FETCH FIRST 10 ROWS ONLY", sql.Text);
    }

    [Fact]
    public void User_values_never_become_sql()
    {
        const string attack = "x' OR 1=1; DROP TABLE SALES_V --";
        foreach (var op in new[] { "EQ", "NE", "CONTAINS", "STARTS_WITH", "IN" })
        {
            var sql = ReportSql.Build(Set(Summary, [new("branch", op, attack, null, null, null)]), Source, NoParams, new OracleDialect(), 10);
            Assert.DoesNotContain("DROP", sql.Text);
            Assert.Contains(":p0", sql.Text);
            Assert.NotEmpty(sql.Values);
        }
    }

    [Fact]
    public void An_empty_optional_parameter_removes_its_filter()
    {
        List<ReportFilter> filters = [new("branch", "EQ", null, null, "b", null), new("total", "GT", "5", null, null, null)];
        var sql = ReportSql.Build(Set(Summary, filters), Source, new Dictionary<string, string?> { ["b"] = null }, new OracleDialect(), 10);
        Assert.Contains("WHERE TOTAL > :p0", sql.Text);
        Assert.Equal([5m], sql.Values);
    }

    [Fact]
    public void A_period_includes_all_of_its_last_day()
    {
        var sql = ReportSql.Build(Set(Summary, [new("date", "BETWEEN", "2026-01-01", "2026-01-31", null, null)]), Source, NoParams, new OracleDialect(), 10);
        Assert.Contains("(ISSUE_DATE >= :p0 AND ISSUE_DATE < :p1)", sql.Text);
        Assert.Equal([new DateTime(2026, 1, 1), new DateTime(2026, 2, 1)], sql.Values);
    }

    [Fact]
    public void A_bad_number_or_date_is_refused()
    {
        foreach (var filter in new ReportFilter[] { new("total", "GT", "abc", null, null, null), new("date", "EQ", "31/01/2026", null, null, null) })
            Assert.Equal(400, Assert.Throws<PrintDesignException>(() => ReportSql.Build(Set(Summary, [filter]), Source, NoParams, new OracleDialect(), 10)).Status);
    }
}
