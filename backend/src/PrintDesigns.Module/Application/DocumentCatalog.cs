using System.Text.Json.Nodes;
using PrintDesigns.Contracts;
using PrintDesigns.Domain;

namespace PrintDesigns.Application;

/// <summary>All printable document types registered by the host, plus the brand fields every design can use.</summary>
public sealed class DocumentCatalog(IEnumerable<IPrintableDocumentSource> sources, IEnumerable<ReportSource> reportSources)
{
    private readonly IReadOnlyList<IPrintableDocumentSource> _sources = sources.ToList();

    public IReadOnlyList<ReportSource> Sources { get; } = reportSources.ToList();

    public static readonly IReadOnlyList<FieldDefinition> BrandFields =
    [
        new("brand.nameAr", FieldType.Text, "اسم الشركة (عربي)", "Company name (Arabic)"),
        new("brand.nameEn", FieldType.Text, "اسم الشركة (إنجليزي)", "Company name (English)"),
        new("brand.addressAr", FieldType.Text, "العنوان (عربي)", "Address (Arabic)"),
        new("brand.addressEn", FieldType.Text, "العنوان (إنجليزي)", "Address (English)"),
        new("brand.taxNumber", FieldType.Text, "الرقم الضريبي للشركة", "Company tax number"),
        new("brand.phone", FieldType.Text, "هاتف الشركة", "Company phone"),
    ];

    public static readonly Brand SampleBrand = new(
        "شركة المثال", "Example Company", "#465FFF", null,
        "شارع المثال، المدينة", "Example Street, City", "000000000000000", "000 000 0000");

    public IReadOnlyList<IPrintableDocumentSource> All => _sources;

    public IPrintableDocumentSource Get(string documentType) =>
        _sources.FirstOrDefault(s => s.DocumentType == documentType) ?? throw PrintDesignException.NotFound();

    /// <summary>A report has no fixed fields: it adds its own through datasets and parameters.</summary>
    public IReadOnlyList<FieldDefinition> Fields(string documentType) =>
        documentType == ReportDefinition.DocumentType ? BrandFields : [.. BrandFields, .. Get(documentType).Fields];

    public DesignScope Scope(string documentType) => new(Fields(documentType), Sources);

    public static JsonObject Compose(Brand brand, JsonObject data, JsonObject? custom = null)
    {
        var result = (JsonObject)data.DeepClone();
        result["brand"] = new JsonObject
        {
            ["nameAr"] = brand.NameAr,
            ["nameEn"] = brand.NameEn,
            ["primary"] = brand.PrimaryColor,
            ["logo"] = brand.LogoDataUrl,
            ["addressAr"] = brand.AddressAr,
            ["addressEn"] = brand.AddressEn,
            ["taxNumber"] = brand.TaxNumber,
            ["phone"] = brand.Phone,
        };
        result["custom"] = custom ?? [];
        return result;
    }
}
