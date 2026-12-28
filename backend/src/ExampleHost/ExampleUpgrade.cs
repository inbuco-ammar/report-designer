using Microsoft.EntityFrameworkCore;
using PrintDesigns.Domain;
using PrintDesigns.Infrastructure;

namespace ExampleHost;

/// <summary>Brings example databases made by an earlier build up to date, so that trial designs are not lost. The main project uses its own migrations.</summary>
public static class ExampleUpgrade
{
    public static async Task PlatformAsync(PlatformDesignsDbContext db)
    {
        await db.Database.ExecuteSqlRawAsync("CREATE TABLE IF NOT EXISTS PRINT_HIDDEN_FIELD (SCOPE TEXT NOT NULL, PATH TEXT NOT NULL, PRIMARY KEY (SCOPE, PATH))");
        if (await HasPaperAsync(db, "PRINT_DESIGN")) return;
        await using var transaction = await db.Database.BeginTransactionAsync();
        await DesignsAsync(db);
        await transaction.CommitAsync();
    }

    public static async Task TenantAsync(TenantDesignsDbContext db, PlatformDesignsDbContext platform)
    {
        await db.Database.ExecuteSqlRawAsync("CREATE TABLE IF NOT EXISTS PRINT_DOCUMENT_DESIGN (DOCUMENT_TYPE TEXT NOT NULL, DOCUMENT_ID INTEGER NOT NULL, SOURCE TEXT NOT NULL, DESIGN_ID INTEGER NOT NULL, VERSION INTEGER NOT NULL, UPDATED_AT TEXT NOT NULL, PRIMARY KEY (DOCUMENT_TYPE, DOCUMENT_ID))");
        if (await HasPaperAsync(db, "PRINT_DESIGN")) return;

        // All or nothing: the check above looks at one table only.
        await using var transaction = await db.Database.BeginTransactionAsync();
        await DesignsAsync(db);
        await db.Database.ExecuteSqlRawAsync("""
            ALTER TABLE PRINT_DESIGN_CHOICE RENAME TO OLD_CHOICE;
            CREATE TABLE PRINT_DESIGN_CHOICE (DOCUMENT_TYPE TEXT NOT NULL, PAPER TEXT NOT NULL, IS_MAIN INTEGER NOT NULL, SOURCE TEXT NOT NULL, DESIGN_ID INTEGER NOT NULL, VERSION INTEGER NOT NULL, UPDATED_AT TEXT NOT NULL, PRIMARY KEY (DOCUMENT_TYPE, PAPER));
            INSERT INTO PRINT_DESIGN_CHOICE SELECT DOCUMENT_TYPE, 'SHEET', 0, SOURCE, DESIGN_ID, VERSION, UPDATED_AT FROM OLD_CHOICE;
            DROP TABLE OLD_CHOICE;
            ALTER TABLE PRINT_DOCUMENT_DESIGN ADD COLUMN PAPER TEXT NOT NULL DEFAULT 'SHEET';
            ALTER TABLE PRINT_ISSUED_DOCUMENT ADD COLUMN PAPER TEXT NOT NULL DEFAULT 'SHEET';
            DROP INDEX UX_PRINT_ISSUED_DOCUMENT;
            CREATE UNIQUE INDEX UX_PRINT_ISSUED_DOCUMENT ON PRINT_ISSUED_DOCUMENT (DOCUMENT_TYPE, DOCUMENT_ID, PAPER);
            """);
        foreach (var (table, version) in new[] { ("PRINT_DESIGN_CHOICE", "VERSION"), ("PRINT_DOCUMENT_DESIGN", "VERSION"), ("PRINT_ISSUED_DOCUMENT", "DESIGN_VERSION") })
        {
            var source = table == "PRINT_ISSUED_DOCUMENT" ? "DESIGN_SOURCE" : "SOURCE";
#pragma warning disable EF1002 // The names above are fixed.
            foreach (var used in await db.Database.SqlQueryRaw<Used>($"SELECT DISTINCT {source} AS Source, DESIGN_ID AS DesignId, {version} AS Version FROM {table}").ToListAsync())
            {
                DesignDbContext owner = used.Source == DesignSource.Global ? platform : db;
                var json = await owner.Versions.AsNoTracking().Where(v => v.DesignId == used.DesignId && v.Version == used.Version).Select(v => v.ContentJson).SingleAsync();
                var paper = PrintPaper.Of(json);
                if (paper == PrintPaper.Sheet) continue;
                // The one design for everything was a receipt, so receipts stay what is printed.
                var main = table == "PRINT_DESIGN_CHOICE" ? ", IS_MAIN = 1" : "";
                await db.Database.ExecuteSqlRawAsync($"UPDATE {table} SET PAPER = {{0}}{main} WHERE {source} = {{1}} AND DESIGN_ID = {{2}} AND {version} = {{3}}", paper, used.Source, used.DesignId, used.Version);
            }
#pragma warning restore EF1002
        }
        await transaction.CommitAsync();
    }

    private sealed record Used(string Source, long DesignId, int Version);

    private static async Task<bool> HasPaperAsync(DbContext db, string table) =>
        await db.Database.SqlQuery<int>($"SELECT COUNT(*) AS Value FROM pragma_table_info({table}) WHERE name = 'PAPER'").SingleAsync() > 0;

    private static async Task DesignsAsync(DesignDbContext db)
    {
        await db.Database.ExecuteSqlRawAsync("ALTER TABLE PRINT_DESIGN ADD COLUMN PAPER TEXT NULL");
        var live = await (from d in db.Designs
                          join v in db.Versions on new { d.Id, V = d.PublishedVersion } equals new { Id = v.DesignId, V = v.Version }
                          select new { d.Id, v.ContentJson }).ToListAsync();
        foreach (var d in live)
        {
            var paper = PrintPaper.Of(d.ContentJson);
            await db.Designs.Where(x => x.Id == d.Id).ExecuteUpdateAsync(u => u.SetProperty(x => x.Paper, paper));
        }
    }
}
