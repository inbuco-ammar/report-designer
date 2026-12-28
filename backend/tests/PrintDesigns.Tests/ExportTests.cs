using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.Data.Sqlite;

namespace PrintDesigns.Tests;

/// <summary>Has its own database, because the long list would change the figures of the other tests.</summary>
public class ExportTests(Host host) : IClassFixture<Host>
{
    private const string Reports = "/api/tenant/v1/print-designs/reports/GLOBAL/3";

    [Fact]
    public async Task An_Excel_file_gets_the_rows_that_a_page_cannot_show()
    {
        var c = await host.As("noor");
        await using (var db = new SqliteConnection($"Data Source={Path.Combine(host.Data, "T_NOOR_2.db")};Pooling=False"))
        {
            await db.OpenAsync();
            var command = db.CreateCommand();
            // The report adds up by item, so every line needs an item of its own.
            command.CommandText = """
                WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 6000)
                INSERT INTO SAMPLE_INVOICE_LINE (INVOICE_ID, LINE_NUMBER, CATEGORY, DESCRIPTION_AR, DESCRIPTION_EN, QUANTITY, UNIT_PRICE, LINE_TOTAL)
                SELECT (SELECT MIN(ID) FROM SAMPLE_INVOICE), 1000 + i, 'x', 'صنف ' || i, 'Item ' || i, 1, 1, 1 FROM n
                """;
            await command.ExecuteNonQueryAsync();
        }

        async Task<(int Rows, int Truncated)> Run(object input)
        {
            var r = await c.PostAsJsonAsync($"{Reports}/run", input);
            Assert.True(r.IsSuccessStatusCode, await r.Content.ReadAsStringAsync());
            var data = JsonNode.Parse(await r.Content.ReadAsStringAsync())!;
            return (data["datasets"]!["details"]!.AsArray().Count, data["truncated"]!.AsArray().Count);
        }

        var period = new { from_date = "2020-01-01", to_date = "2030-12-31" };
        Assert.Equal((5000, 1), await Run(new { @params = period }));
        var (rows, cut) = await Run(new { @params = period, export = true });
        Assert.True(rows > 6000);
        Assert.Equal(0, cut);
    }
}
