using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using PrintDesigns.Domain;

namespace PrintDesigns.Tests;

/// <summary>One usual design for sheets and one for each receipt printer. Has its own host, because it looks at what the platform offers.</summary>
public class PaperTests(Host host) : IClassFixture<Host>
{
    private const string Tenant = "/api/tenant/v1/print-designs";
    private const string Choices = Tenant + "/choices";
    private const string Invoices = Tenant + "/documents/SALES_INVOICE";

    private static JsonObject Design(string size, string text) => JsonNode.Parse($$"""
        { "schemaVersion": 1, "documentType": "SALES_INVOICE",
          "page": { "size": "{{size}}", "orientation": "portrait", "direction": "rtl", "language": "ar", "marginMm": 4 },
          "theme": { "primary": "brand", "fontSize": 9 }, "header": [], "footer": [],
          "body": [ { "id": "t1", "type": "text", "text": { "ar": "{{text}}", "en": "{{text}}" } } ] }
        """)!.AsObject();

    private static async Task<JsonObject> Ok(Task<HttpResponseMessage> call)
    {
        var r = await call;
        var text = await r.Content.ReadAsStringAsync();
        Assert.True(r.IsSuccessStatusCode, $"{(int)r.StatusCode} {text}");
        return text == "" ? [] : JsonNode.Parse(text)!.AsObject();
    }

    private static async Task Fails(Task<HttpResponseMessage> call, HttpStatusCode status, string code)
    {
        var r = await call;
        var text = await r.Content.ReadAsStringAsync();
        Assert.True(status == r.StatusCode, $"{(int)r.StatusCode} {text}");
        Assert.Equal(code, JsonNode.Parse(text)!["code"]!.GetValue<string>());
    }

    private static async Task<(long Id, int Revision)> Published(HttpClient c, JsonObject design, (long Id, int Revision)? old = null)
    {
        var made = old is { } o
            ? await Ok(c.PutAsJsonAsync($"{Tenant}/designs/{o.Id}", new { nameAr = "x", nameEn = "x", content = design, revision = o.Revision }))
            : await Ok(c.PostAsJsonAsync($"{Tenant}/designs", new { documentType = "SALES_INVOICE", nameAr = "x", nameEn = "x", content = design }));
        var live = await Ok(c.PostAsJsonAsync($"{Tenant}/designs/{made["id"]}/publish", new { revision = made["revision"]!.GetValue<int>() }));
        return (live["id"]!.GetValue<long>(), live["revision"]!.GetValue<int>());
    }

    private static Task<JsonObject> Use(HttpClient c, long id, string source = "TENANT") => Ok(c.PutAsJsonAsync($"{Choices}/SALES_INVOICE", new { source, designId = id }));
    private static async Task<Dictionary<string, JsonNode>> All(HttpClient c) => JsonNode.Parse(await c.GetStringAsync(Choices))!.AsArray().ToDictionary(x => x!["paper"]!.GetValue<string>(), x => x!);
    private static Task<string> Pdf(HttpClient c, int invoice, string? paper = null) => c.GetStringAsync($"{Invoices}/{invoice}/pdf" + (paper is null ? "" : $"?paper={paper}"));

    private async Task<HttpClient> Fresh(string user)
    {
        var c = await host.As(user);
        foreach (var paper in PrintPaper.All) (await c.DeleteAsync($"{Choices}/SALES_INVOICE/{paper}")).EnsureSuccessStatusCode();
        return c;
    }

    [Theory]
    [InlineData("""{ "size": "A4" }""", "SHEET")]
    [InlineData("""{ "size": "CUSTOM", "widthMm": 80, "heightMm": 120 }""", "SHEET")]
    [InlineData("""{ "size": "ROLL80" }""", "ROLL80")]
    [InlineData("""{ "size": "ROLL58" }""", "ROLL58")]
    [InlineData("""{ "size": "CUSTOM", "widthMm": 76 }""", "ROLL80")]
    [InlineData("""{ "size": "CUSTOM", "widthMm": 57 }""", "ROLL58")]
    public void The_paper_follows_from_the_page(string page, string paper) => Assert.Equal(paper, PrintPaper.Of($$"""{ "page": {{page}} }"""));

    [Fact]
    public async Task The_platform_offers_a_design_for_each_paper_and_the_sheet_is_the_main_one()
    {
        var all = await All(await Fresh("noor"));
        Assert.Equal(PrintPaper.All, all.Keys);
        Assert.All(all.Values, c => Assert.True(c["isDefault"]!.GetValue<bool>()));
        Assert.Equal(["SHEET"], all.Where(c => c.Value["isMain"]!.GetValue<bool>()).Select(c => c.Key));
    }

    [Fact]
    public async Task A_receipt_does_not_replace_the_design_for_sheets()
    {
        var c = await Fresh("noor");
        await Use(c, (await Published(c, Design("A4", "on-sheet"))).Id);
        Assert.Equal("ROLL80", (await Use(c, (await Published(c, Design("ROLL80", "on-eighty"))).Id))["paper"]!.GetValue<string>());
        await Use(c, (await Published(c, Design("ROLL58", "on-fifty-eight"))).Id);

        Assert.Contains("on-sheet", await Pdf(c, 5));
        Assert.Contains("on-sheet", await Pdf(c, 5, "SHEET"));
        Assert.Contains("on-eighty", await Pdf(c, 5, "ROLL80"));
        Assert.Contains("on-fifty-eight", await Pdf(c, 5, "ROLL58"));
        await Fails(c.GetAsync($"{Invoices}/5/pdf?paper=A3"), HttpStatusCode.BadRequest, "VALIDATION_FAILED");
    }

    [Fact]
    public async Task A_shop_can_make_the_receipt_its_main_paper()
    {
        var c = await Fresh("noor");
        await Ok(c.PutAsync($"{Choices}/SALES_INVOICE/ROLL80/main", null));
        Assert.Contains("\"ROLL80\"", await Pdf(c, 6));
        var all = await All(c);
        Assert.True(all["ROLL80"]["isMain"]!.GetValue<bool>());
        Assert.False(all["SHEET"]["isMain"]!.GetValue<bool>());

        // Another receipt design keeps it the main paper, and going back to sheets needs no choice for them.
        await Use(c, (await Published(c, Design("ROLL80", "new-receipt"))).Id);
        Assert.Contains("new-receipt", await Pdf(c, 6));
        await Ok(c.PutAsync($"{Choices}/SALES_INVOICE/SHEET/main", null));
        Assert.DoesNotContain("new-receipt", await Pdf(c, 6));
        Assert.True((await All(c))["SHEET"]["isDefault"]!.GetValue<bool>());
        await Fails(c.PutAsync($"{Choices}/SALES_INVOICE/A3/main", null), HttpStatusCode.BadRequest, "VALIDATION_FAILED");
    }

    [Fact]
    public async Task A_design_that_moves_to_other_paper_leaves_the_usual_one_as_it_was()
    {
        var c = await Fresh("noor");
        var design = await Published(c, Design("A4", "sheet-one"));
        await Use(c, design.Id);
        design = await Published(c, Design("A4", "sheet-two"), design);
        Assert.Contains("sheet-two", await Pdf(c, 7));

        design = await Published(c, Design("ROLL80", "now-a-receipt"), design);
        Assert.Contains("sheet-two", await Pdf(c, 7));
        Assert.Null((await All(c))["SHEET"]["newerVersion"]);
        await Use(c, design.Id);
        Assert.Contains("now-a-receipt", await Pdf(c, 7, "ROLL80"));
        Assert.Contains("sheet-two", await Pdf(c, 7, "SHEET"));

        // It can be archived only when no paper uses it.
        var archive = new { revision = design.Revision };
        await Fails(c.PostAsJsonAsync($"{Tenant}/designs/{design.Id}/archive", archive), HttpStatusCode.Conflict, "DESIGN_IN_USE");
        await Fresh("noor");
        await Ok(c.PostAsJsonAsync($"{Tenant}/designs/{design.Id}/archive", archive));
    }

    [Fact]
    public async Task The_design_of_one_invoice_counts_for_its_own_paper()
    {
        var c = await Fresh("noor");
        await Use(c, (await Published(c, Design("A4", "usual-sheet"))).Id);
        var special = await Published(c, Design("ROLL80", "special-receipt"));
        await Ok(c.PutAsJsonAsync($"{Invoices}/8/design", new { source = "TENANT", designId = special.Id }));

        Assert.Contains("special-receipt", await Pdf(c, 8));
        Assert.Contains("usual-sheet", await Pdf(c, 8, "SHEET"));
        Assert.DoesNotContain("special-receipt", await Pdf(c, 9, "ROLL80"));
    }

    [Fact]
    public async Task Issuing_freezes_every_chosen_paper_and_a_later_one_uses_the_same_data()
    {
        var c = await Fresh("acme");
        await Use(c, (await Published(c, Design("A4", "sheet-then"))).Id);
        await Use(c, (await Published(c, Design("ROLL80", "eighty-then"))).Id);
        await Ok(c.PostAsync($"{Invoices}/9/issue", null));
        var before = (await Pdf(c, 9), await Pdf(c, 9, "ROLL80"));

        await Use(c, (await Published(c, Design("A4", "sheet-later"))).Id);
        await Use(c, (await Published(c, Design("ROLL80", "eighty-later"))).Id);
        await Use(c, (await Published(c, Design("ROLL58", "narrow-first"))).Id);
        await Ok(c.PostAsync($"{Invoices}/9/issue", null));
        Assert.Contains("sheet-then", before.Item1);
        Assert.Contains("eighty-then", before.Item2);
        Assert.Equal(before, (await Pdf(c, 9), await Pdf(c, 9, "ROLL80")));

        // Never printed on this paper before: made now, and kept from then on.
        Assert.Contains("narrow-first", await Pdf(c, 9, "ROLL58"));
        await Use(c, (await Published(c, Design("ROLL58", "narrow-second"))).Id);
        Assert.Contains("narrow-first", await Pdf(c, 9, "ROLL58"));
        Assert.Contains("narrow-second", await Pdf(c, 10, "ROLL58"));

        // The list still has the invoice once, with its main design.
        var row = Assert.Single(JsonNode.Parse(await c.GetStringAsync(Invoices))!.AsArray(), r => r!["document"]!["id"]!.GetValue<long>() == 9)!;
        Assert.Equal("SHEET", row["design"]!["paper"]!.GetValue<string>());
    }
}
