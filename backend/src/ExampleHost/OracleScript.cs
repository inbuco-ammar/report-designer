using Microsoft.EntityFrameworkCore;
using PrintDesigns.Infrastructure;

namespace ExampleHost;

/// <summary>Writes the Oracle DDL from the same model. It does not connect to a database.</summary>
public static class OracleScript
{
    public static void Write(string folder)
    {
        Directory.CreateDirectory(folder);
        const string offline = "User Id=none;Password=none;Data Source=none";
        using var platform = new PlatformDesignsDbContext(new DbContextOptionsBuilder<PlatformDesignsDbContext>().UseOracle(offline).Options);
        using var tenant = new TenantDesignsDbContext(new DbContextOptionsBuilder<TenantDesignsDbContext>().UseOracle(offline).Options);
        File.WriteAllText(Path.Combine(folder, "platform-schema.sql"), platform.Database.GenerateCreateScript());
        File.WriteAllText(Path.Combine(folder, "tenant-schema.sql"), tenant.Database.GenerateCreateScript());
    }
}
