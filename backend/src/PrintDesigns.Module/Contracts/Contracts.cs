using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;

namespace PrintDesigns.Contracts;

/// <summary>Everything the module needs from the application that hosts it.</summary>
public interface ITenantContext
{
    /// <summary>Schema of the signed-in tenant, taken from the session and never from the request.</summary>
    string SchemaName { get; }
}

/// <summary>Connects the module to the host's databases. The main project plugs in its own Oracle connections here.</summary>
public interface IPrintDesignsDatabase
{
    void ConfigurePlatform(DbContextOptionsBuilder options);
    void ConfigureTenant(DbContextOptionsBuilder options, string schemaName);
    ISqlDialect Dialect { get; }
}

/// <summary>Company details and look of the signed-in tenant. Fills the <c>brand.*</c> fields.</summary>
public interface IBrandingProvider
{
    Task<Brand> GetAsync(CancellationToken ct);
}

public sealed record Brand(
    string NameAr,
    string NameEn,
    string PrimaryColor,
    string? LogoDataUrl,
    string? AddressAr,
    string? AddressEn,
    string? TaxNumber,
    string? Phone);

/// <summary>A module implements this once for each kind of document it wants to make printable.</summary>
public interface IPrintableDocumentSource
{
    // Creating the source and reading these must work with no tenant: the platform admin designs with them.
    // Open the tenant's database only inside ListAsync and GetAsync.
    string DocumentType { get; }
    string NameAr { get; }
    string NameEn { get; }
    IReadOnlyList<FieldDefinition> Fields { get; }

    /// <summary>Made-up data with the same shape as real data, for designing and previewing.</summary>
    JsonObject SampleData { get; }

    Task<IReadOnlyList<DocumentSummary>> ListAsync(CancellationToken ct);

    /// <summary>Returns null when the document does not exist in the current tenant.</summary>
    Task<DocumentData?> GetAsync(long documentId, CancellationToken ct);
}

public sealed record DocumentSummary(long Id, string Number, DateOnly Date, string PartyAr, string PartyEn, decimal Total, string Currency);

public sealed record DocumentData(string Number, JsonObject Data);

public enum FieldType { Text, Number, Currency, Date, Percent, List }

public sealed record FieldDefinition(
    string Path,
    FieldType Type,
    string LabelAr,
    string LabelEn,
    IReadOnlyList<FieldDefinition>? Children = null);

public interface IPdfRenderer
{
    /// <param name="payload">Object with <c>design</c> and <c>data</c>.</param>
    Task<byte[]> RenderAsync(JsonObject payload, CancellationToken ct);
}
