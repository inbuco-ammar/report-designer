namespace PrintDesigns.Domain;

public static class DesignStatus
{
    public const string Draft = "DRAFT";
    public const string Published = "PUBLISHED";
    public const string Archived = "ARCHIVED";
}

public static class DesignSource
{
    public const string Global = "GLOBAL";
    public const string Tenant = "TENANT";
}

/// <summary>Same shape in the platform schema (general designs) and in each tenant schema (the tenant's own).</summary>
public sealed class PrintDesign
{
    public long Id { get; set; }
    public required string DocumentType { get; set; }
    public required string NameAr { get; set; }
    public required string NameEn { get; set; }
    public string Status { get; set; } = DesignStatus.Draft;

    /// <summary>Unpublished work. Null when everything is published.</summary>
    public string? DraftJson { get; set; }

    /// <summary>0 until first published.</summary>
    public int PublishedVersion { get; set; }
    /// <summary>Of the published version. See <see cref="PrintPaper"/>.</summary>
    public string? Paper { get; set; }

    public long? CopiedFromGlobalId { get; set; }
    public int? CopiedFromGlobalVersion { get; set; }
    public DateTime UpdatedAt { get; set; }

    /// <summary>Goes up on every change, so two people cannot overwrite each other unnoticed.</summary>
    public int Revision { get; set; } = 1;
}

/// <summary>A published version. Never changed after it is written.</summary>
public sealed class PrintDesignVersion
{
    public long Id { get; set; }
    public long DesignId { get; set; }
    public int Version { get; set; }
    public required string ContentJson { get; set; }
    public DateTime PublishedAt { get; set; }
}

/// <summary>The design a tenant uses for a document type on one kind of paper, pinned to one version.</summary>
public sealed class PrintDesignChoice
{
    public required string DocumentType { get; set; }
    public required string Paper { get; set; }
    /// <summary>Printed when nobody asks for a certain paper. Without one it is the sheet.</summary>
    public bool IsMain { get; set; }
    public required string Source { get; set; }
    public long DesignId { get; set; }
    public int Version { get; set; }
    public DateTime UpdatedAt { get; set; }
}

/// <summary>The design of one document, instead of the tenant's usual one. Also pinned to one version.</summary>
public sealed class PrintDocumentDesign
{
    public required string DocumentType { get; set; }
    public long DocumentId { get; set; }
    /// <summary>On other paper the document still uses the usual design.</summary>
    public required string Paper { get; set; }
    public required string Source { get; set; }
    public long DesignId { get; set; }
    public int Version { get; set; }
    public DateTime UpdatedAt { get; set; }
}

/// <summary>Only in the platform schema: a field that tenants cannot choose. See <see cref="HiddenFields"/>.</summary>
public sealed class PrintHiddenField
{
    public required string Scope { get; set; }
    public required string Path { get; set; }
}

public sealed class CustomField
{
    public long Id { get; set; }
    public required string DocumentType { get; set; }
    public required string Code { get; set; }
    public required string LabelAr { get; set; }
    public required string LabelEn { get; set; }
    public required string DataType { get; set; }
}

public sealed class CustomFieldValue
{
    public long FieldId { get; set; }
    public long DocumentId { get; set; }
    public required string FieldValue { get; set; }
}

/// <summary>The frozen result of issuing a document, one for each kind of paper. The first one is the main one. Reprints return this file.</summary>
public sealed class IssuedDocument
{
    public long Id { get; set; }
    public required string Paper { get; set; }
    public required string DocumentType { get; set; }
    public long DocumentId { get; set; }
    public required string DocumentNumber { get; set; }
    public required string DesignSource { get; set; }
    public long DesignId { get; set; }
    public int DesignVersion { get; set; }
    public required string DataJson { get; set; }
    public required byte[] Pdf { get; set; }
    public DateTime IssuedAt { get; set; }
}
