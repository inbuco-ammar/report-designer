using System.Globalization;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using PrintDesigns.Contracts;
using PrintDesigns.Domain;
using PrintDesigns.Infrastructure;

namespace PrintDesigns.Application;

public sealed record GalleryItem(long Id, string DocumentType, string NameAr, string NameEn, int Version, DateTime UpdatedAt, JsonNode Content);

/// <param name="IsMain">This paper is printed when nobody asks for a certain one.</param>
/// <param name="IsDefault">True when the tenant has not chosen and the platform default applies.</param>
public sealed record ChoiceView(string DocumentType, string Paper, bool IsMain, string Source, long DesignId, int Version, string NameAr, string NameEn, bool IsDefault, int? NewerVersion);

public sealed record ChooseDesign(string Source, long DesignId);
public sealed record NewCustomField(string DocumentType, string Code, string LabelAr, string LabelEn, string DataType);
public sealed record ReportRow(string Source, long Id, string NameAr, string NameEn, int Version);
public sealed record ReportView(ReportRow Report, JsonNode Content);

/// <param name="Design">The design it was issued with, or the one chosen for it alone. Null when the usual design applies.</param>
public sealed record DocumentRow(DocumentSummary Document, DateTime? IssuedAt, DocumentDesignView? Design);

/// <param name="NewerVersion">Only while it can still be taken: published, and the document is not issued.</param>
public sealed record DocumentDesignView(string Paper, string Source, long DesignId, int Version, string NameAr, string NameEn, int? NewerVersion);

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

    /// <summary>For saving. The design may also go back to any of its published versions, hidden fields included.</summary>
    public async Task<DesignScope> SaveScopeAsync(string documentType, long designId, CancellationToken ct) =>
        await ScopeAsync(documentType, [.. await KnownAsync(documentType, designId, ct),
            .. await db.Versions.AsNoTracking().Where(v => v.DesignId == designId).Select(v => v.ContentJson).ToListAsync(ct)], ct);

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

    public async Task<JsonObject> RunReportAsync(string designJson, Dictionary<string, string?>? parameters, CancellationToken ct, bool export = false) =>
        await reports.RunAsync(designJson, parameters, await branding.GetAsync(ct), db, ct, export);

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
        var path = $"custom.{field.Code}";
        var drafts = await db.Designs.AsNoTracking().Where(d => d.DocumentType == field.DocumentType && d.DraftJson != null).Select(d => d.DraftJson!).ToListAsync(ct);
        var live = await (from d in db.Designs.AsNoTracking()
                          join v in db.Versions on new { d.Id, V = d.PublishedVersion } equals new { Id = v.DesignId, V = v.Version }
                          where d.DocumentType == field.DocumentType
                          select v.ContentJson).ToListAsync(ct);
        if (drafts.Concat(live).Any(json => TextFields.Mentions(json, path))) throw PrintDesignException.Conflict("FIELD_IN_USE");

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
        foreach (var source in catalog.All) result.AddRange(await ChoicesAsync(source.DocumentType, ct));
        return result;
    }

    /// <summary>The paper follows from the design, so a receipt never takes the place of the design for sheets.</summary>
    public async Task<ChoiceView> ChooseAsync(string documentType, ChooseDesign input, CancellationToken ct)
    {
        catalog.Get(documentType);
        var design = await PublishedAsync(documentType, input, ct);
        var paper = design.Paper!;
        var choice = await db.Choices.FirstOrDefaultAsync(c => c.DocumentType == documentType && c.Paper == paper, ct);
        if (choice is null)
        {
            choice = new PrintDesignChoice { DocumentType = documentType, Paper = paper, Source = input.Source };
            db.Choices.Add(choice);
        }
        choice.Source = input.Source;
        choice.DesignId = design.Id;
        choice.Version = design.PublishedVersion;
        choice.UpdatedAt = Now;
        await db.SaveChangesAsync(ct);
        return (await ChoicesAsync(documentType, ct)).First(c => c.Paper == paper);
    }

    /// <summary>Which paper is printed when nobody asks for a certain one.</summary>
    public async Task SetMainPaperAsync(string documentType, string paper, CancellationToken ct)
    {
        catalog.Get(documentType);
        PrintPaper.Checked(paper);
        var wanted = (await ChoicesAsync(documentType, ct)).FirstOrDefault(c => c.Paper == paper) ?? throw PrintDesignException.Conflict("NO_DESIGN");
        var rows = await db.Choices.Where(c => c.DocumentType == documentType).ToListAsync(ct);
        foreach (var row in rows) row.IsMain = row.Paper == paper;
        // The sheet is the main paper anyway, so a tenant that has not chosen a design for it keeps following the platform.
        if (wanted.IsDefault && paper != PrintPaper.Sheet)
            db.Choices.Add(new PrintDesignChoice
            {
                DocumentType = documentType, Paper = paper, IsMain = true, Source = wanted.Source, DesignId = wanted.DesignId, Version = wanted.Version, UpdatedAt = Now,
            });
        await db.SaveChangesAsync(ct);
    }

    /// <summary>Back to the platform's design for this paper, or to none when it has none.</summary>
    public async Task ForgetChoiceAsync(string documentType, string paper, CancellationToken ct)
    {
        PrintPaper.Checked(paper);
        await db.Choices.Where(c => c.DocumentType == documentType && c.Paper == paper).ExecuteDeleteAsync(ct);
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
                row = new PrintDocumentDesign { DocumentType = documentType, DocumentId = documentId, Paper = design.Paper!, Source = input.Source };
                db.DocumentDesigns.Add(row);
            }
            row.Paper = design.Paper!;
            row.Source = input.Source;
            row.DesignId = design.Id;
            row.Version = design.PublishedVersion;
            row.UpdatedAt = Now;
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

    /// <summary>
    /// A tenant that publishes its own design in use wants it live, so the choices follow. When the new version is for other paper,
    /// the usual design stays on the old version: otherwise an invoice for the office printer would come out as a receipt.
    /// </summary>
    public async Task FollowOwnDesignAsync(DesignSummary design, CancellationToken ct)
    {
        var now = Now;
        await db.Choices.Where(c => c.DocumentType == design.DocumentType && c.Source == DesignSource.Tenant && c.DesignId == design.Id && c.Paper == design.Paper)
            .ExecuteUpdateAsync(u => u.SetProperty(c => c.Version, design.PublishedVersion).SetProperty(c => c.UpdatedAt, now), ct);
        await db.DocumentDesigns.Where(d => d.Source == DesignSource.Tenant && d.DesignId == design.Id)
            .ExecuteUpdateAsync(u => u.SetProperty(d => d.Version, design.PublishedVersion).SetProperty(d => d.Paper, design.Paper).SetProperty(d => d.UpdatedAt, now), ct);
    }

    public async Task EnsureNotChosenAsync(long designId, CancellationToken ct)
    {
        // An issued document has its own file, so it does not need the design any more.
        if (await db.Choices.AnyAsync(c => c.Source == DesignSource.Tenant && c.DesignId == designId, ct)
            || await db.DocumentDesigns.AnyAsync(d => d.Source == DesignSource.Tenant && d.DesignId == designId
                && !db.IssuedDocuments.Any(i => i.DocumentType == d.DocumentType && i.DocumentId == d.DocumentId), ct))
            throw PrintDesignException.Conflict("DESIGN_IN_USE");
    }

    /// <summary>One for each paper that has a design: the tenant's choice, or else the first general one.</summary>
    private async Task<IReadOnlyList<ChoiceView>> ChoicesAsync(string documentType, CancellationToken ct)
    {
        var rows = await db.Choices.AsNoTracking().Where(c => c.DocumentType == documentType).ToDictionaryAsync(c => c.Paper, ct);
        var result = new List<ChoiceView>();
        foreach (var paper in PrintPaper.All)
        {
            if (!rows.TryGetValue(paper, out var row))
            {
                var first = await platform.Designs.AsNoTracking()
                    .Where(d => d.DocumentType == documentType && d.Status == DesignStatus.Published && d.Paper == paper).OrderBy(d => d.Id)
                    .Select(d => new { d.Id, d.PublishedVersion, d.NameAr, d.NameEn }).FirstOrDefaultAsync(ct);
                if (first is not null) result.Add(new(documentType, paper, false, DesignSource.Global, first.Id, first.PublishedVersion, first.NameAr, first.NameEn, true, null));
                continue;
            }
            DesignDbContext owner = row.Source == DesignSource.Global ? platform : db;
            var design = await owner.Designs.AsNoTracking().Where(d => d.Id == row.DesignId)
                .Select(d => new { d.NameAr, d.NameEn, d.Status, d.PublishedVersion, d.Paper }).FirstAsync(ct);
            var newer = design.Status == DesignStatus.Published && design.PublishedVersion > row.Version && design.Paper == paper ? design.PublishedVersion : (int?)null;
            result.Add(new(documentType, paper, row.IsMain, row.Source, row.DesignId, row.Version, design.NameAr, design.NameEn, false, newer));
        }
        // They are in the order of PrintPaper.All, so without a main one it is the sheet, if there is one.
        if (result.Count > 0 && !result.Any(c => c.IsMain)) result[0] = result[0] with { IsMain = true };
        return result;
    }

    // ---- Documents ------------------------------------------------------------------------------

    public async Task<IReadOnlyList<DocumentRow>> DocumentsAsync(string documentType, CancellationToken ct)
    {
        var documents = await catalog.Get(documentType).ListAsync(ct);
        // The first file of a document is the main one.
        var issued = (await db.IssuedDocuments.AsNoTracking().Where(i => i.DocumentType == documentType).OrderBy(i => i.Id)
            .Select(i => new { i.DocumentId, i.Paper, i.IssuedAt, i.DesignSource, i.DesignId, i.DesignVersion }).ToListAsync(ct)).DistinctBy(i => i.DocumentId).ToDictionary(i => i.DocumentId);
        var chosen = await db.DocumentDesigns.AsNoTracking().Where(d => d.DocumentType == documentType).ToDictionaryAsync(d => d.DocumentId, ct);

        var designs = new Dictionary<(string Source, long Id), (string NameAr, string NameEn, int? Live)>();
        foreach (var (source, owner) in new (string, DesignDbContext)[] { (DesignSource.Tenant, db), (DesignSource.Global, platform) })
            foreach (var d in await owner.Designs.AsNoTracking().Where(d => d.DocumentType == documentType)
                .Select(d => new { d.Id, d.NameAr, d.NameEn, d.Status, d.PublishedVersion }).ToListAsync(ct))
                designs[(source, d.Id)] = (d.NameAr, d.NameEn, d.Status == DesignStatus.Published ? d.PublishedVersion : null);

        DocumentDesignView? View(string paper, string source, long id, int version, bool open) => designs.TryGetValue((source, id), out var d)
            ? new(paper, source, id, version, d.NameAr, d.NameEn, open && d.Live > version ? d.Live : null) : null;

        return documents.Select(d => issued.TryGetValue(d.Id, out var i)
            ? new DocumentRow(d, DateTime.SpecifyKind(i.IssuedAt, DateTimeKind.Utc), View(i.Paper, i.DesignSource, i.DesignId, i.DesignVersion, false))
            : new DocumentRow(d, null, chosen.TryGetValue(d.Id, out var c) ? View(c.Paper, c.Source, c.DesignId, c.Version, true) : null)).ToList();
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
            custom[f.Code] = f.DataType switch { "NUMBER" => 123, "DATE" => "2026-01-31", _ => "ABC-123" };
        return DocumentCatalog.Compose(await branding.GetAsync(ct), catalog.Get(documentType).SampleData, custom);
    }

    /// <summary>The issued file when there is one, otherwise a preview with the document's design.</summary>
    /// <param name="paper">Null for the main paper of this document.</param>
    public async Task<byte[]> PdfAsync(string documentType, long documentId, string? paper, CancellationToken ct)
    {
        if (paper is not null) PrintPaper.Checked(paper);
        if (await IssuedPdfAsync(documentType, documentId, paper, ct) is { } issued) return issued;

        var design = await DesignOfAsync(documentType, documentId, paper, ct);
        // Issued, but never printed on this paper. The data of that moment is used, and the file is kept, so that reprints are the same here too.
        if (await db.IssuedDocuments.AsNoTracking().Where(i => i.DocumentType == documentType && i.DocumentId == documentId).OrderBy(i => i.Id)
            .Select(i => new { i.DocumentNumber, i.DataJson }).FirstOrDefaultAsync(ct) is { } first)
        {
            db.IssuedDocuments.Add(await FrozenAsync(documentType, documentId, first.DocumentNumber, first.DataJson, design, ct));
            await KeepFirstAsync(documentType, documentId, design.Paper, ct);
            return (await IssuedPdfAsync(documentType, documentId, design.Paper, ct))!;
        }
        var (_, data) = await LoadAsync(documentType, documentId, ct);
        return await pdf.RenderAsync(new JsonObject { ["design"] = JsonNode.Parse(design.Json), ["data"] = data }, ct);
    }

    /// <summary>Makes the file for the main paper, and for every other paper that the tenant chose a design for.</summary>
    public async Task IssueAsync(string documentType, long documentId, CancellationToken ct)
    {
        if (await db.IssuedDocuments.AnyAsync(i => i.DocumentType == documentType && i.DocumentId == documentId, ct)) return;
        List<DesignInUse> designs = [await DesignOfAsync(documentType, documentId, null, ct)];
        foreach (var choice in await ChoicesAsync(documentType, ct))
            if (!choice.IsDefault && choice.Paper != designs[0].Paper) designs.Add(await DesignOfAsync(documentType, documentId, choice.Paper, ct));

        var (number, data) = await LoadAsync(documentType, documentId, ct);
        var dataJson = data.ToJsonString();
        var files = new List<IssuedDocument>();
        foreach (var design in designs) files.Add(await FrozenAsync(documentType, documentId, number, dataJson, design, ct));
        // The main one gets the lowest number.
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        foreach (var file in files)
        {
            db.IssuedDocuments.Add(file);
            await KeepFirstAsync(documentType, documentId, file.Paper, ct);
        }
        await transaction.CommitAsync(ct);
    }

    private async Task<IssuedDocument> FrozenAsync(string documentType, long documentId, string number, string dataJson, DesignInUse design, CancellationToken ct) => new()
    {
        DocumentType = documentType,
        DocumentId = documentId,
        Paper = design.Paper,
        DocumentNumber = number,
        DesignSource = design.Source,
        DesignId = design.DesignId,
        DesignVersion = design.Version,
        DataJson = dataJson,
        Pdf = await pdf.RenderAsync(new JsonObject { ["design"] = JsonNode.Parse(design.Json), ["data"] = JsonNode.Parse(dataJson) }, ct),
        IssuedAt = Now,
    };

    /// <summary>Two people may do this at the same moment. The unique index keeps the first file.</summary>
    private async Task KeepFirstAsync(string documentType, long documentId, string paper, CancellationToken ct)
    {
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateException)
        {
            db.ChangeTracker.Clear();
            if (await IssuedPdfAsync(documentType, documentId, paper, ct) is null) throw;
        }
    }

    private async Task<byte[]?> IssuedPdfAsync(string documentType, long documentId, string? paper, CancellationToken ct) =>
        await db.IssuedDocuments.AsNoTracking().Where(i => i.DocumentType == documentType && i.DocumentId == documentId && (paper == null || i.Paper == paper))
            .OrderBy(i => i.Id).Select(i => i.Pdf).FirstOrDefaultAsync(ct);

    private sealed record DesignInUse(string Paper, string Source, long DesignId, int Version, string Json);

    /// <summary>The design chosen for this document, when it is for the wanted paper, or else the usual one.</summary>
    private async Task<DesignInUse> DesignOfAsync(string documentType, long documentId, string? paper, CancellationToken ct)
    {
        var own = await db.DocumentDesigns.AsNoTracking().FirstOrDefaultAsync(d => d.DocumentType == documentType && d.DocumentId == documentId, ct);
        if (own is not null && (paper is null || own.Paper == paper)) return await InUse(own.Paper, own.Source, own.DesignId, own.Version);
        var usual = (await ChoicesAsync(documentType, ct)).FirstOrDefault(c => paper is null ? c.IsMain : c.Paper == paper) ?? throw PrintDesignException.Conflict("NO_DESIGN");
        return await InUse(usual.Paper, usual.Source, usual.DesignId, usual.Version);

        async Task<DesignInUse> InUse(string on, string source, long id, int version) =>
            new(on, source, id, version, await new DesignService(source == DesignSource.Global ? platform : db, clock).VersionJsonAsync(id, version, ct));
    }

    private DateTime Now => clock.GetUtcNow().UtcDateTime;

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
