using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;

namespace PrintDesigns.Tests;

/// <summary>What the platform admin hides or locks, seen from the tenant's side. Has its own host, because hiding affects everybody.</summary>
public class AdminControlTests(Host host) : IClassFixture<Host>
{
    private const string Tenant = "/api/tenant/v1/print-designs";
    private const string Platform = "/api/platform/v1/print-designs";

    private static JsonObject Json(string json) => JsonNode.Parse(json)!.AsObject();
    private static JsonObject Field(string path, string id = "f1") => Json($$"""{ "id": "{{id}}", "type": "field", "path": "{{path}}", "format": "text" }""");
    private static JsonObject Text(string id, bool locked = false) => Json($$"""{ "id": "{{id}}", "type": "text", "text": { "ar": "a", "en": "a" }{{(locked ? ", \"locked\": true" : "")}} }""");

    private static JsonObject Design(string type, params JsonObject[] body) => new()
    {
        ["schemaVersion"] = 1,
        ["documentType"] = type,
        ["page"] = Json("""{ "size": "A4", "orientation": "portrait", "direction": "rtl", "language": "ar", "marginMm": 10 }"""),
        ["theme"] = Json("""{ "primary": "brand", "fontSize": 10 }"""),
        ["header"] = new JsonArray(),
        ["body"] = new JsonArray([.. body]),
        ["footer"] = new JsonArray(),
    };

    private static Task<HttpResponseMessage> Create(HttpClient c, string root, JsonObject design) =>
        c.PostAsJsonAsync($"{root}/designs", new { documentType = design["documentType"]!.GetValue<string>(), nameAr = "x", nameEn = "x", content = design });

    private static async Task<JsonObject> Ok(Task<HttpResponseMessage> call)
    {
        var r = await call;
        var text = await r.Content.ReadAsStringAsync();
        Assert.True(r.IsSuccessStatusCode, $"{(int)r.StatusCode} {text}");
        return text == "" ? [] : Json(text);
    }

    private static async Task Fails(Task<HttpResponseMessage> call, HttpStatusCode status, string code)
    {
        var r = await call;
        var text = await r.Content.ReadAsStringAsync();
        Assert.True(status == r.StatusCode, $"{(int)r.StatusCode} {text}");
        Assert.Equal(code, Json(text)["code"]!.GetValue<string>());
    }

    private static Task<HttpResponseMessage> Hide(HttpClient admin, string scope, string path, bool hidden = true) =>
        admin.PutAsJsonAsync($"{Platform}/hidden-fields", new { scope, path, hidden });

    private async Task<long> Published(JsonObject design)
    {
        var admin = await host.As("admin");
        var made = await Ok(Create(admin, Platform, design));
        await Ok(admin.PostAsJsonAsync($"{Platform}/designs/{made["id"]}/publish", new { revision = made["revision"]!.GetValue<int>() }));
        return made["id"]!.GetValue<long>();
    }

    /// <summary>A tenant's copy of a general design, and a way to save a changed version of it.</summary>
    private async Task<(JsonObject Content, Func<Action<JsonObject>, Task<HttpResponseMessage>> Save)> Copied(JsonObject design)
    {
        var acme = await host.As("acme");
        var copy = await Ok(acme.PostAsJsonAsync($"{Tenant}/gallery/{await Published(design)}/copy", new { }));
        var id = copy["id"]!.GetValue<long>();
        var content = (await Ok(acme.GetAsync($"{Tenant}/designs/{id}")))["content"]!.AsObject();
        return (content, async change =>
        {
            var next = content.DeepClone().AsObject();
            change(next);
            var revision = (await Ok(acme.GetAsync($"{Tenant}/designs/{id}")))["design"]!["revision"]!.GetValue<int>();
            return await acme.PutAsJsonAsync($"{Tenant}/designs/{id}", new { nameAr = "x", nameEn = "x", content = next, revision });
        });
    }

    [Fact]
    public async Task A_hidden_field_is_gone_for_tenants_but_not_for_the_admin()
    {
        var (admin, acme) = (await host.As("admin"), await host.As("acme"));
        await Ok(Hide(admin, "SALES_INVOICE", "invoice.dueDate"));
        await Ok(Hide(admin, "SALES_INVOICE", "invoice.dueDate"));
        await Ok(Hide(admin, "SALES_INVOICE", "invoice.lines/unitPrice"));

        Assert.Contains("invoice.dueDate", await admin.GetStringAsync($"{Platform}/document-types"));
        var types = JsonNode.Parse(await acme.GetStringAsync($"{Tenant}/document-types"))!.AsArray();
        var fields = types.First(t => t!["documentType"]!.GetValue<string>() == "SALES_INVOICE")!["fields"]!.ToJsonString();
        Assert.DoesNotContain("invoice.dueDate", fields);
        Assert.DoesNotContain("unitPrice", fields);
        Assert.Contains("quantity", fields);

        var data = await Ok(acme.GetAsync($"{Tenant}/documents/SALES_INVOICE/1/data"));
        Assert.Null(data["invoice"]!["dueDate"]);
        Assert.NotNull(data["invoice"]!["total"]);
        Assert.Null(data["invoice"]!["lines"]![0]!["unitPrice"]);
        Assert.NotNull(data["invoice"]!["lines"]![0]!["quantity"]);

        var design = Design("SALES_INVOICE", Field("invoice.dueDate"));
        await Fails(Create(acme, Tenant, design), HttpStatusCode.BadRequest, "VALIDATION_FAILED");
        await Fails(acme.PostAsJsonAsync($"{Tenant}/preview", new { documentType = "SALES_INVOICE", content = design, documentId = 1 }), HttpStatusCode.BadRequest, "VALIDATION_FAILED");
        await Ok(Create(admin, Platform, design));

        await Ok(Hide(admin, "SALES_INVOICE", "invoice.dueDate", false));
        await Ok(Create(acme, Tenant, design));
    }

    [Fact]
    public async Task A_design_keeps_a_field_that_was_hidden_later()
    {
        var (admin, acme) = (await host.As("admin"), await host.As("acme"));
        var made = await Ok(Create(acme, Tenant, Design("SALES_INVOICE", Field("invoice.notes"))));
        var id = made["id"]!.GetValue<long>();
        await Ok(Hide(admin, "SALES_INVOICE", "invoice.notes"));
        await Ok(Hide(admin, "SALES_INVOICE", "invoice.taxRate"));

        object Save(int revision, params JsonObject[] body) => new { nameAr = "x", nameEn = "x", content = Design("SALES_INVOICE", body), revision };
        var saved = await Ok(acme.PutAsJsonAsync($"{Tenant}/designs/{id}", Save(1, Field("invoice.notes"), Text("t"))));
        await Fails(acme.PutAsJsonAsync($"{Tenant}/designs/{id}", Save(saved["revision"]!.GetValue<int>(), Field("invoice.notes"), Field("invoice.taxRate", "f2"))), HttpStatusCode.BadRequest, "VALIDATION_FAILED");
        await Ok(acme.PostAsJsonAsync($"{Tenant}/designs/{id}/publish", new { revision = saved["revision"]!.GetValue<int>() }));

        Assert.Contains("invoice.notes", await acme.GetStringAsync($"{Tenant}/document-types?designId={id}"));
        Assert.DoesNotContain("invoice.notes", await acme.GetStringAsync($"{Tenant}/document-types"));
        Assert.DoesNotContain("invoice.taxRate", await acme.GetStringAsync($"{Tenant}/document-types?designId={id}"));

        // A general design may use it, and so may its copies.
        await Copied(Design("SALES_INVOICE", Field("invoice.taxRate")));
        await Ok(Hide(admin, "SALES_INVOICE", "invoice.notes", false));
        await Ok(Hide(admin, "SALES_INVOICE", "invoice.taxRate", false));
    }

    [Fact]
    public async Task A_hidden_report_field_cannot_be_read_through_a_dataset()
    {
        var (admin, acme) = (await host.As("admin"), await host.As("acme"));
        await Ok(Hide(admin, "SOURCE:INVOICES", "discount"));
        Assert.DoesNotContain("discount", await acme.GetStringAsync($"{Tenant}/report-sources"));
        Assert.Contains("discount", await admin.GetStringAsync($"{Platform}/report-sources"));

        JsonObject Report(string column, string filter) { var d = Design("REPORT"); d["datasets"] = new JsonArray(Json($$"""
            { "id": "d", "name": { "ar": "a", "en": "a" }, "source": "INVOICES", "match": "ALL", "limit": 5, "sort": [],
              "columns": [ { "code": "x", "field": "{{column}}", "step": "NONE", "agg": "NONE", "label": { "ar": "a", "en": "a" } } ],
              "filters": [ { "field": "{{filter}}", "op": "GT", "value": "1" } ] }
            """)); return d; }
        Task<HttpResponseMessage> Read(JsonObject d) => acme.PostAsJsonAsync($"{Tenant}/report-data", new { documentType = "REPORT", content = d });
        await Ok(Read(Report("total", "total")));
        await Fails(Read(Report("discount", "total")), HttpStatusCode.BadRequest, "VALIDATION_FAILED");
        await Fails(Read(Report("total", "discount")), HttpStatusCode.BadRequest, "VALIDATION_FAILED");
        await Ok(Hide(admin, "SOURCE:INVOICES", "discount", false));
    }

    [Theory]
    [InlineData("SALES_INVOICE", "invoice.secret")]
    [InlineData("SALES_INVOICE", "invoice.lines/secret")]
    [InlineData("SOURCE:NOTHING", "total")]
    [InlineData("NOTHING", "invoice.total")]
    public async Task Only_real_fields_can_be_hidden(string scope, string path) =>
        await Fails(Hide(await host.As("admin"), scope, path), HttpStatusCode.BadRequest, "VALIDATION_FAILED");

    [Fact]
    public async Task Tenants_cannot_change_what_is_hidden() =>
        Assert.Equal(HttpStatusCode.Forbidden, (await Hide(await host.As("acme"), "SALES_INVOICE", "invoice.total")).StatusCode);

    [Fact]
    public async Task Locked_elements_stay_as_they_are_in_a_copy()
    {
        var holder = Json("""{ "id": "c", "type": "columns", "columns": [ { "weight": 1.0, "blocks": [ { "id": "in", "type": "line", "locked": true } ] }, { "weight": 1, "blocks": [] } ] }""");
        var free = Json("""{ "id": "fr", "type": "free", "heightMm": 40, "items": [ { "x": 1, "y": 1, "w": 20, "h": 9, "block": { "id": "fi", "type": "line", "locked": true } } ] }""");
        var (_, save) = await Copied(Design("SALES_INVOICE", Text("a", true), Text("b"), Text("c1", true), holder, free));
        static JsonArray Body(JsonObject d) => d["body"]!.AsArray();
        Task Refused(Action<JsonObject> change) => Fails(save(change), HttpStatusCode.Forbidden, "ELEMENT_LOCKED");

        // Everything around the locked elements is free.
        await Ok(save(d => { Body(d)[1]!["text"]!["ar"] = "new"; Body(d).Insert(0, Text("n")); Body(d)[4]!["columns"]![0]!["blocks"]!.AsArray().Add(Text("n2")); d["page"]!["marginMm"] = 20; }));
        await Ok(save(d => { Body(d).RemoveAt(1); Body(d)[3]!["items"]!.AsArray().Add(Json("""{ "x": 30, "y": 1, "w": 20, "h": 9, "block": { "id": "n3", "type": "line" } }""")); }));

        await Refused(d => Body(d)[0]!["text"]!["ar"] = "changed");
        await Refused(d => Body(d)[0]!.AsObject().Remove("locked"));
        await Refused(d => Body(d)[0]!["visibleWhen"] = Json("""{ "path": "invoice.notes", "op": "eq", "value": "never" }"""));
        await Refused(d => Body(d).RemoveAt(0));
        await Refused(d => { var a = Body(d)[0]!; Body(d).RemoveAt(0); Body(d).Add(a); });
        await Refused(d => { var a = Body(d)[0]!; Body(d).RemoveAt(0); d["footer"]!.AsArray().Add(a); });
        await Refused(d => Body(d).Add(Body(d)[0]!.DeepClone()));
        await Refused(d => Body(d).RemoveAt(3));
        await Refused(d => Body(d)[3]!["columns"]![0]!["blocks"]!.AsArray().Clear());
        await Refused(d => Body(d)[3]!["visibleWhen"] = Json("""{ "path": "invoice.notes", "op": "eq", "value": "never" }"""));
        await Refused(d => Body(d)[4]!["items"]![0]!["w"] = 2);
        await Refused(d => Body(d)[4]!["items"]!.AsArray().Clear());
    }

    [Fact]
    public async Task Locked_page_settings_stay_as_they_are_in_a_copy()
    {
        var design = Design("SALES_INVOICE", Text("a"));
        design["pageLocked"] = true;
        var (_, save) = await Copied(design);
        await Ok(save(d => d["body"]!.AsArray().Clear()));
        foreach (var change in new Action<JsonObject>[] { d => d["page"]!["marginMm"] = 11, d => d["theme"]!["primary"] = "#000000", d => d.Remove("pageLocked") })
            await Fails(save(change), HttpStatusCode.Forbidden, "ELEMENT_LOCKED");
    }

    [Fact]
    public async Task The_data_of_a_locked_table_is_locked_with_it()
    {
        var table = Json("""{ "id": "t", "type": "table", "path": "datasets.d", "locked": true, "columns": [ { "path": "calc", "label": { "ar": "a", "en": "a" }, "weight": 1, "format": "number" } ] }""");
        var design = Design("REPORT", table);
        design["params"] = JsonNode.Parse("""[ { "id": "p", "label": { "ar": "a", "en": "a" }, "type": "TEXT", "default": "", "required": false }, { "id": "q", "label": { "ar": "a", "en": "a" }, "type": "TEXT", "default": "", "required": false } ]""");
        design["datasets"] = JsonNode.Parse("""
            [ { "id": "d", "name": { "ar": "a", "en": "a" }, "source": "INVOICES", "match": "ALL", "limit": 0, "sort": [],
                "columns": [ { "code": "total", "field": "total", "step": "NONE", "agg": "NONE", "label": { "ar": "a", "en": "a" } } ],
                "filters": [ { "field": "branch", "op": "EQ", "param": "p" } ] } ]
            """);
        design["calculated"] = JsonNode.Parse("""[ { "list": "datasets.d", "code": "calc", "label": { "ar": "a", "en": "a" }, "type": "number", "expression": "[total] * 2" } ]""");
        var (_, save) = await Copied(design);

        await Ok(save(d => { d["params"]![1]!["default"] = "x"; d["datasets"]!.AsArray().Add(d["datasets"]![0]!.DeepClone()); d["datasets"]![1]!["id"] = "mine"; }));
        foreach (var change in new Action<JsonObject>[]
        {
            d => d["datasets"]![0]!["filters"]!.AsArray().Clear(), d => d["datasets"]![0]!["limit"] = 1,
            d => d["params"]![0]!["default"] = "x", d => d["calculated"]![0]!["expression"] = "[total] * 3",
        })
            await Fails(save(change), HttpStatusCode.Forbidden, "ELEMENT_LOCKED");
    }
}
