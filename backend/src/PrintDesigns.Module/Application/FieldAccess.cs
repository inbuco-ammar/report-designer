using Microsoft.EntityFrameworkCore;
using PrintDesigns.Domain;
using PrintDesigns.Infrastructure;

namespace PrintDesigns.Application;

/// <param name="Scope">A document type, or <c>SOURCE:</c> and the code of a report source.</param>
public sealed record SetFieldAccess(string Scope, string Path, bool Hidden);

/// <summary>Which fields the platform admin hides from all tenants.</summary>
public sealed class FieldAccess(PlatformDesignsDbContext platform, DocumentCatalog catalog)
{
    public async Task<List<PrintHiddenField>> HiddenAsync(CancellationToken ct) =>
        await platform.HiddenFields.AsNoTracking().OrderBy(h => h.Scope).ThenBy(h => h.Path).ToListAsync(ct);

    public async Task SetAsync(SetFieldAccess input, CancellationToken ct)
    {
        var known = catalog.All.Select(s => s.DocumentType).Append(ReportDefinition.DocumentType).Contains(input.Scope);
        if (input.Path is null || !HiddenFields.Exists(input.Scope ?? "", input.Path, known ? catalog.Fields(input.Scope!) : [], catalog.Sources))
            throw PrintDesignException.Invalid($"path: unknown field '{input.Path}'");

        var row = await platform.HiddenFields.FirstOrDefaultAsync(h => h.Scope == input.Scope && h.Path == input.Path, ct);
        if (input.Hidden == row is not null) return;
        if (row is not null) platform.HiddenFields.Remove(row);
        else platform.HiddenFields.Add(new PrintHiddenField { Scope = input.Scope!, Path = input.Path });
        try { await platform.SaveChangesAsync(ct); }
        catch (DbUpdateException)
        {
            // Two admins clicked at the same moment. What counts is that the field is now as asked.
            platform.ChangeTracker.Clear();
            if (await platform.HiddenFields.AnyAsync(h => h.Scope == input.Scope && h.Path == input.Path, ct) != input.Hidden) throw;
        }
    }
}
