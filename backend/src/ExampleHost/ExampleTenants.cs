using System.Security.Claims;
using System.Text;
using Microsoft.EntityFrameworkCore;
using PrintDesigns.Contracts;

namespace ExampleHost;

// This file stands in for what the main project already has: tenants, sign-in, branding and connections.

public sealed record ExampleTenant(string Key, string SchemaName, Brand Brand, string InvoicePrefix);

public static class ExampleTenants
{
    public const string SchemaClaim = "schema";

    public static readonly IReadOnlyList<ExampleTenant> All =
    [
        new("acme", "T_ACME_1", new Brand("شركة أكمي للتجارة", "Acme Trading Co.", "#0F766E", Logo("A", "#0F766E"),
            "طريق الملك فهد، الرياض", "King Fahd Road, Riyadh", "300000000000001", "011 000 0001"), "ACM"),
        new("noor", "T_NOOR_2", new Brand("مؤسسة نور للخدمات", "Noor Services Est.", "#B45309", Logo("N", "#B45309"),
            "شارع التحلية، جدة", "Tahlia Street, Jeddah", "300000000000002", "012 000 0002"), "NOR"),
    ];

    private static string Logo(string letter, string color) => "data:image/svg+xml;base64," + Convert.ToBase64String(Encoding.UTF8.GetBytes(
        $"<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><rect width='64' height='64' rx='14' fill='{color}'/>" +
        $"<text x='32' y='44' font-family='Arial' font-size='34' font-weight='700' fill='#fff' text-anchor='middle'>{letter}</text></svg>"));
}

public sealed class ClaimsTenantContext(IHttpContextAccessor http) : ITenantContext
{
    /// <summary>Set only while the example creates its databases, when nobody is signed in.</summary>
    public string? Override { get; set; }

    public string SchemaName => Override
        ?? http.HttpContext?.User.FindFirstValue(ExampleTenants.SchemaClaim)
        ?? throw new InvalidOperationException("No tenant is signed in.");
}

public sealed class ExampleBranding(ITenantContext tenant) : IBrandingProvider
{
    public Task<Brand> GetAsync(CancellationToken ct) =>
        Task.FromResult(ExampleTenants.All.First(t => t.SchemaName == tenant.SchemaName).Brand);
}

public sealed class SqliteDialect : ISqlDialect
{
    public string Number(string column) => $"CAST({column} AS REAL)";
    public string Month(string column) => $"substr({column}, 1, 7)";
    public string Year(string column) => $"substr({column}, 1, 4)";
    public object Date(DateOnly value) => value.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture);
    public string Limit(string sql, int rows) => $"{sql} LIMIT {rows}";
}

/// <summary>One SQLite file per schema, so tenants are as separate here as they are in Oracle.</summary>
public sealed class SqliteFiles(string folder) : IPrintDesignsDatabase
{
    public const string PlatformSchema = "RPT_PLATFORM";

    public ISqlDialect Dialect { get; } = new SqliteDialect();

    public void ConfigurePlatform(DbContextOptionsBuilder options) => Use(options, PlatformSchema);

    public void ConfigureTenant(DbContextOptionsBuilder options, string schemaName)
    {
        if (ExampleTenants.All.All(t => t.SchemaName != schemaName)) throw new InvalidOperationException("Unknown tenant schema.");
        Use(options, schemaName);
    }

    private void Use(DbContextOptionsBuilder options, string schema)
    {
        Directory.CreateDirectory(folder);
        options.UseSqlite($"Data Source={Path.Combine(folder, schema + ".db")}");
    }
}
