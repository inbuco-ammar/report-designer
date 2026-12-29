using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;

namespace PrintDesigns.Tests;

/// <summary>Deleting drafts, copying a design and going back to an earlier version.</summary>
public class LifecycleTests(Host host) : IClassFixture<Host>
{
    private const string Tenant = "/api/tenant/v1/print-designs";
    private const string Platform = "/api/platform/v1/print-designs";

    private static JsonObject Text(string text, bool locked = false)
    {
        var block = new JsonObject { ["id"] = "t1", ["type"] = "text", ["text"] = new JsonObject { ["ar"] = text, ["en"] = text } };
        if (locked) block["locked"] = true;
        return block;
    }

    private static JsonObject Field(string path) => new() { ["id"] = "f1", ["type"] = "field", ["path"] = path, ["format"] = "text" };

    private static JsonObject Design(JsonObject block) => new()
    {
        ["schemaVersion"] = 1, ["documentType"] = "SALES_INVOICE",
        ["page"] = new JsonObject { ["size"] = "A4", ["orientation"] = "portrait", ["direction"] = "rtl", ["language"] = "ar", ["marginMm"] = 10 },
        ["theme"] = new JsonObject { ["primary"] = "brand", ["fontSize"] = 10 },
        ["header"] = new JsonArray(), ["body"] = new JsonArray(block), ["footer"] = new JsonArray(),
    };

    private static async Task<JsonNode> Ok(Task<HttpResponseMessage> call)
    {
        var r = await call;
        var text = await r.Content.ReadAsStringAsync();
        Assert.True(r.IsSuccessStatusCode, $"{(int)r.StatusCode} {text}");
        return JsonNode.Parse(text)!;
    }

    private static async Task Fails(Task<HttpResponseMessage> call, HttpStatusCode status, string code)
    {
        var r = await call;
        Assert.Equal(status, r.StatusCode);
        Assert.Equal(code, JsonNode.Parse(await r.Content.ReadAsStringAsync())!["code"]!.GetValue<string>());
    }

    private static long Id(JsonNode d) => d["id"]!.GetValue<long>();
    private static int Revision(JsonNode d) => d["revision"]!.GetValue<int>();

    private static Task<JsonNode> Create(HttpClient c, string root, JsonObject content, string name = "x") =>
        Ok(c.PostAsJsonAsync($"{root}/designs", new { documentType = "SALES_INVOICE", nameAr = name, nameEn = name, content }));

    private static Task<JsonNode> Publish(HttpClient c, string root, JsonNode d) =>
        Ok(c.PostAsJsonAsync($"{root}/designs/{Id(d)}/publish", new { revision = Revision(d) }));

    private static Task<HttpResponseMessage> Save(HttpClient c, string root, JsonNode d, JsonNode content) =>
        c.PutAsJsonAsync($"{root}/designs/{Id(d)}", new { nameAr = "x", nameEn = "x", content, revision = Revision(d) });

    [Theory]
    [InlineData("noor", Tenant)]
    [InlineData("admin", Platform)]
    public async Task Only_a_draft_that_was_never_published_can_be_deleted(string user, string root)
    {
        var c = await host.As(user);
        var draft = await Create(c, root, Design(Text("a")));
        await Fails(c.DeleteAsync($"{root}/designs/{Id(draft)}?revision={Revision(draft) + 1}"), HttpStatusCode.Conflict, "CONCURRENCY_CONFLICT");
        Assert.Equal(HttpStatusCode.NoContent, (await c.DeleteAsync($"{root}/designs/{Id(draft)}?revision={Revision(draft)}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await c.GetAsync($"{root}/designs/{Id(draft)}")).StatusCode);

        var live = await Publish(c, root, await Create(c, root, Design(Text("a"))));
        await Fails(c.DeleteAsync($"{root}/designs/{Id(live)}?revision={Revision(live)}"), HttpStatusCode.Conflict, "DESIGN_PUBLISHED");
        var archived = await Ok(c.PostAsJsonAsync($"{root}/designs/{Id(live)}/archive", new { revision = Revision(live) }));
        await Fails(c.DeleteAsync($"{root}/designs/{Id(live)}?revision={Revision(archived)}"), HttpStatusCode.Conflict, "DESIGN_PUBLISHED");
    }

    [Fact]
    public async Task A_tenant_cannot_reach_the_designs_of_another()
    {
        var (acme, noor) = (await host.As("acme"), await host.As("noor"));
        var mine = await Publish(acme, Tenant, await Create(acme, Tenant, Design(Text("only-acme")), "only-acme"));
        // The other tenant may have a design with the same number, but never this one.
        foreach (var url in new[] { $"{Tenant}/designs/{Id(mine)}/versions/1", $"{Tenant}/designs/{Id(mine)}" })
            Assert.DoesNotContain("only-acme", await (await noor.GetAsync(url)).Content.ReadAsStringAsync());
        Assert.Equal(HttpStatusCode.NotFound, (await noor.GetAsync($"{Tenant}/designs/999999/versions")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await noor.PostAsJsonAsync($"{Tenant}/designs/999999/copy", new { })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await noor.DeleteAsync($"{Tenant}/designs/999999?revision=1")).StatusCode);
    }

    [Fact]
    public async Task A_copy_has_the_latest_content_and_keeps_the_locks()
    {
        var (admin, c) = (await host.As("admin"), await host.As("noor"));
        var general = await Publish(admin, Platform, await Create(admin, Platform, Design(Text("fixed", locked: true))));
        var first = await Ok(c.PostAsJsonAsync($"{Tenant}/gallery/{Id(general)}/copy", new { }));
        var copy = await Ok(c.PostAsJsonAsync($"{Tenant}/designs/{Id(first)}/copy", new { }));

        Assert.NotEqual(Id(first), Id(copy));
        Assert.Equal("DRAFT", copy["status"]!.GetValue<string>());
        await Fails(Save(c, Tenant, copy, Design(Text("changed", locked: true))), HttpStatusCode.Forbidden, "ELEMENT_LOCKED");

        var own = await Publish(c, Tenant, await Create(c, Tenant, Design(Text("published"))));
        await Ok(Save(c, Tenant, own, Design(Text("draft"))));
        var second = await Ok(c.PostAsJsonAsync($"{Tenant}/designs/{Id(own)}/copy", new { }));
        Assert.Contains("\"draft\"", await c.GetStringAsync($"{Tenant}/designs/{Id(second)}"));
    }

    [Fact]
    public async Task An_earlier_version_can_be_opened_and_published_again()
    {
        var c = await host.As("noor");
        var one = await Publish(c, Tenant, await Create(c, Tenant, Design(Text("one"))));
        var two = await Publish(c, Tenant, await Ok(Save(c, Tenant, one, Design(Text("two")))));

        var versions = (await Ok(c.GetAsync($"{Tenant}/designs/{Id(one)}/versions"))).AsArray();
        Assert.Equal([2, 1], versions.Select(v => v!["version"]!.GetValue<int>()));
        var old = await Ok(c.GetAsync($"{Tenant}/designs/{Id(one)}/versions/1"));

        var back = await Ok(Save(c, Tenant, two, old));
        Assert.True(back["hasDraft"]!.GetValue<bool>());
        Assert.Equal(2, back["publishedVersion"]!.GetValue<int>());
        var three = await Publish(c, Tenant, back);
        Assert.Equal(3, three["publishedVersion"]!.GetValue<int>());
        Assert.Contains("\"one\"", await c.GetStringAsync($"{Tenant}/designs/{Id(one)}"));
        Assert.Contains("\"two\"", await c.GetStringAsync($"{Tenant}/designs/{Id(one)}/versions/2"));
    }

    [Fact]
    public async Task Back_at_the_published_content_there_is_nothing_to_publish()
    {
        var c = await host.As("noor");
        var live = await Publish(c, Tenant, await Create(c, Tenant, Design(Text("same"))));
        var changed = await Ok(Save(c, Tenant, live, Design(Text("other"))));
        Assert.True(changed["hasDraft"]!.GetValue<bool>());
        var again = await Ok(Save(c, Tenant, changed, Design(Text("same"))));
        Assert.False(again["hasDraft"]!.GetValue<bool>());
        await Fails(c.PostAsJsonAsync($"{Tenant}/designs/{Id(live)}/publish", new { revision = Revision(again) }), HttpStatusCode.Conflict, "NOTHING_TO_PUBLISH");
    }

    [Fact]
    public async Task An_earlier_version_may_keep_a_field_that_was_hidden_later()
    {
        var (admin, c) = (await host.As("admin"), await host.As("noor"));
        var one = await Publish(c, Tenant, await Create(c, Tenant, Design(Field("invoice.notes"))));
        var two = await Publish(c, Tenant, await Ok(Save(c, Tenant, one, Design(Text("two")))));
        (await admin.PutAsJsonAsync($"{Platform}/hidden-fields", new { scope = "SALES_INVOICE", path = "invoice.notes", hidden = true })).EnsureSuccessStatusCode();
        try
        {
            var old = await Ok(c.GetAsync($"{Tenant}/designs/{Id(one)}/versions/1"));
            await Publish(c, Tenant, await Ok(Save(c, Tenant, two, old)));
            // A design that never had the field still cannot take it.
            Assert.Equal(HttpStatusCode.BadRequest, (await c.PostAsJsonAsync($"{Tenant}/designs", new { documentType = "SALES_INVOICE", nameAr = "x", nameEn = "x", content = Design(Field("invoice.notes")) })).StatusCode);
        }
        finally { (await admin.PutAsJsonAsync($"{Platform}/hidden-fields", new { scope = "SALES_INVOICE", path = "invoice.notes", hidden = false })).EnsureSuccessStatusCode(); }
    }
}
