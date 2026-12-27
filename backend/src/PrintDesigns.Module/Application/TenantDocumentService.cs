using System.Globalization;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using PrintDesigns.Contracts;
using PrintDesigns.Domain;
using PrintDesigns.Infrastructure;

namespace PrintDesigns.Application;

public sealed record GalleryItem(long Id, string DocumentType, string NameAr, string NameEn, int Version, DateTime UpdatedAt, JsonNode Content);

/// <param name="IsDefault">True when the tenant has not chosen and the platform default applies.</param>
public sealed record ChoiceView(string DocumentType, string Source, long DesignId, int Version, string NameAr, string NameEn, bool IsDefault, int? NewerVersion);

public sealed record ChooseDesign(string Source, long DesignId);
public sealed record NewCustomField(string DocumentType, string Code, string LabelAr, string LabelEn, string DataType);
public sealed record ReportRow(string Source, long Id, string NameAr, string NameEn, int Version);
public sealed record ReportView(ReportRow Report, JsonNode Content);

/// <param name="Design">The design it was issued with, or the one chosen for it alone. Null when the usual design applies.</param>
public sealed record DocumentRow(DocumentSummary Document, DateTime? IssuedAt, DocumentDesignView? Design);

/// <param name="NewerVersion">Only while it can still be taken: published, and the document is not issued.</param>
public sealed record DocumentDesignView(string Source, long DesignId, int Version, string NameAr, string NameEn, int? NewerVersion);

/// <summary>What a tenant does with designs: choose one, add its own fields, preview and issue documents.</summary>
public sealed partial class TenantDocumentService(
    TenantDesignsDbContext db,
    PlatformDesignsDbContext platform,
    DocumentCatalog catalog,
    IBrandingProvider branding,
    IPdfRenderer pdf,
    ReportEngine reports,
    FieldAccess access,
    TimeProvider clock)
{
    [GeneratedRegex("^[a-z][a-z0-9_]{0,29}$")]
    private static partial Regex CodePattern();

    // ---- What the platform admin allows ------------------------------------------------------------

    /// <param name="designId">The tenant's design being edited. It may keep hidden fields that it already uses.</param>
    public async Task<DesignScope> ScopeAsync(string documentType, CancellationToken ct, long? designId = null) =>
        await ScopeAsync(documentType, await KnownAsync(documentType, designId, ct), ct);

    /// <param name="known">Earlier contents of the design.</param>
    public async Task<DesignScope> ScopeAsync(string documentType, IReadOnlyList<string> known, CancellationToken ct)
    {
        var full = await FullScopeAsync(documentType, ct);
        return HiddenFields.Without(full, documentType, await HiddenAsync(documentType, full, known, ct));
    }

    /// <summary>A copy of a general design must keep what the admin locked in the version it was made from.</summary>
    public async Task EnsureLocksAsync(long designId, JsonObject content, CancellationToken ct)
    {
        if (await OriginalAsync(designId, ct) is { } original) DesignLocks.EnsureKept(original, content);
    }

    private async Task<DesignScope> FullScopeAsync(string documentType, CancellationToken ct) => new(await FieldsAsync(documentType, ct), catalog.Sources);

    private async Task<List<PrintHiddenField>> HiddenAsync(string documentType, DesignScope full, IReadOnlyList<string> known, CancellationToken ct) =>
        (await access.HiddenAsync(ct))
            .Where(h => h.Scope == documentType || (documentType == ReportDefinition.DocumentType && h.Scope.StartsWith(HiddenFields.SourceScope(""), StringComparison.Ordinal)))
            .Where(h => !known.Any(json => HiddenFields.UsedIn(json, documentType, full, h))).ToList();

    /// <summary>The draft, the published version and the general design it came from, so that undo also works.</summary>
    private async Task<IReadOnlyList<string>> KnownAsync(string documentType, long? designId, CancellationToken ct)
    {
        if (designId is null) return [];
        var design = await db.Designs.AsNoTracking().FirstOrDefaultAsync(d => d.Id == designId && d.DocumentType == documentType, ct);
        if (design is null) return [];
        var known = new List<string>();
        if (design.DraftJson is not null) known.Add(design.DraftJson);
        if (design.PublishedVersion > 0) known.Add(await new DesignService(db, clock).VersionJsonAsync(design.Id, design.PublishedVersion, ct));
        if (await OriginalAsync(design.Id, ct) is { } original) known.Add(original);
        return known;
    }

    private async Task<string?> OriginalAsync(long designId, CancellationToken ct)
    {
        var from = await db.Designs.AsNoTracking().Where(d => d.Id == designId).Select(d => new { d.CopiedFromGlobalId, d.CopiedFromGlobalVersion }).FirstOrDefaultAsync(ct);
        return from is { CopiedFromGlobalId: { } id, CopiedFromGlobalVersion: { } version } ? await new DesignService(platform, clock).VersionJsonAsync(id, version, ct) : null;
    }

    // ---- Reports --------------------------------------------------------------------------------

    /// <summary>General reports from the platform run on the tenant's own data, next to the tenant's reports.</summary>
    public async Task<IReadOnlyList<ReportRow>> ReportsAsync(CancellationToken ct)
    {
        var result = new List<ReportRow>();
        foreach (var (source, owner) in new (string, DesignDbContext)[] { (DesignSource.Tenant, db), (DesignSource.Global, platform) })
            result.AddRange((await owner.Designs.AsNoTracking()
                .Where(d => d.DocumentType == ReportDefinition.DocumentType && d.Status == DesignStatus.Published).OrderBy(d => d.Id).ToListAsync(ct))
                .Select(d => new ReportRow(source, d.Id, d.NameAr, d.NameEn, d.PublishedVersion)));
        return result;
    }

    public async Task<ReportView> ReportAsync(string source, long id, CancellationToken ct)
    {
        DesignDbContext owner = source == DesignSource.Global ? platform : db;
        var design = await owner.Designs.AsNoTracking()
            .FirstOrDefaultAsync(d => d.Id == id && d.DocumentType == ReportDefinition.DocumentType && d.Status == DesignStatus.Published, ct)
            ?? throw PrintDesignException.NotFound();
        var json = await new DesignService(owner, clock).VersionJsonAsync(id, design.PublishedVersion, ct);
        return new(new(source, id, design.NameAr, design.NameEn, design.PublishedVersion), JsonNode.Parse(json)!);
    }

    public async Task<JsonObject> RunReportAsync(string designJson, Dictionary<string, string?>? parameters, CancellationToken ct) =>
        await reports.RunAsync(designJson, parameters, await branding.GetAsync(ct), db, ct);

    // ---- Fields ---------------------------------------------------------------------------------

    public async Task<IReadOnlyList<FieldDefinition>> FieldsAsync(string documentType, CancellationToken ct)
    {
        var custom = await db.CustomFields.AsNoTracking().Where(f => f.DocumentType == documentType).OrderBy(f => f.Id).ToListAsync(ct);
        return [.. catalog.Fields(documentType), .. custom.Select(f => new FieldDefinition($"custom.{f.Code}", TypeOf(f.DataType), f.LabelAr, f.LabelEn))];
    }

    public async Task<IReadOnlyList<CustomField>> CustomFieldsAsync(CancellationToken ct) =>
        await db.CustomFields.AsNoTracking().OrderBy(f => f.Id).ToListAsync(ct);

    public async Task<CustomField> AddCustomFieldAsync(NewCustomField input, CancellationToken ct)
    {
        catalog.Get(input.DocumentType);
        if (!CodePattern().IsMatch(input.Code ?? "")) throw PrintDesignException.Invalid("code: use small English letters, digits and _");
        if (string.IsNullOrWhiteSpace(input.LabelAr) || input.LabelAr.Length > 100) throw PrintDesignException.Invalid("labelAr: is required");
        if (string.IsNullOrWhiteSpace(input.LabelEn) || input.LabelEn.Length > 100) throw PrintDesignException.Invalid("labelEn: is required");
        if (input.DataType is not ("TEXT" or "NUMBER" or "DATE")) throw PrintDesignException.Invalid("dataType: unknown");
        if (await db.CustomFields.AnyAsync(f => f.DocumentType == input.DocumentType && f.Code == input.Code, ct))
            throw PrintDesignException.Conflict("CODE_IN_USE");

        var field = new CustomField
        {
            DocumentType = input.DocumentType,
            Code = input.Code!,
            LabelAr = input.LabelAr.Trim(),
            LabelEn = input.LabelEn.Trim(),
            DataType = input.DataType,
        };
        db.CustomFields.Add(field);
        await db.SaveChangesAsync(ct);
        return field;
    }

    public async Task DeleteCustomFieldAsync(long id, CancellationToken ct)
    {
        var field = await db.CustomFields.FirstOrDefaultAsync(f => f.Id == id, ct) ?? throw PrintDesignException.NotFound();
        var path = $"\"custom.{field.Code}\"";
        var drafts = await db.Designs.AsNoTracking().Where(d => d.DocumentType == field.DocumentType && d.DraftJson != null).Select(d => d.DraftJson!).ToListAsync(ct);
        var live = await (from d in db.Designs.AsNoTracking()
                          join v in db.Versions on new { d.Id, V = d.PublishedVersion } equals new { Id = v.DesignId, V = v.Version }
                          where d.DocumentType == field.DocumentType
                          select v.ContentJson).ToListAsync(ct);
        if (drafts.Concat(live).Any(json => json.Contains(path, StringComparison.Ordinal))) throw PrintDesignException.Conflict("FIELD_IN_USE");

        db.CustomFieldValues.RemoveRange(db.CustomFieldValues.Where(v => v.FieldId == id));
        db.CustomFields.Remove(field);
        await db.SaveChangesAsync(ct);
    }

    public async Task SaveCustomValuesAsync(string documentType, long documentId, Dictionary<string, string?> values, CancellationToken ct)
    {
        if (await catalog.Get(documentType).GetAsync(documentId, ct) is null) throw PrintDesignException.NotFound();
        if (await db.IssuedDocuments.AnyAsync(i => i.DocumentType == documentType && i.DocumentId == documentId, ct))
            throw PrintDesignException.Conflict("ALREADY_ISSUED");

        var fields = await db.CustomFields.AsNoTracking().Where(f => f.DocumentType == documentType).ToDictionaryAsync(f => f.Code, ct);
        foreach (var (code, raw) in values)
        {
            if (!fields.TryGetValue(code, out var field)) throw PrintDesignException.Invalid($"{code}: unknown field");
            var value = raw?.Trim();
            var row = await db.CustomFieldValues.FirstOrDefaultAsync(v => v.FieldId == field.Id && v.DocumentId == documentId, ct);
            if (string.IsNullOrEmpty(value)) { if (row is not null) db.Remove(row); continue; }
            if (value.Length > 500 || ToNode(field.DataType, value) is null) throw PrintDesignException.Invalid($"{code}: not a valid value");
            if (row is null) db.CustomFieldValues.Add(new CustomFieldValue { FieldId = field.Id, DocumentId = documentId, FieldValue = value });
            else row.FieldValue = value;
        }
        await db.SaveChangesAsync(ct);
    }

    // ---- Gallery and choice ---------------------------------------------------------------------

    public async Task<IReadOnlyList<GalleryItem>> GalleryAsync(CancellationToken ct)
    {
        var rows = await (from d in platform.Designs.AsNoTracking()
                          join v in platform.Versions on new { d.Id, V = d.PublishedVersion } equals new { Id = v.DesignId, V = v.Version }
                          where d.Status == DesignStatus.Published
                          orderby d.Id
                          select new { d, v.ContentJson, v.PublishedAt }).ToListAsync(ct);
        return rows.Select(r => new GalleryItem(r.d.Id, r.d.DocumentType, r.d.NameAr, r.d.NameEn, r.d.PublishedVersion,
            DateTime.SpecifyKind(r.PublishedAt, DateTimeKind.Utc), JsonNode.Parse(r.ContentJson)!)).ToList();
    }

    public async Task<IReadOnlyList<ChoiceView>> ChoicesAsync(CancellationToken ct)
    {
        var result = new List<ChoiceView>();
        foreach (var source in catalog.All)
            if (await ChoiceAsync(source.DocumentType, ct) is { } choice) result.Add(choice);
        return result;
    }

    public async Task<ChoiceView> ChooseAsync(string documentType, ChooseDesign input, CancellationToken ct)
    {
        catalog.Get(documentType);
        var design = await PublishedAsync(documentType, input, ct);
        var choice = await db.Choices.FirstOrDefaultAsync(c => c.DocumentType == documentType, ct);
        if (choice is null)
        {
            choice = new PrintDesignChoice { DocumentType = documentType, Source = input.Source };
            db.Choices.Add(choice);
        }
        choice.Source = input.Source;
        choice.DesignId = design.Id;
        choice.Version = design.PublishedVersion;
        choice.UpdatedAt = clock.GetUtcNow().UtcDateTime;
        await db.SaveChangesAsync(ct);
        return (await ChoiceAsync(documentType, ct))!;
    }

    /// <summary>Gives one document its own design. Null goes back to the usual design.</summary>
    public async Task ChooseForDocumentAsync(string documentType, long documentId, ChooseDesign? input, CancellationToken ct)
    {
        if (await catalog.Get(documentType).GetAsync(documentId, ct) is null) throw PrintDesignException.NotFound();
        if (await db.IssuedDocuments.AnyAsync(i => i.DocumentType == documentType && i.DocumentId == documentId, ct))
            throw PrintDesignException.Conflict("ALREADY_ISSUED");

        var row = await db.DocumentDesigns.FirstOrDefaultAsync(d => d.DocumentType == documentType && d.DocumentId == documentId, ct);
        if (input is null)
        {
            if (row is null) return;
            db.DocumentDesigns.Remove(row);
        }
        else
        {
            var design = await PublishedAsync(documentType, input, ct);
            if (row is null)
            {
                row = new PrintDocumentDesign { DocumentType = documentType, DocumentId = documentId, Source = input.Source };
                db.DocumentDesigns.Add(row);
            }
            row.Source = input.Source;
            row.DesignId = design.Id;
            row.Version = design.PublishedVersion;
            row.UpdatedAt = clock.GetUtcNow().UtcDateTime;
        }
        await db.SaveChangesAsync(ct);
    }

    private async Task<PrintDesign> PublishedAsync(string documentType, ChooseDesign input, CancellationToken ct)
    {
        DesignDbContext owner = input.Source switch
        {
            DesignSource.Global => platform,
            DesignSource.Tenant => db,
            _ => throw PrintDesignException.Invalid("source: must be GLOBAL or TENANT"),
        };
        var design = await owner.Designs.AsNoTracking().FirstOrDefaultAsync(d => d.Id == input.DesignId && d.DocumentType == documentType, ct)
            ?? throw PrintDesignException.NotFound();
        return design.Status == DesignStatus.Published ? design : throw PrintDesignException.Conflict("DESIGN_NOT_PUBLISHED");
    }

    /// <summary>A tenant that publishes its own design in use wants it live, so the choices follow.</summary>
    public async Task FollowOwnDesignAsync(DesignSummary design, CancellationToken ct)
    {
        var now = clock.GetUtcNow().UtcDateTime;
        await db.Choices.Where(c => c.DocumentType == design.DocumentType && c.Source == DesignSource.Tenant && c.DesignId == design.Id)
            .ExecuteUpdateAsync(u => u.SetProperty(c => c.Version, design.PublishedVersion).SetProperty(c => c.UpdatedAt, now), ct);
        await db.DocumentDesigns.Where(d => d.Source == DesignSource.Tenant && d.DesignId == design.Id)
            .ExecuteUpdateAsync(u => u.SetProperty(d => d.Version, design.PublishedVersion).SetProperty(d => d.UpdatedAt, now), ct);
    }

    public async Task EnsureNotChosenAsync(long designId, CancellationToken ct)
    {
        // An issued document has its own file, so it does not need the design any more.
        if (await db.Choices.AnyAsync(c => c.Source == DesignSource.Tenant && c.DesignId == designId, ct)
            || await db.DocumentDesigns.AnyAsync(d => d.Source == DesignSource.Tenant && d.DesignId == designId
                && !db.IssuedDocuments.Any(i => i.DocumentType == d.DocumentType && i.DocumentId == d.DocumentId), ct))
            throw PrintDesignException.Conflict("DESIGN_IN_USE");
    }

    private async Task<ChoiceView?> ChoiceAsync(string documentType, CancellationToken ct)
    {
        var choice = await db.Choices.AsNoTracking().FirstOrDefaultAsync(c => c.DocumentType == documentType, ct);
        if (choice is null)
        {
            var first = await platform.Designs.AsNoTracking()
                .Where(d => d.DocumentType == documentType && d.Status == DesignStatus.Published).OrderBy(d => d.Id).FirstOrDefaultAsync(ct);
            return first is null ? null
                : new(documentType, DesignSource.Global, first.Id, first.PublishedVersion, first.NameAr, first.NameEn, true, null);
        }

        DesignDbContext owner = choice.Source == DesignSource.Global ? platform : db;
        var design = await owner.Designs.AsNoTracking().FirstAsync(d => d.Id == choice.DesignId, ct);
        var newer = design.Status == DesignStatus.Published && design.PublishedVersion > choice.Version ? design.PublishedVersion : (int?)null;
        return new(documentType, choice.Source, choice.DesignId, choice.Version, design.NameAr, design.NameEn, false, newer);
    }

    // ---- Documents ------------------------------------------------------------------------------

    public async Task<IReadOnlyList<DocumentRow>> DocumentsAsync(string documentType, CancellationToken ct)
    {
        var documents = await catalog.Get(documentType).ListAsync(ct);
        var issued = await db.IssuedDocuments.AsNoTracking().Where(i => i.DocumentType == documentType)
            .Select(i => new { i.DocumentId, i.IssuedAt, i.DesignSource, i.DesignId, i.DesignVersion }).ToDictionaryAsync(i => i.DocumentId, ct);
        var chosen = await db.DocumentDesigns.AsNoTracking().Where(d => d.DocumentType == documentType).ToDictionaryAsync(d => d.DocumentId, ct);

        var designs = new Dictionary<(string Source, long Id), (string NameAr, string NameEn, int? Live)>();
        foreach (var (source, owner) in new (string, DesignDbContext)[] { (DesignSource.Tenant, db), (DesignSource.Global, platform) })
            foreach (var d in await owner.Designs.AsNoTracking().Where(d => d.DocumentType == documentType)
                .Select(d => new { d.Id, d.NameAr, d.NameEn, d.Status, d.PublishedVersion }).ToListAsync(ct))
                designs[(source, d.Id)] = (d.NameAr, d.NameEn, d.Status == DesignStatus.Published ? d.PublishedVersion : null);

        DocumentDesignView? View(string source, long id, int version, bool open) => designs.TryGetValue((source, id), out var d)
            ? new(source, id, version, d.NameAr, d.NameEn, open && d.Live > version ? d.Live : null) : null;

        return documents.Select(d => issued.TryGetValue(d.Id, out var i)
            ? new DocumentRow(d, DateTime.SpecifyKind(i.IssuedAt, DateTimeKind.Utc), View(i.DesignSource, i.DesignId, i.DesignVersion, false))
            : new DocumentRow(d, null, chosen.TryGetValue(d.Id, out var c) ? View(c.Source, c.DesignId, c.Version, true) : null)).ToList();
    }

    public async Task<JsonObject> DataAsync(string documentType, long documentId, CancellationToken ct) =>
        (await LoadAsync(documentType, documentId, ct)).Data;

    /// <summary>The same for the tenant's browser: without the values of hidden fields.</summary>
    public async Task<JsonObject> ShownDataAsync(string documentType, long documentId, long? designId, CancellationToken ct)
    {
        var data = await DataAsync(documentType, documentId, ct);
        var known = await KnownAsync(documentType, designId, ct);
        HiddenFields.Strip(data, await HiddenAsync(documentType, await FullScopeAsync(documentType, ct), known, ct));
        return data;
    }

    public async Task<JsonObject> SampleAsync(string documentType, CancellationToken ct)
    {
        if (documentType == ReportDefinition.DocumentType) return DocumentCatalog.Compose(await branding.GetAsync(ct), []);
        var custom = new JsonObject();
        foreach (var f in await db.CustomFields.AsNoTracking().Where(f => f.DocumentType == documentType).ToListAsync(ct))
            custom[f.Code] = f.DataType switch { "NUMBER" => 123, "DATE" => "2026-01-31", _ => f.LabelEn };
        return DocumentCatalog.Compose(await branding.GetAsync(ct), catalog.Get(documentType).SampleData, custom);
    }

    /// <summary>The issued file when there is one, otherwise a preview with the document's design.</summary>
    public async Task<byte[]> PdfAsync(string documentType, long documentId, CancellationToken ct)
    {
        if (await IssuedPdfAsync(documentType, documentId, ct) is { } issued) return issued;
        var (_, _, _, json) = await DesignOfAsync(documentType, documentId, ct);
        var (_, data) = await LoadAsync(documentType, documentId, ct);
        return await pdf.RenderAsync(new JsonObject { ["design"] = JsonNode.Parse(json), ["data"] = data }, ct);
    }

    public async Task IssueAsync(string documentType, long documentId, CancellationToken ct)
    {
        if (await db.IssuedDocuments.AnyAsync(i => i.DocumentType == documentType && i.DocumentId == documentId, ct)) return;
        var (source, designId, version, json) = await DesignOfAsync(documentType, documentId, ct);
        var (number, data) = await LoadAsync(documentType, documentId, ct);
        var dataJson = data.ToJsonString();
        var file = await pdf.RenderAsync(new JsonObject { ["design"] = JsonNode.Parse(json), ["data"] = data }, ct);

        db.IssuedDocuments.Add(new IssuedDocument
        {
            DocumentType = documentType,
            DocumentId = documentId,
            DocumentNumber = number,
            DesignSource = source,
            DesignId = designId,
            DesignVersion = version,
            DataJson = dataJson,
            Pdf = file,
            IssuedAt = clock.GetUtcNow().UtcDateTime,
        });
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateException)
        {
            // Two people issued it at the same moment. The unique index keeps the first file.
            db.ChangeTracker.Clear();
            if (await IssuedPdfAsync(documentType, documentId, ct) is null) throw;
        }
    }

    private async Task<byte[]?> IssuedPdfAsync(string documentType, long documentId, CancellationToken ct) =>
        await db.IssuedDocuments.AsNoTracking().Where(i => i.DocumentType == documentType && i.DocumentId == documentId).Select(i => i.Pdf).FirstOrDefaultAsync(ct);

    /// <summary>The design chosen for this document, or else the usual one.</summary>
    private async Task<(string Source, long DesignId, int Version, string Json)> DesignOfAsync(string documentType, long documentId, CancellationToken ct)
    {
        var own = await db.DocumentDesigns.AsNoTracking().FirstOrDefaultAsync(d => d.DocumentType == documentType && d.DocumentId == documentId, ct);
        var usual = own is null ? await ChoiceAsync(documentType, ct) ?? throw PrintDesignException.Conflict("NO_DESIGN") : null;
        var (source, id, version) = own is not null ? (own.Source, own.DesignId, own.Version) : (usual!.Source, usual.DesignId, usual.Version);
        DesignDbContext owner = source == DesignSource.Global ? platform : db;
        return (source, id, version, await new DesignService(owner, clock).VersionJsonAsync(id, version, ct));
    }

    private async Task<(string Number, JsonObject Data)> LoadAsync(string documentType, long documentId, CancellationToken ct)
    {
        var document = await catalog.Get(documentType).GetAsync(documentId, ct) ?? throw PrintDesignException.NotFound();
        var values = await (from v in db.CustomFieldValues.AsNoTracking()
                            join f in db.CustomFields on v.FieldId equals f.Id
                            where v.DocumentId == documentId && f.DocumentType == documentType
                            select new { f.Code, f.DataType, v.FieldValue }).ToListAsync(ct);
        var custom = new JsonObject();
        foreach (var v in values) custom[v.Code] = ToNode(v.DataType, v.FieldValue);
        return (document.Number, DocumentCatalog.Compose(await branding.GetAsync(ct), document.Data, custom));
    }

    private static FieldType TypeOf(string dataType) => dataType switch
    {
        "NUMBER" => FieldType.Number,
        "DATE" => FieldType.Date,
        _ => FieldType.Text,
    };

    private static JsonNode? ToNode(string dataType, string value) => dataType switch
    {
        "NUMBER" => decimal.TryParse(value, NumberStyles.Number, CultureInfo.InvariantCulture, out var n) ? JsonValue.Create(n) : null,
        "DATE" => DateOnly.TryParseExact(value, "yyyy-MM-dd", out var d) ? JsonValue.Create(d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)) : null,
        _ => JsonValue.Create(value),
    };
}
