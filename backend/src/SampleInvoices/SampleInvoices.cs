using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PrintDesigns.Contracts;
using PrintDesigns.Infrastructure;

namespace SampleInvoices;

// Example only. In the main project the real sales module replaces this whole project
// by implementing IPrintableDocumentSource over its own invoices.

public sealed class Customer
{
    public long Id { get; set; }
    public required string NameAr { get; set; }
    public required string NameEn { get; set; }
    public string? TaxNumber { get; set; }
    public string? AddressAr { get; set; }
    public string? AddressEn { get; set; }
}

public sealed class Invoice
{
    public long Id { get; set; }
    public required string InvoiceNumber { get; set; }
    public DateOnly IssueDate { get; set; }
    public DateOnly DueDate { get; set; }
    public long CustomerId { get; set; }
    public Customer Customer { get; set; } = null!;
    public required string Currency { get; set; }
    public required string Branch { get; set; }
    public string? Notes { get; set; }
    public decimal Subtotal { get; set; }
    public decimal Discount { get; set; }
    public decimal TaxRate { get; set; }
    public decimal TaxAmount { get; set; }
    public decimal Total { get; set; }
    public List<InvoiceLine> Lines { get; set; } = [];
}

public sealed class InvoiceLine
{
    public long Id { get; set; }
    public long InvoiceId { get; set; }
    public int LineNumber { get; set; }
    public required string DescriptionAr { get; set; }
    public required string DescriptionEn { get; set; }
    public required string Category { get; set; }
    public decimal Quantity { get; set; }
    public decimal UnitPrice { get; set; }
    public decimal LineTotal { get; set; }
}

public sealed class SampleInvoicesDbContext(DbContextOptions<SampleInvoicesDbContext> options) : DbContext(options)
{
    public DbSet<Customer> Customers => Set<Customer>();
    public DbSet<Invoice> Invoices => Set<Invoice>();

    protected override void ConfigureConventions(ModelConfigurationBuilder b)
    {
        b.Properties<decimal>().HavePrecision(18, 4);
        b.Properties<string>().HaveMaxLength(500);
    }

    protected override void OnModelCreating(ModelBuilder b)
    {
        b.Entity<Customer>().ToTable("SAMPLE_CUSTOMER");
        b.Entity<Invoice>().ToTable("SAMPLE_INVOICE").HasIndex(x => x.InvoiceNumber).IsUnique();
        b.Entity<InvoiceLine>().ToTable("SAMPLE_INVOICE_LINE");
        b.UseUpperSnakeCaseColumns();
    }
}

public sealed class SalesInvoiceSource(IServiceProvider services) : IPrintableDocumentSource
{
    // Opened on use: the platform admin reads the fields and sample data without belonging to a tenant.
    private SampleInvoicesDbContext Db => services.GetRequiredService<SampleInvoicesDbContext>();

    public const string Type = "SALES_INVOICE";
    public string DocumentType => Type;
    public string NameAr => "فاتورة مبيعات";
    public string NameEn => "Sales invoice";

    public IReadOnlyList<FieldDefinition> Fields { get; } =
    [
        new("invoice.number", FieldType.Text, "رقم الفاتورة", "Invoice number"),
        new("invoice.issueDate", FieldType.Date, "تاريخ الإصدار", "Issue date"),
        new("invoice.dueDate", FieldType.Date, "تاريخ الاستحقاق", "Due date"),
        new("invoice.currency", FieldType.Text, "العملة", "Currency"),
        new("invoice.notes", FieldType.Text, "ملاحظات", "Notes"),
        new("invoice.subtotal", FieldType.Currency, "المجموع قبل الضريبة", "Subtotal"),
        new("invoice.discount", FieldType.Currency, "الخصم", "Discount"),
        new("invoice.taxRate", FieldType.Percent, "نسبة الضريبة", "Tax rate"),
        new("invoice.taxAmount", FieldType.Currency, "مبلغ الضريبة", "Tax amount"),
        new("invoice.total", FieldType.Currency, "الإجمالي", "Total"),
        new("invoice.summary", FieldType.Text, "ملخص للرمز المربع", "Summary for QR code"),
        new("customer.nameAr", FieldType.Text, "اسم العميل (عربي)", "Customer name (Arabic)"),
        new("customer.nameEn", FieldType.Text, "اسم العميل (إنجليزي)", "Customer name (English)"),
        new("customer.taxNumber", FieldType.Text, "الرقم الضريبي للعميل", "Customer tax number"),
        new("customer.addressAr", FieldType.Text, "عنوان العميل (عربي)", "Customer address (Arabic)"),
        new("customer.addressEn", FieldType.Text, "عنوان العميل (إنجليزي)", "Customer address (English)"),
        new("invoice.lines", FieldType.List, "بنود الفاتورة", "Invoice lines",
        [
            new("descriptionAr", FieldType.Text, "الوصف (عربي)", "Description (Arabic)"),
            new("descriptionEn", FieldType.Text, "الوصف (إنجليزي)", "Description (English)"),
            new("quantity", FieldType.Number, "الكمية", "Quantity"),
            new("unitPrice", FieldType.Currency, "سعر الوحدة", "Unit price"),
            new("total", FieldType.Currency, "الإجمالي", "Total"),
        ]),
    ];

    public JsonObject SampleData => ToJson(SampleInvoiceFactory.Create(
        "INV-0001", new DateOnly(2026, 1, 15),
        new Customer { NameAr = "عميل تجريبي", NameEn = "Sample Customer", TaxNumber = "111111111111111", AddressAr = "شارع العميل، المدينة", AddressEn = "Customer Street, City" },
        lines: 3, discount: 50));

    public async Task<IReadOnlyList<DocumentSummary>> ListAsync(CancellationToken ct) =>
        await Db.Invoices.AsNoTracking().OrderBy(i => i.Id)
            .Select(i => new DocumentSummary(i.Id, i.InvoiceNumber, i.IssueDate, i.Customer.NameAr, i.Customer.NameEn, i.Total, i.Currency))
            .ToListAsync(ct);

    public async Task<DocumentData?> GetAsync(long documentId, CancellationToken ct)
    {
        var invoice = await Db.Invoices.AsNoTracking().Include(i => i.Customer).Include(i => i.Lines).FirstOrDefaultAsync(i => i.Id == documentId, ct);
        return invoice is null ? null : new(invoice.InvoiceNumber, ToJson(invoice));
    }

    private static JsonObject ToJson(Invoice i) => new()
    {
        ["currency"] = i.Currency,
        ["invoice"] = new JsonObject
        {
            ["number"] = i.InvoiceNumber,
            ["issueDate"] = i.IssueDate.ToString("yyyy-MM-dd"),
            ["dueDate"] = i.DueDate.ToString("yyyy-MM-dd"),
            ["currency"] = i.Currency,
            ["notes"] = i.Notes,
            ["subtotal"] = i.Subtotal,
            ["discount"] = i.Discount,
            ["taxRate"] = i.TaxRate,
            ["taxAmount"] = i.TaxAmount,
            ["total"] = i.Total,
            ["summary"] = FormattableString.Invariant($"{i.InvoiceNumber} | {i.IssueDate:yyyy-MM-dd} | {i.Total:0.00} {i.Currency}"),
            ["lines"] = new JsonArray([.. i.Lines.OrderBy(l => l.LineNumber).Select(l => (JsonNode)new JsonObject
            {
                ["descriptionAr"] = l.DescriptionAr,
                ["descriptionEn"] = l.DescriptionEn,
                ["quantity"] = l.Quantity,
                ["unitPrice"] = l.UnitPrice,
                ["total"] = l.LineTotal,
            })]),
        },
        ["customer"] = new JsonObject
        {
            ["nameAr"] = i.Customer.NameAr,
            ["nameEn"] = i.Customer.NameEn,
            ["taxNumber"] = i.Customer.TaxNumber,
            ["addressAr"] = i.Customer.AddressAr,
            ["addressEn"] = i.Customer.AddressEn,
        },
    };
}

public static class SampleInvoiceFactory
{
    private static readonly (string Ar, string En, string Category, decimal Price)[] Items =
    [
        ("كرسي مكتب", "Office chair", "أثاث", 450m),
        ("طاولة اجتماعات", "Meeting table", "أثاث", 1850m),
        ("ورق طباعة A4", "A4 printing paper", "قرطاسية", 18.5m),
        ("حبر طابعة", "Printer ink", "قرطاسية", 210m),
        ("خدمة تركيب", "Installation service", "خدمات", 300m),
        ("شاشة 27 بوصة", "27-inch monitor", "إلكترونيات", 899m),
    ];

    public static Invoice Create(string number, DateOnly date, Customer customer, int lines, decimal discount, string branch = "الرياض", int offset = 0)
    {
        var invoice = new Invoice
        {
            InvoiceNumber = number,
            IssueDate = date,
            DueDate = date.AddDays(30),
            Customer = customer,
            Currency = "SAR",
            Branch = branch,
            Notes = discount > 0 ? "شكراً لتعاملكم معنا" : null,
            Discount = discount,
            TaxRate = 0.15m,
        };
        for (var i = 0; i < lines; i++)
        {
            var (ar, en, category, price) = Items[(i + offset) % Items.Length];
            var quantity = 1 + (i + offset) % 4;
            invoice.Lines.Add(new InvoiceLine
            {
                LineNumber = i + 1, DescriptionAr = ar, DescriptionEn = en, Category = category,
                Quantity = quantity, UnitPrice = price, LineTotal = quantity * price,
            });
        }
        invoice.Subtotal = invoice.Lines.Sum(l => l.LineTotal);
        invoice.TaxAmount = Math.Round((invoice.Subtotal - discount) * invoice.TaxRate, 2, MidpointRounding.AwayFromZero);
        invoice.Total = invoice.Subtotal - discount + invoice.TaxAmount;
        return invoice;
    }
}

public static class SampleInvoicesModule
{
    /// <summary>Views that report authors see as data sources. They join the tables, so authors never have to.</summary>
    public static readonly string[] Views =
    [
        """
        CREATE VIEW SAMPLE_SALES_V AS
        SELECT i.ISSUE_DATE, i.INVOICE_NUMBER, i.BRANCH, c.NAME_AR AS CUSTOMER_AR, c.NAME_EN AS CUSTOMER_EN,
               l.CATEGORY, l.DESCRIPTION_AR AS ITEM_AR, l.DESCRIPTION_EN AS ITEM_EN, l.QUANTITY, l.UNIT_PRICE, l.LINE_TOTAL
        FROM SAMPLE_INVOICE_LINE l
        JOIN SAMPLE_INVOICE i ON i.ID = l.INVOICE_ID
        JOIN SAMPLE_CUSTOMER c ON c.ID = i.CUSTOMER_ID
        """,
        """
        CREATE VIEW SAMPLE_INVOICE_V AS
        SELECT i.ISSUE_DATE, i.DUE_DATE, i.INVOICE_NUMBER, i.BRANCH, c.NAME_AR AS CUSTOMER_AR, c.NAME_EN AS CUSTOMER_EN,
               i.SUBTOTAL, i.DISCOUNT, i.TAX_AMOUNT, i.TOTAL
        FROM SAMPLE_INVOICE i JOIN SAMPLE_CUSTOMER c ON c.ID = i.CUSTOMER_ID
        """,
    ];

    private static readonly ReportSource[] ReportSources =
    [
        new("SALES_LINES", "SAMPLE_SALES_V", "تفاصيل المبيعات", "Sales details",
        [
            new("date", "ISSUE_DATE", FieldType.Date, "التاريخ", "Date"),
            new("invoice", "INVOICE_NUMBER", FieldType.Text, "رقم الفاتورة", "Invoice number"),
            new("branch", "BRANCH", FieldType.Text, "الفرع", "Branch"),
            new("customer_ar", "CUSTOMER_AR", FieldType.Text, "العميل (عربي)", "Customer (Arabic)"),
            new("customer_en", "CUSTOMER_EN", FieldType.Text, "العميل (إنجليزي)", "Customer (English)"),
            new("category", "CATEGORY", FieldType.Text, "الفئة", "Category"),
            new("item_ar", "ITEM_AR", FieldType.Text, "الصنف (عربي)", "Item (Arabic)"),
            new("item_en", "ITEM_EN", FieldType.Text, "الصنف (إنجليزي)", "Item (English)"),
            new("quantity", "QUANTITY", FieldType.Number, "الكمية", "Quantity"),
            new("unit_price", "UNIT_PRICE", FieldType.Currency, "سعر الوحدة", "Unit price"),
            new("total", "LINE_TOTAL", FieldType.Currency, "الإجمالي", "Total"),
        ]),
        new("INVOICES", "SAMPLE_INVOICE_V", "الفواتير", "Invoices",
        [
            new("date", "ISSUE_DATE", FieldType.Date, "تاريخ الإصدار", "Issue date"),
            new("due_date", "DUE_DATE", FieldType.Date, "تاريخ الاستحقاق", "Due date"),
            new("invoice", "INVOICE_NUMBER", FieldType.Text, "رقم الفاتورة", "Invoice number"),
            new("branch", "BRANCH", FieldType.Text, "الفرع", "Branch"),
            new("customer_ar", "CUSTOMER_AR", FieldType.Text, "العميل (عربي)", "Customer (Arabic)"),
            new("customer_en", "CUSTOMER_EN", FieldType.Text, "العميل (إنجليزي)", "Customer (English)"),
            new("subtotal", "SUBTOTAL", FieldType.Currency, "قبل الضريبة", "Subtotal"),
            new("discount", "DISCOUNT", FieldType.Currency, "الخصم", "Discount"),
            new("tax", "TAX_AMOUNT", FieldType.Currency, "الضريبة", "Tax"),
            new("total", "TOTAL", FieldType.Currency, "الإجمالي", "Total"),
        ]),
    ];

    public static IServiceCollection AddSampleInvoices(this IServiceCollection services)
    {
        services.AddDbContext<SampleInvoicesDbContext>((sp, o) =>
            sp.GetRequiredService<IPrintDesignsDatabase>().ConfigureTenant(o, sp.GetRequiredService<ITenantContext>().SchemaName));
        foreach (var source in ReportSources) services.AddSingleton(source);
        return services.AddScoped<IPrintableDocumentSource, SalesInvoiceSource>();
    }
}
