using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using PrintDesigns.Contracts;

namespace PrintDesigns.Tests;

/// <summary>Returns the data instead of drawing it, so tests can see what would be printed. Needs no browser.</summary>
public sealed class FakePdf : IPdfRenderer
{
    public Task<byte[]> RenderAsync(JsonObject payload, CancellationToken ct) => Task.FromResult(Encoding.UTF8.GetBytes(payload.ToJsonString()));
}

public sealed class Host : WebApplicationFactory<Program>
{
    /// <summary>Where this host keeps its databases.</summary>
    public string Data => _data;
    private readonly string _data = Directory.CreateTempSubdirectory("print-designs-").FullName;

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Development");
        builder.UseSetting("DataFolder", _data);
        builder.ConfigureTestServices(s => s.AddSingleton<IPdfRenderer, FakePdf>());
    }

    public async Task<HttpClient> As(string user)
    {
        var client = CreateClient();
        (await client.PostAsync($"/api/example/session/{user}", null)).EnsureSuccessStatusCode();
        return client;
    }
}

public class ApiTests(Host host) : IClassFixture<Host>
{
    private const string Tenant = "/api/tenant/v1/print-designs";
    private const string Platform = "/api/platform/v1/print-designs";
    private const string Invoices = Tenant + "/documents/SALES_INVOICE";

    private static JsonObject Design(string type, params JsonObject[] body) => new()
    {
        ["schemaVersion"] = 1,
        ["documentType"] = type,
        ["page"] = new JsonObject { ["size"] = "A4", ["orientation"] = "portrait", ["direction"] = "rtl", ["language"] = "ar", ["marginMm"] = 10 },
        ["theme"] = new JsonObject { ["primary"] = "brand", ["fontSize"] = 10 },
        ["header"] = new JsonArray(),
        ["body"] = new JsonArray([.. body]),
        ["footer"] = new JsonArray(),
    };

    private static JsonObject Text(string text) => new() { ["id"] = "t1", ["type"] = "text", ["text"] = new JsonObject { ["ar"] = text, ["en"] = text } };
    private static JsonObject New(JsonObject design, string name = "x") => new() { ["documentType"] = design["documentType"]!.GetValue<string>(), ["nameAr"] = name, ["nameEn"] = name, ["content"] = design };

    private static async Task<JsonObject> Ok(Task<HttpResponseMessage> call)
    {
        var r = await call;
        var text = await r.Content.ReadAsStringAsync();
        Assert.True(r.IsSuccessStatusCode, $"{(int)r.StatusCode} {text}");
        return JsonNode.Parse(text)!.AsObject();
    }

    private static async Task Fails(Task<HttpResponseMessage> call, HttpStatusCode status, string code)
    {
        var r = await call;
        Assert.Equal(status, r.StatusCode);
        Assert.Equal(code, JsonNode.Parse(await r.Content.ReadAsStringAsync())!["code"]!.GetValue<string>());
    }

    private static async Task<(long Id, int Revision)> CreatePublished(HttpClient c, string root, JsonObject design, string name = "x")
    {
        var made = await Ok(c.PostAsJsonAsync($"{root}/designs", New(design, name)));
        var id = made["id"]!.GetValue<long>();
        var live = await Ok(c.PostAsJsonAsync($"{root}/designs/{id}/publish", new { revision = made["revision"]!.GetValue<int>() }));
        return (id, live["revision"]!.GetValue<int>());
    }

    [Fact]
    public async Task Each_side_is_closed_to_the_other_and_to_strangers()
    {
        var tenant = await host.As("acme");
        var admin = await host.As("admin");
        Assert.Equal(HttpStatusCode.Forbidden, (await tenant.GetAsync($"{Platform}/designs")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await admin.GetAsync($"{Tenant}/designs")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await host.CreateClient().GetAsync($"{Tenant}/designs")).StatusCode);
    }

    [Fact]
    public async Task One_tenant_never_sees_the_designs_or_data_of_another()
    {
        var acme = await host.As("acme");
        var noor = await host.As("noor");
        var (id, _) = await CreatePublished(acme, Tenant, Design("SALES_INVOICE", Text("acme-only-secret")), "acme-only");

        Assert.DoesNotContain("acme-only", await noor.GetStringAsync($"{Tenant}/designs"));
        var other = await noor.GetAsync($"{Tenant}/designs/{id}");
        Assert.DoesNotContain("acme-only-secret", await other.Content.ReadAsStringAsync());

        var data = await noor.GetStringAsync($"{Invoices}");
        Assert.Contains("NOR-1001", data);
        Assert.DoesNotContain("ACM-", data);
    }

    [Fact]
    public async Task A_general_report_runs_on_the_data_of_whoever_runs_it()
    {
        var acme = await host.As("acme");
        var noor = await host.As("noor");
        var run = async (HttpClient c) => (await Ok(c.PostAsJsonAsync($"{Tenant}/reports/GLOBAL/3/run", new { @params = new { from_date = "2026-01-01", to_date = "2026-12-31" } })))["datasets"]!["monthly"]!.ToJsonString();
        Assert.NotEqual(await run(acme), await run(noor));
    }

    [Fact]
    public async Task Report_totals_agree_with_the_invoices_themselves()
    {
        var c = await host.As("acme");
        var expected = JsonNode.Parse(await c.GetStringAsync(Invoices))!.AsArray()
            .Where(r => r!["document"]!["date"]!.GetValue<string>().StartsWith("2026-05")).Sum(r => r!["document"]!["total"]!.GetValue<decimal>());

        var design = Design("REPORT");
        design["datasets"] = new JsonArray(JsonNode.Parse("""
            { "id": "d", "name": { "ar": "a", "en": "a" }, "source": "INVOICES", "match": "ALL", "limit": 0,
              "columns": [ { "code": "sum", "field": "total", "agg": "SUM", "step": "NONE", "label": { "ar": "a", "en": "a" } } ],
              "filters": [ { "field": "date", "op": "BETWEEN", "value": "2026-05-01", "value2": "2026-05-31" } ], "sort": [] }
            """));
        var data = await Ok(c.PostAsJsonAsync($"{Tenant}/report-data", new { documentType = "REPORT", content = design }));
        Assert.True(expected > 0);
        Assert.Equal(expected, data["datasets"]!["d"]![0]!["sum"]!.GetValue<decimal>());
    }

    [Fact]
    public async Task The_admin_previews_reports_with_sample_rows_only()
    {
        var admin = await host.As("admin");
        var content = (await Ok(admin.GetAsync($"{Platform}/designs/3")))["content"]!.DeepClone();
        var text = (await Ok(admin.PostAsJsonAsync($"{Platform}/report-data", new { documentType = "REPORT", content }))).ToJsonString();
        Assert.DoesNotContain("ACM-", text);
        Assert.Contains("2026-01", text);
    }

    [Fact]
    public async Task A_new_general_version_waits_until_the_tenant_accepts_it()
    {
        var admin = await host.As("admin");
        var c = await host.As("noor");
        var (id, revision) = await CreatePublished(admin, Platform, Design("SALES_INVOICE", Text("first-look")));
        await Ok(c.PutAsJsonAsync($"{Tenant}/choices/SALES_INVOICE", new { source = "GLOBAL", designId = id }));

        var saved = await Ok(admin.PutAsJsonAsync($"{Platform}/designs/{id}", new { nameAr = "x", nameEn = "x", content = Design("SALES_INVOICE", Text("second-look")), revision }));
        await Ok(admin.PostAsJsonAsync($"{Platform}/designs/{id}/publish", new { revision = saved["revision"]!.GetValue<int>() }));

        Assert.Contains("first-look", await c.GetStringAsync($"{Invoices}/2/pdf"));
        Assert.Contains("\"newerVersion\":2", await c.GetStringAsync($"{Tenant}/choices"));
        await Ok(c.PutAsJsonAsync($"{Tenant}/choices/SALES_INVOICE", new { source = "GLOBAL", designId = id }));
        Assert.Contains("second-look", await c.GetStringAsync($"{Invoices}/2/pdf"));
    }

    [Fact]
    public async Task An_issued_invoice_stays_the_same_when_the_design_changes()
    {
        var c = await host.As("acme");
        (await c.PostAsync($"{Invoices}/1/issue", null)).EnsureSuccessStatusCode();
        var before = await c.GetStringAsync($"{Invoices}/1/pdf");
        var (id, _) = await CreatePublished(c, Tenant, Design("SALES_INVOICE", Text("changed-later")));
        await Ok(c.PutAsJsonAsync($"{Tenant}/choices/SALES_INVOICE", new { source = "TENANT", designId = id }));
        (await c.PostAsync($"{Invoices}/1/issue", null)).EnsureSuccessStatusCode();

        Assert.Equal(before, await c.GetStringAsync($"{Invoices}/1/pdf"));
        Assert.Contains("changed-later", await c.GetStringAsync($"{Invoices}/2/pdf"));
        await Fails(c.PostAsJsonAsync($"{Tenant}/designs/{id}/archive", new { revision = 2 }), HttpStatusCode.Conflict, "DESIGN_IN_USE");
    }

    [Fact]
    public async Task One_invoice_can_have_its_own_design()
    {
        var c = await host.As("noor");
        async Task<JsonNode> Row(long id) => JsonNode.Parse(await c.GetStringAsync(Invoices))!.AsArray().First(r => r!["document"]!["id"]!.GetValue<long>() == id)!;
        Task<HttpResponseMessage> Choose(long invoice, string source, long design) => c.PutAsJsonAsync($"{Invoices}/{invoice}/design", new { source, designId = design });
        var (id, revision) = await CreatePublished(c, Tenant, Design("SALES_INVOICE", Text("only-for-five")));

        (await Choose(5, "TENANT", id)).EnsureSuccessStatusCode();
        Assert.Contains("only-for-five", await c.GetStringAsync($"{Invoices}/5/pdf"));
        Assert.DoesNotContain("only-for-five", await c.GetStringAsync($"{Invoices}/6/pdf"));
        Assert.Equal(id, (await Row(5))["design"]!["designId"]!.GetValue<long>());
        Assert.Null((await Row(6))["design"]);

        // The usual design may change, this invoice keeps its own, and it follows what the tenant publishes.
        await Ok(c.PutAsJsonAsync($"{Tenant}/choices/SALES_INVOICE", new { source = "GLOBAL", designId = 2 }));
        var saved = await Ok(c.PutAsJsonAsync($"{Tenant}/designs/{id}", new { nameAr = "x", nameEn = "x", content = Design("SALES_INVOICE", Text("better-five")), revision }));
        var published = await Ok(c.PostAsJsonAsync($"{Tenant}/designs/{id}/publish", new { revision = saved["revision"]!.GetValue<int>() }));
        Assert.Contains("better-five", await c.GetStringAsync($"{Invoices}/5/pdf"));
        var archive = new { revision = published["revision"]!.GetValue<int>() };
        await Fails(c.PostAsJsonAsync($"{Tenant}/designs/{id}/archive", archive), HttpStatusCode.Conflict, "DESIGN_IN_USE");

        // Back to the usual one, twice, and then issued with its own.
        (await c.DeleteAsync($"{Invoices}/5/design")).EnsureSuccessStatusCode();
        (await c.DeleteAsync($"{Invoices}/5/design")).EnsureSuccessStatusCode();
        Assert.DoesNotContain("better-five", await c.GetStringAsync($"{Invoices}/5/pdf"));
        (await Choose(5, "TENANT", id)).EnsureSuccessStatusCode();
        (await c.PostAsync($"{Invoices}/5/issue", null)).EnsureSuccessStatusCode();
        await Fails(Choose(5, "GLOBAL", 1), HttpStatusCode.Conflict, "ALREADY_ISSUED");
        await Fails(c.DeleteAsync($"{Invoices}/5/design"), HttpStatusCode.Conflict, "ALREADY_ISSUED");
        await Ok(c.PostAsJsonAsync($"{Tenant}/designs/{id}/archive", archive));
        Assert.Contains("better-five", await c.GetStringAsync($"{Invoices}/5/pdf"));
        Assert.Equal(2, (await Row(5))["design"]!["version"]!.GetValue<int>());
    }

    [Fact]
    public async Task An_invoice_takes_only_published_invoice_designs()
    {
        var c = await host.As("acme");
        Task<HttpResponseMessage> Choose(long invoice, string source, long design) => c.PutAsJsonAsync($"{Invoices}/{invoice}/design", new { source, designId = design });
        var draft = (await Ok(c.PostAsJsonAsync($"{Tenant}/designs", New(Design("SALES_INVOICE")))))["id"]!.GetValue<long>();
        await Fails(Choose(7, "TENANT", draft), HttpStatusCode.Conflict, "DESIGN_NOT_PUBLISHED");
        await Fails(Choose(7, "GLOBAL", 3), HttpStatusCode.NotFound, "NOT_FOUND");
        await Fails(Choose(7, "OTHER", 1), HttpStatusCode.BadRequest, "VALIDATION_FAILED");
        await Fails(Choose(99999, "GLOBAL", 1), HttpStatusCode.NotFound, "NOT_FOUND");
    }

    [Fact]
    public async Task An_invoice_keeps_its_general_version_until_a_newer_one_is_taken()
    {
        var (admin, c) = (await host.As("admin"), await host.As("acme"));
        async Task<JsonNode> Row() => JsonNode.Parse(await c.GetStringAsync(Invoices))!.AsArray().First(r => r!["document"]!["id"]!.GetValue<long>() == 8)!["design"]!;
        var (id, revision) = await CreatePublished(admin, Platform, Design("SALES_INVOICE", Text("eight-one")));
        (await c.PutAsJsonAsync($"{Invoices}/8/design", new { source = "GLOBAL", designId = id })).EnsureSuccessStatusCode();
        var saved = await Ok(admin.PutAsJsonAsync($"{Platform}/designs/{id}", new { nameAr = "x", nameEn = "x", content = Design("SALES_INVOICE", Text("eight-two")), revision }));
        await Ok(admin.PostAsJsonAsync($"{Platform}/designs/{id}/publish", new { revision = saved["revision"]!.GetValue<int>() }));

        Assert.Contains("eight-one", await c.GetStringAsync($"{Invoices}/8/pdf"));
        Assert.Equal(2, (await Row())["newerVersion"]!.GetValue<int>());
        (await c.PutAsJsonAsync($"{Invoices}/8/design", new { source = "GLOBAL", designId = id })).EnsureSuccessStatusCode();
        Assert.Contains("eight-two", await c.GetStringAsync($"{Invoices}/8/pdf"));
        Assert.Null((await Row())["newerVersion"]);
    }

    [Fact]
    public async Task Two_editors_cannot_overwrite_each_other()
    {
        var c = await host.As("acme");
        var made = await Ok(c.PostAsJsonAsync($"{Tenant}/designs", New(Design("REPORT"))));
        var url = $"{Tenant}/designs/{made["id"]}";
        var edit = new { nameAr = "y", nameEn = "y", content = Design("REPORT"), revision = made["revision"]!.GetValue<int>() };
        await Ok(c.PutAsJsonAsync(url, edit));
        await Fails(c.PutAsJsonAsync(url, edit), HttpStatusCode.Conflict, "CONCURRENCY_CONFLICT");
    }

    [Fact]
    public async Task A_custom_field_reaches_the_printed_invoice_and_cannot_be_deleted_while_used()
    {
        var c = await host.As("noor");
        var field = await Ok(c.PostAsJsonAsync($"{Tenant}/custom-fields", new { documentType = "SALES_INVOICE", code = "po_number", labelAr = "أمر الشراء", labelEn = "PO number", dataType = "TEXT" }));
        (await c.PutAsJsonAsync($"{Invoices}/3/custom-values", new { po_number = "PO-777" })).EnsureSuccessStatusCode();
        Assert.Contains("PO-777", await c.GetStringAsync($"{Invoices}/3/pdf"));

        await CreatePublished(c, Tenant, Design("SALES_INVOICE", new JsonObject { ["id"] = "f", ["type"] = "field", ["path"] = "custom.po_number", ["format"] = "text" }));
        await Fails(c.DeleteAsync($"{Tenant}/custom-fields/{field["id"]}"), HttpStatusCode.Conflict, "FIELD_IN_USE");
    }

    [Theory]
    [InlineData("""{ "size": "ROLL80", "marginMm": 4 }""", true)]
    [InlineData("""{ "size": "ROLL58", "marginMm": 0 }""", true)]
    [InlineData("""{ "size": "CUSTOM", "widthMm": 100, "heightMm": 150 }""", true)]
    [InlineData("""{ "size": "CUSTOM", "widthMm": 76, "marginMm": 3 }""", true)]
    [InlineData("""{ "size": "CUSTOM" }""", false)]
    [InlineData("""{ "size": "CUSTOM", "widthMm": "100" }""", false)]
    [InlineData("""{ "size": "CUSTOM", "widthMm": 5000, "heightMm": 150 }""", false)]
    [InlineData("""{ "size": "CUSTOM", "widthMm": 100, "heightMm": null }""", false)]
    [InlineData("""{ "size": "ROLL58", "marginMm": 20 }""", false)]
    [InlineData("""{ "size": "CUSTOM", "widthMm": 50, "heightMm": 30, "marginMm": 9, "pageNumbers": true }""", true)]
    [InlineData("""{ "size": "CUSTOM", "widthMm": 50, "heightMm": 30, "marginMm": 11, "pageNumbers": true }""", false)]
    [InlineData("""{ "size": "ROLL999" }""", false)]
    public async Task Paper_must_leave_room_to_print(string page, bool allowed)
    {
        var c = await host.As("acme");
        var design = Design("SALES_INVOICE");
        foreach (var (key, value) in JsonNode.Parse(page)!.AsObject()) design["page"]![key] = value?.DeepClone();
        var call = c.PostAsJsonAsync($"{Tenant}/designs", New(design));
        if (allowed) await Ok(call); else await Fails(call, HttpStatusCode.BadRequest, "VALIDATION_FAILED");
    }

    [Theory]
    [InlineData("""{ "headBackground": "#112233", "headColor": "brand", "stripeColor": "#eeeeee", "lines": "grid", "lineStyle": "dashed", "lineMm": 0.5, "lineColor": "#000000", "rowMm": 12 }""", true)]
    [InlineData("""{ "headBackground": "none" }""", true)]
    [InlineData("""{ }""", true)]
    [InlineData("""{ "headBackground": "red;} body{display:none" }""", false)]
    [InlineData("""{ "headColor": "none" }""", false)]
    [InlineData("""{ "lineColor": null }""", false)]
    [InlineData("""{ "lines": "double" }""", false)]
    [InlineData("""{ "lineStyle": "solid red" }""", false)]
    [InlineData("""{ "lineMm": 9 }""", false)]
    [InlineData("""{ "rowMm": "8mm" }""", false)]
    [InlineData("[]", false)]
    public async Task Table_look_is_checked(string look, bool allowed)
    {
        var c = await host.As("acme");
        foreach (var block in new[]
        {
            """{ "id": "a", "type": "table", "path": "invoice.lines", "columns": [ { "path": "#", "label": { "ar": "م", "en": "No." }, "weight": 1, "format": "number" } ] }""",
            """{ "id": "a", "type": "totals", "rows": [ { "path": "invoice.total", "label": { "ar": "م", "en": "T" }, "format": "currency" } ] }""",
        })
        {
            var design = Design("SALES_INVOICE");
            var made = JsonNode.Parse(block)!;
            made["look"] = JsonNode.Parse(look);
            design["body"] = new JsonArray(made);
            var call = c.PostAsJsonAsync($"{Tenant}/designs", New(design));
            if (allowed) await Ok(call); else await Fails(call, HttpStatusCode.BadRequest, "VALIDATION_FAILED");
        }
    }

    [Theory]
    [InlineData("""{ "font": "amiri", "lineHeight": 1.8, "sizes": { "tableHead": 12, "chart": 24, "pageNumber": 14 } }""", """{ "font": "cairo", "size": 20, "headSize": 9, "italic": true, "underline": true, "lineHeight": 2 }""", true)]
    [InlineData("""{ "sizes": { } }""", "{ }", true)]
    [InlineData("""{ "font": "Arial" }""", "{ }", false)]
    [InlineData("""{ "font": null }""", "{ }", false)]
    [InlineData("""{ "lineHeight": 9 }""", "{ }", false)]
    [InlineData("""{ "sizes": [] }""", "{ }", false)]
    [InlineData("""{ "sizes": { "tableHead": "12pt" } }""", "{ }", false)]
    [InlineData("""{ "sizes": { "pageNumber": 40 } }""", "{ }", false)]
    [InlineData("""{ "sizes": { "watermark": 12 } }""", "{ }", false)]
    [InlineData("{ }", """{ "font": "x'; } body { display: none" }""", false)]
    [InlineData("{ }", """{ "labelSize": 500 }""", false)]
    [InlineData("{ }", """{ "lineHeight": 0 }""", false)]
    public async Task Fonts_and_sizes_are_checked(string theme, string style, bool allowed)
    {
        var c = await host.As("acme");
        var design = Design("SALES_INVOICE");
        foreach (var (key, value) in JsonNode.Parse(theme)!.AsObject()) design["theme"]![key] = value?.DeepClone();
        design["body"] = new JsonArray(new JsonObject { ["id"] = "a", ["type"] = "text", ["text"] = new JsonObject { ["ar"] = "نص", ["en"] = "Text" }, ["style"] = JsonNode.Parse(style) });
        var call = c.PostAsJsonAsync($"{Tenant}/designs", New(design));
        if (allowed) await Ok(call); else await Fails(call, HttpStatusCode.BadRequest, "VALIDATION_FAILED");
    }

    [Theory]
    [InlineData("""{ "margins": { "top": 60, "right": 5, "bottom": 30, "left": 25 } }""", true)]
    [InlineData("""{ "margins": { "top": 60, "right": 5, "bottom": 30 } }""", false)]
    [InlineData("""{ "margins": 5 }""", false)]
    [InlineData("""{ "margins": { "top": 5, "right": 100, "bottom": 5, "left": 100 } }""", false)]
    [InlineData("""{ "size": "A5", "orientation": "landscape", "margins": { "top": 70, "right": 5, "bottom": 70, "left": 5 } }""", false)]
    [InlineData("""{ "background": { "source": "brand.logo", "fit": "contain", "scale": 60, "opacity": 10, "firstOnly": true } }""", true)]
    [InlineData("""{ "background": { "source": "upload", "dataUrl": "data:image/png;base64,AAAA", "fit": "cover", "opacity": 100 } }""", true)]
    [InlineData("""{ "background": { "source": "upload", "dataUrl": "https://example.com/x.png", "fit": "cover", "opacity": 100 } }""", false)]
    [InlineData("""{ "background": { "source": "upload", "fit": "cover", "opacity": 100 } }""", false)]
    [InlineData("""{ "background": { "source": "brand.logo", "fit": "tile", "opacity": 10 } }""", false)]
    [InlineData("""{ "watermark": { "text": { "ar": "مسودة", "en": "Draft" }, "color": "brand", "opacity": 15, "angle": -45, "size": 80, "visibleWhen": { "path": "invoice.notes", "op": "exists" } } }""", true)]
    [InlineData("""{ "watermark": { "text": { "ar": "مسودة" }, "opacity": 15, "angle": -45 } }""", false)]
    [InlineData("""{ "watermark": { "text": { "ar": "a", "en": "b" }, "opacity": 0, "angle": -45 } }""", false)]
    [InlineData("""{ "watermark": { "text": { "ar": "a", "en": "b" }, "opacity": 15, "angle": 400 } }""", false)]
    [InlineData("""{ "watermark": { "text": { "ar": "a", "en": "b" }, "opacity": 15, "angle": 0, "visibleWhen": { "path": "invoice.secret", "op": "exists" } } }""", false)]
    public async Task Margins_background_and_watermark_are_checked(string page, bool allowed)
    {
        var c = await host.As("acme");
        var design = Design("SALES_INVOICE");
        foreach (var (key, value) in JsonNode.Parse(page)!.AsObject()) design["page"]![key] = value?.DeepClone();
        var call = c.PostAsJsonAsync($"{Tenant}/designs", New(design));
        if (allowed) await Ok(call); else await Fails(call, HttpStatusCode.BadRequest, "VALIDATION_FAILED");
    }

    [Theory]
    [InlineData("""{ "id": "a", "type": "html", "html": "<script>1</script>" }""")]
    [InlineData("""{ "id": "a", "type": "field", "path": "invoice.secret", "format": "text" }""")]
    [InlineData("""{ "id": "a", "type": "image", "source": "https://example.com/x.png", "heightMm": 10 }""")]
    [InlineData("""{ "id": "a", "type": "image", "source": "upload", "dataUrl": "data:image/svg+xml;base64,AAAA", "heightMm": 10 }""")]
    [InlineData("""{ "id": "a", "type": "line", "style": { "color": "red;background:url(//x)" } }""")]
    [InlineData("""{ "id": "a", "type": "free", "heightMm": 20, "items": [ { "x": 0, "y": 0, "w": 9, "h": 9, "block": { "id": "b", "type": "free", "heightMm": 20, "items": [] } } ] }""")]
    [InlineData("""{ "id": "a", "type": "spacer", "heightMm": 1e9 }""")]
    [InlineData("""5""")]
    public async Task Unsafe_or_unknown_content_is_refused(string block)
    {
        var c = await host.As("acme");
        var design = Design("SALES_INVOICE");
        design["body"] = new JsonArray(JsonNode.Parse(block));
        await Fails(c.PostAsJsonAsync($"{Tenant}/designs", New(design)), HttpStatusCode.BadRequest, "VALIDATION_FAILED");
    }

    [Theory]
    [InlineData("""{ "datasets": [ { "id": "d", "name": { "ar": "", "en": "" }, "source": "SQLITE_MASTER", "columns": [] } ] }""")]
    [InlineData("""{ "datasets": [ { "id": "d", "name": { "ar": "", "en": "" }, "source": "INVOICES", "columns": [ { "code": "a", "field": "total) FROM X --", "label": { "ar": "", "en": "" } } ] } ] }""")]
    [InlineData("""{ "datasets": [ { "id": "d", "name": { "ar": "", "en": "" }, "source": "INVOICES", "columns": [ { "code": "a", "field": "total", "agg": "SUM(1)--", "label": { "ar": "", "en": "" } } ] } ] }""")]
    [InlineData("""{ "datasets": "x" }""")]
    public async Task Datasets_reach_only_approved_sources(string data)
    {
        var c = await host.As("acme");
        var design = Design("REPORT");
        design["datasets"] = JsonNode.Parse(data)!["datasets"]!.DeepClone();
        await Fails(c.PostAsJsonAsync($"{Tenant}/report-data", new { documentType = "REPORT", content = design }), HttpStatusCode.BadRequest, "VALIDATION_FAILED");
    }
}
