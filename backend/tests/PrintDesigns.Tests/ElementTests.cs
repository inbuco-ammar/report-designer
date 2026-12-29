using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using PrintDesigns.Contracts;
using PrintDesigns.Domain;

namespace PrintDesigns.Tests;

/// <summary>Fields inside text, amounts in words, barcodes, shapes and signatures: what the server lets in.</summary>
public class ElementTests(Host host) : IClassFixture<Host>
{
    private const string Tenant = "/api/tenant/v1/print-designs";
    private const string Platform = "/api/platform/v1/print-designs";

    private static readonly DesignScope Scope = new(
        [new("a.number", FieldType.Text, "رقم", "Number"), new("a.total", FieldType.Currency, "مبلغ", "Total"), new("a.rows", FieldType.List, "بنود", "Rows", [new("x", FieldType.Text, "س", "X")])], []);

    private static JsonObject Design(string type, params string[] body) => JsonNode.Parse($$"""
        { "schemaVersion": 1, "documentType": "{{type}}", "page": { "size": "A4", "orientation": "portrait", "direction": "rtl", "language": "ar", "marginMm": 10 },
          "theme": { "primary": "brand", "fontSize": 10 }, "header": [], "body": [{{string.Join(",", body)}}], "footer": [] }
        """)!.AsObject();
    private static string Text(string ar, string id = "t1", string more = "") => $$"""{ "id": "{{id}}", "type": "text", "text": { "ar": "{{ar}}", "en": "" }{{more}} }""";
    private static IReadOnlyList<string> Check(string block) => DesignValidator.Validate(Design("X", block).ToJsonString(), "X", Scope);

    [Theory]
    [InlineData("رقم {a.number} بمبلغ {a.total:currency}: {a.total:words}")]
    [InlineData("plain { braces } {a} {a.number:unknown}")]
    public void Text_may_hold_known_fields(string text) => Assert.Empty(Check(Text(text)));

    [Theory]
    [InlineData("{a.secret}")]
    [InlineData("{a.secret:currency}")]
    [InlineData("{a.rows}")]
    [InlineData("{a.number:words}")]
    public void Text_may_not_hold_other_fields(string text) => Assert.Single(Check(Text(text)));

    [Theory]
    [InlineData("""{ "id": "x", "type": "field", "path": "a.total", "format": "words" }""")]
    [InlineData("""{ "id": "x", "type": "barcode", "path": "a.number", "kind": "code128", "heightMm": 12, "barMm": 0.25, "showValue": true }""")]
    [InlineData("""{ "id": "x", "type": "shape", "shape": "rect", "heightMm": 20 }""")]
    [InlineData("""{ "id": "x", "type": "shape", "shape": "ellipse", "heightMm": 20, "line": "none", "fill": "brand" }""")]
    [InlineData("""{ "id": "x", "type": "signature", "shape": "circle", "heightMm": 30, "label": { "ar": "ختم", "en": "Stamp" }, "dataUrl": "data:image/png;base64,AAAA" }""")]
    [InlineData("""{ "id": "x", "type": "pen", "perRow": 3, "rowMm": 10, "lineStyle": "dotted", "items": [{ "label": { "ar": "الاسم", "en": "Name" } }, { "label": { "ar": "", "en": "" } }] }""")]
    public void New_elements_are_accepted(string block) => Assert.Empty(Check(block));

    [Theory]
    [InlineData("""{ "id": "x", "type": "field", "path": "a.number", "format": "words" }""")]
    [InlineData("""{ "id": "x", "type": "barcode", "path": "a.secret", "kind": "code128", "heightMm": 12, "barMm": 0.25 }""")]
    [InlineData("""{ "id": "x", "type": "barcode", "path": "a.number", "kind": "other", "heightMm": 12, "barMm": 0.25 }""")]
    [InlineData("""{ "id": "x", "type": "shape", "shape": "rect", "heightMm": 20, "fill": "url(https://example.com)" }""")]
    [InlineData("""{ "id": "x", "type": "shape", "shape": "rect", "heightMm": 900 }""")]
    [InlineData("""{ "id": "x", "type": "signature", "shape": "line", "heightMm": 20, "label": { "ar": "", "en": "" }, "dataUrl": "https://example.com/a.png" }""")]
    [InlineData("""{ "id": "x", "type": "table", "path": "a.rows", "columns": [{ "path": "x", "label": { "ar": "", "en": "" }, "weight": 1, "format": "words" }] }""")]
    [InlineData("""{ "id": "x", "type": "pen", "perRow": 3, "rowMm": 10, "items": [] }""")]
    [InlineData("""{ "id": "x", "type": "pen", "perRow": 9, "rowMm": 10, "items": [{ "label": { "ar": "الاسم", "en": "Name" } }] }""")]
    [InlineData("""{ "id": "x", "type": "pen", "perRow": 1, "rowMm": 10, "items": ["x"] }""")]
    public void Wrong_settings_are_refused(string block) => Assert.Single(Check(block));

    [Fact]
    public async Task A_custom_field_inside_text_counts_as_used()
    {
        var c = await host.As("noor");
        var field = await Ok(c.PostAsJsonAsync($"{Tenant}/custom-fields", new { documentType = "SALES_INVOICE", code = "in_text", labelAr = "س", labelEn = "x", dataType = "TEXT" }));
        await Ok(Create(c, Tenant, Design("SALES_INVOICE", Text("أمر {custom.in_text}"))));
        var r = await c.DeleteAsync($"{Tenant}/custom-fields/{field["id"]}");
        Assert.Equal(HttpStatusCode.Conflict, r.StatusCode);
    }

    [Fact]
    public async Task A_hidden_field_cannot_be_read_through_text()
    {
        var (admin, acme) = (await host.As("admin"), await host.As("acme"));
        await Ok(admin.PutAsJsonAsync($"{Platform}/hidden-fields", new { scope = "SALES_INVOICE", path = "invoice.dueDate", hidden = true }));
        var r = await Create(acme, Tenant, Design("SALES_INVOICE", Text("{invoice.dueDate:date}")));
        await Ok(admin.PutAsJsonAsync($"{Platform}/hidden-fields", new { scope = "SALES_INVOICE", path = "invoice.dueDate", hidden = false }));
        Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
    }

    [Fact]
    public void A_parameter_named_in_locked_text_is_locked_too()
    {
        JsonObject Report(string label)
        {
            var d = Design("REPORT", Text("من {params.from:date}", more: ", \"locked\": true"));
            d["params"] = JsonNode.Parse($$"""[{ "id": "from", "label": { "ar": "{{label}}", "en": "" } }]""");
            return d;
        }
        DesignLocks.EnsureKept(Report("من").ToJsonString(), Report("من"));
        Assert.Throws<PrintDesignException>(() => DesignLocks.EnsureKept(Report("من").ToJsonString(), Report("إلى")));
    }

    private static Task<HttpResponseMessage> Create(HttpClient c, string root, JsonObject design) =>
        c.PostAsJsonAsync($"{root}/designs", new { documentType = design["documentType"]!.GetValue<string>(), nameAr = "x", nameEn = "x", content = design });

    private static async Task<JsonObject> Ok(Task<HttpResponseMessage> call)
    {
        var r = await call;
        var text = await r.Content.ReadAsStringAsync();
        Assert.True(r.IsSuccessStatusCode, $"{(int)r.StatusCode} {text}");
        return text == "" ? [] : JsonNode.Parse(text)!.AsObject();
    }
}
