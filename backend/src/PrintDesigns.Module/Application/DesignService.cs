using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using PrintDesigns.Domain;
using PrintDesigns.Infrastructure;

namespace PrintDesigns.Application;

public sealed record DesignSummary(
    long Id, string DocumentType, string NameAr, string NameEn, string Status,
    int PublishedVersion, bool HasDraft, long? CopiedFromGlobalId, DateTime UpdatedAt, int Revision, string? Paper);

public sealed record DesignDetail(DesignSummary Design, JsonNode Content);

public sealed record CreateDesign(string DocumentType, string NameAr, string NameEn, JsonObject Content);
public sealed record SaveDraft(string NameAr, string NameEn, JsonObject Content, int Revision);
public sealed record ChangeDesign(int Revision);

/// <summary>Draft, publish and archive. The same rules apply to general designs and to a tenant's own.</summary>
public sealed class DesignService(DesignDbContext db, TimeProvider clock)
{
    public async Task<IReadOnlyList<DesignSummary>> ListAsync(CancellationToken ct) =>
        (await db.Designs.AsNoTracking().OrderByDescending(d => d.UpdatedAt).ToListAsync(ct)).Select(Summary).ToList();

    public async Task<DesignDetail> GetAsync(long id, CancellationToken ct)
    {
        var design = await FindAsync(id, ct);
        var json = design.DraftJson ?? await VersionJsonAsync(id, design.PublishedVersion, ct);
        return new(Summary(design), JsonNode.Parse(json)!);
    }

    public async Task<DesignSummary> CreateAsync(CreateDesign input, DesignScope scope, CancellationToken ct, long? fromGlobal = null, int? fromVersion = null)
    {
        var json = Checked(input.NameAr, input.NameEn, input.Content, input.DocumentType, scope);
        var design = new PrintDesign
        {
            DocumentType = input.DocumentType,
            NameAr = input.NameAr.Trim(),
            NameEn = input.NameEn.Trim(),
            DraftJson = json,
            CopiedFromGlobalId = fromGlobal,
            CopiedFromGlobalVersion = fromVersion,
            UpdatedAt = Now,
        };
        db.Designs.Add(design);
        await db.SaveChangesAsync(ct);
        return Summary(design);
    }

    public async Task<DesignSummary> SaveDraftAsync(long id, SaveDraft input, DesignScope scope, CancellationToken ct)
    {
        var design = await FindAsync(id, ct, input.Revision);
        if (design.Status == DesignStatus.Archived) throw PrintDesignException.Conflict("DESIGN_ARCHIVED");
        design.DraftJson = Checked(input.NameAr, input.NameEn, input.Content, design.DocumentType, scope);
        design.NameAr = input.NameAr.Trim();
        design.NameEn = input.NameEn.Trim();
        return await SaveAsync(design, ct);
    }

    public async Task<DesignSummary> PublishAsync(long id, int revision, DesignScope scope, CancellationToken ct)
    {
        var design = await FindAsync(id, ct, revision);
        if (design.Status == DesignStatus.Archived) throw PrintDesignException.Conflict("DESIGN_ARCHIVED");
        if (design.DraftJson is null) throw PrintDesignException.Conflict("NOTHING_TO_PUBLISH");
        DesignValidator.EnsureValid(design.DraftJson, design.DocumentType, scope);

        design.PublishedVersion++;
        db.Versions.Add(new PrintDesignVersion
        {
            DesignId = design.Id,
            Version = design.PublishedVersion,
            ContentJson = design.DraftJson,
            PublishedAt = Now,
        });
        design.Paper = PrintPaper.Of(design.DraftJson);
        design.DraftJson = null;
        design.Status = DesignStatus.Published;
        return await SaveAsync(design, ct);
    }

    public async Task<DesignSummary> SetArchivedAsync(long id, int revision, bool archived, CancellationToken ct)
    {
        var design = await FindAsync(id, ct, revision);
        design.Status = archived ? DesignStatus.Archived : design.PublishedVersion > 0 ? DesignStatus.Published : DesignStatus.Draft;
        return await SaveAsync(design, ct);
    }

    public async Task<string> VersionJsonAsync(long id, int version, CancellationToken ct) =>
        await db.Versions.AsNoTracking().Where(v => v.DesignId == id && v.Version == version).Select(v => v.ContentJson).FirstOrDefaultAsync(ct)
        ?? throw PrintDesignException.NotFound();

    public static DesignSummary Summary(PrintDesign d) => new(
        d.Id, d.DocumentType, d.NameAr, d.NameEn, d.Status, d.PublishedVersion, d.DraftJson is not null,
        d.CopiedFromGlobalId, DateTime.SpecifyKind(d.UpdatedAt, DateTimeKind.Utc), d.Revision, d.Paper);

    private DateTime Now => clock.GetUtcNow().UtcDateTime;

    private async Task<PrintDesign> FindAsync(long id, CancellationToken ct, int? revision = null)
    {
        var design = await db.Designs.FirstOrDefaultAsync(d => d.Id == id, ct) ?? throw PrintDesignException.NotFound();
        if (revision is not null && design.Revision != revision) throw PrintDesignException.Conflict();
        return design;
    }

    private async Task<DesignSummary> SaveAsync(PrintDesign design, CancellationToken ct)
    {
        design.Revision++;
        design.UpdatedAt = Now;
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateConcurrencyException) { throw PrintDesignException.Conflict(); }
        return Summary(design);
    }

    private static string Checked(string nameAr, string nameEn, JsonObject content, string documentType, DesignScope scope)
    {
        if (string.IsNullOrWhiteSpace(nameAr) || nameAr.Trim().Length > 150) throw PrintDesignException.Invalid("nameAr: is required, up to 150 letters");
        if (string.IsNullOrWhiteSpace(nameEn) || nameEn.Trim().Length > 150) throw PrintDesignException.Invalid("nameEn: is required, up to 150 letters");
        var json = content.ToJsonString();
        DesignValidator.EnsureValid(json, documentType, scope);
        return json;
    }
}
