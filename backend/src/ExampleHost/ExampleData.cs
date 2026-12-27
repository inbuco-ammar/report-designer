using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Storage;
using PrintDesigns.Application;
using PrintDesigns.Contracts;
using PrintDesigns.Infrastructure;
using SampleInvoices;

namespace ExampleHost;

public static class ExampleData
{
    public static async Task EnsureAsync(IServiceProvider services)
    {
        await using (var scope = services.CreateAsyncScope())
        {
            // Any tenant will do: the document catalog needs one only to describe its fields.
            Enter(scope, ExampleTenants.All[0].SchemaName);
            var db = scope.ServiceProvider.GetRequiredService<PlatformDesignsDbContext>();
            var created = await CreateTablesAsync(db);
            // Example data made before this table existed.
            await db.Database.ExecuteSqlRawAsync("CREATE TABLE IF NOT EXISTS PRINT_HIDDEN_FIELD (SCOPE TEXT NOT NULL, PATH TEXT NOT NULL, PRIMARY KEY (SCOPE, PATH))");
            if (created)
            {
                var catalog = scope.ServiceProvider.GetRequiredService<DocumentCatalog>();
                var service = new DesignService(db, TimeProvider.System);
                foreach (var file in Directory.GetFiles(Path.Combine(AppContext.BaseDirectory, "GeneralDesigns"), "*.json").Order())
                {
                    var seed = JsonNode.Parse(await File.ReadAllTextAsync(file))!.AsObject();
                    var content = seed["content"]!.AsObject();
                    var type = content["documentType"]!.GetValue<string>();
                    var designScope = catalog.Scope(type);
                    var design = await service.CreateAsync(new CreateDesign(type, seed["nameAr"]!.GetValue<string>(), seed["nameEn"]!.GetValue<string>(), content), designScope, default);
                    await service.PublishAsync(design.Id, design.Revision, designScope, default);
                }
            }
        }

        foreach (var tenant in ExampleTenants.All)
        {
            await using var scope = services.CreateAsyncScope();
            Enter(scope, tenant.SchemaName);
            var designs = scope.ServiceProvider.GetRequiredService<TenantDesignsDbContext>();
            await CreateTablesAsync(designs);
            // Example data made before this table existed.
            await designs.Database.ExecuteSqlRawAsync("CREATE TABLE IF NOT EXISTS PRINT_DOCUMENT_DESIGN (DOCUMENT_TYPE TEXT NOT NULL, DOCUMENT_ID INTEGER NOT NULL, SOURCE TEXT NOT NULL, DESIGN_ID INTEGER NOT NULL, VERSION INTEGER NOT NULL, UPDATED_AT TEXT NOT NULL, PRIMARY KEY (DOCUMENT_TYPE, DOCUMENT_ID))");
            var invoices = scope.ServiceProvider.GetRequiredService<SampleInvoicesDbContext>();
            if (await CreateTablesAsync(invoices))
            {
                foreach (var view in SampleInvoicesModule.Views) await invoices.Database.ExecuteSqlRawAsync(view);
                await SeedInvoicesAsync(invoices, tenant);
            }
        }
    }

    private static void Enter(AsyncServiceScope scope, string schema) =>
        ((ClaimsTenantContext)scope.ServiceProvider.GetRequiredService<ITenantContext>()).Override = schema;

    /// <summary>Several contexts share one file, so EnsureCreated is not enough. Returns true when tables were created.</summary>
    private static async Task<bool> CreateTablesAsync(DbContext db)
    {
        var creator = (IRelationalDatabaseCreator)db.GetService<IDatabaseCreator>();
        if (!await creator.ExistsAsync()) await creator.CreateAsync();
        var table = db.Model.GetEntityTypes().Select(e => e.GetTableName()!).First();
        var found = await db.Database.SqlQuery<int>($"SELECT COUNT(*) AS Value FROM sqlite_master WHERE type = 'table' AND name = {table}").SingleAsync();
        if (found > 0) return false;
        await creator.CreateTablesAsync();
        return true;
    }

    private static async Task SeedInvoicesAsync(SampleInvoicesDbContext db, ExampleTenant tenant)
    {
        Customer first = new() { NameAr = "مؤسسة الأفق", NameEn = "Al Ofuq Est.", TaxNumber = "310000000000003", AddressAr = "حي العليا، الرياض", AddressEn = "Al Olaya, Riyadh" };
        Customer second = new() { NameAr = "شركة البناء الحديث", NameEn = "Modern Build Co.", AddressAr = "الدمام", AddressEn = "Dammam" };
        db.Invoices.AddRange(
            SampleInvoiceFactory.Create($"{tenant.InvoicePrefix}-1001", new DateOnly(2026, 11, 3), first, 4, 100),
            SampleInvoiceFactory.Create($"{tenant.InvoicePrefix}-1002", new DateOnly(2026, 11, 20), second, 2, 0),
            SampleInvoiceFactory.Create($"{tenant.InvoicePrefix}-1003", new DateOnly(2025, 12, 8), first, 300, 0));

        // A year of invoices, so reports have something to show. The numbers differ between tenants.
        Customer[] customers = [first, second, new() { NameAr = "متجر الواحة", NameEn = "Al Waha Store" }, new() { NameAr = "مكتبة المعرفة", NameEn = "Knowledge Bookshop" }];
        string[] branches = ["الرياض", "جدة", "الدمام"];
        var shift = tenant.Key.Length + tenant.InvoicePrefix[0];
        for (var i = 0; i < 60; i++)
            db.Invoices.Add(SampleInvoiceFactory.Create($"{tenant.InvoicePrefix}-{2001 + i}", new DateOnly(2026, 1 + i / 5, 1 + (i * 7 + shift) % 28),
                customers[(i + shift) % customers.Length], 2 + (i * 5 + shift) % 6, i % 4 == 0 ? 75 : 0, branches[(i * 2 + i / 3) % branches.Length], i + shift));
        await db.SaveChangesAsync();
    }
}
