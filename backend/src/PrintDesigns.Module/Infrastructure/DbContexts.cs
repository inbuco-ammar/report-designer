using System.Text;
using Microsoft.EntityFrameworkCore;
using PrintDesigns.Domain;

namespace PrintDesigns.Infrastructure;

/// <summary>The design tables, which exist both in the platform schema and in every tenant schema.</summary>
public abstract class DesignDbContext(DbContextOptions options) : DbContext(options)
{
    public DbSet<PrintDesign> Designs => Set<PrintDesign>();
    public DbSet<PrintDesignVersion> Versions => Set<PrintDesignVersion>();

    protected override void OnModelCreating(ModelBuilder b)
    {
        b.Entity<PrintDesign>(e =>
        {
            e.ToTable("PRINT_DESIGN");
            e.Property(x => x.DocumentType).HasMaxLength(50);
            e.Property(x => x.NameAr).HasMaxLength(150);
            e.Property(x => x.NameEn).HasMaxLength(150);
            e.Property(x => x.Status).HasMaxLength(20);
            e.Property(x => x.Paper).HasMaxLength(10);
            // Without a length, Oracle would make this NVARCHAR2(2000). A long one becomes NCLOB.
            e.Property(x => x.DraftJson).HasMaxLength(DesignValidator.MaxBytes);
            e.Property(x => x.Revision).IsConcurrencyToken();
            e.HasIndex(x => x.DocumentType).HasDatabaseName("IX_PRINT_DESIGN_TYPE");
        });
        b.Entity<PrintDesignVersion>(e =>
        {
            e.ToTable("PRINT_DESIGN_VERSION");
            e.Property(x => x.ContentJson).HasMaxLength(DesignValidator.MaxBytes);
            e.HasOne<PrintDesign>().WithMany().HasForeignKey(x => x.DesignId).HasConstraintName("FK_PRINT_DESIGN_VERSION");
            e.HasIndex(x => new { x.DesignId, x.Version }).IsUnique().HasDatabaseName("UX_PRINT_DESIGN_VERSION");
        });
    }
}

public sealed class PlatformDesignsDbContext(DbContextOptions<PlatformDesignsDbContext> options) : DesignDbContext(options)
{
    public DbSet<PrintHiddenField> HiddenFields => Set<PrintHiddenField>();

    protected override void OnModelCreating(ModelBuilder b)
    {
        base.OnModelCreating(b);
        b.Entity<PrintHiddenField>(e =>
        {
            e.ToTable("PRINT_HIDDEN_FIELD");
            e.HasKey(x => new { x.Scope, x.Path });
            e.Property(x => x.Scope).HasMaxLength(60);
            e.Property(x => x.Path).HasMaxLength(150);
        });
        b.UseUpperSnakeCaseColumns();
    }
}

public sealed class TenantDesignsDbContext(DbContextOptions<TenantDesignsDbContext> options) : DesignDbContext(options)
{
    public DbSet<PrintDesignChoice> Choices => Set<PrintDesignChoice>();
    public DbSet<PrintDocumentDesign> DocumentDesigns => Set<PrintDocumentDesign>();
    public DbSet<CustomField> CustomFields => Set<CustomField>();
    public DbSet<CustomFieldValue> CustomFieldValues => Set<CustomFieldValue>();
    public DbSet<IssuedDocument> IssuedDocuments => Set<IssuedDocument>();

    protected override void OnModelCreating(ModelBuilder b)
    {
        base.OnModelCreating(b);
        b.Entity<PrintDesignChoice>(e =>
        {
            e.ToTable("PRINT_DESIGN_CHOICE");
            e.HasKey(x => new { x.DocumentType, x.Paper });
            e.Property(x => x.DocumentType).HasMaxLength(50);
            e.Property(x => x.Paper).HasMaxLength(10);
            e.Property(x => x.Source).HasMaxLength(20);
        });
        b.Entity<PrintDocumentDesign>(e =>
        {
            e.ToTable("PRINT_DOCUMENT_DESIGN");
            e.HasKey(x => new { x.DocumentType, x.DocumentId });
            e.Property(x => x.DocumentType).HasMaxLength(50);
            e.Property(x => x.Paper).HasMaxLength(10);
            e.Property(x => x.Source).HasMaxLength(20);
            e.HasIndex(x => new { x.Source, x.DesignId }).HasDatabaseName("IX_PRINT_DOCUMENT_DESIGN");
        });
        b.Entity<CustomField>(e =>
        {
            e.ToTable("PRINT_CUSTOM_FIELD");
            e.Property(x => x.DocumentType).HasMaxLength(50);
            e.Property(x => x.Code).HasMaxLength(30);
            e.Property(x => x.LabelAr).HasMaxLength(100);
            e.Property(x => x.LabelEn).HasMaxLength(100);
            e.Property(x => x.DataType).HasMaxLength(20);
            e.HasIndex(x => new { x.DocumentType, x.Code }).IsUnique().HasDatabaseName("UX_PRINT_CUSTOM_FIELD");
        });
        b.Entity<CustomFieldValue>(e =>
        {
            e.ToTable("PRINT_CUSTOM_FIELD_VALUE");
            e.HasKey(x => new { x.FieldId, x.DocumentId });
            e.Property(x => x.FieldValue).HasMaxLength(500);
            e.HasOne<CustomField>().WithMany().HasForeignKey(x => x.FieldId).HasConstraintName("FK_PRINT_CUSTOM_FIELD_VALUE");
        });
        b.Entity<IssuedDocument>(e =>
        {
            e.ToTable("PRINT_ISSUED_DOCUMENT");
            e.Property(x => x.DocumentType).HasMaxLength(50);
            e.Property(x => x.DocumentNumber).HasMaxLength(50);
            e.Property(x => x.Paper).HasMaxLength(10);
            e.Property(x => x.DataJson).HasMaxLength(100_000_000);
            e.Property(x => x.Pdf).HasMaxLength(100_000_000);
            e.Property(x => x.DesignSource).HasMaxLength(20);
            e.HasIndex(x => new { x.DocumentType, x.DocumentId, x.Paper }).IsUnique().HasDatabaseName("UX_PRINT_ISSUED_DOCUMENT");
        });
        b.UseUpperSnakeCaseColumns();
    }
}

public static class ModelNaming
{
    /// <summary>DocumentType becomes DOCUMENT_TYPE, so Oracle identifiers need no quotes in hand-written SQL.</summary>
    public static void UseUpperSnakeCaseColumns(this ModelBuilder b)
    {
        foreach (var entity in b.Model.GetEntityTypes())
            foreach (var property in entity.GetProperties())
                property.SetColumnName(ToUpperSnake(property.Name));
    }

    private static string ToUpperSnake(string name)
    {
        var s = new StringBuilder();
        for (var i = 0; i < name.Length; i++)
        {
            if (i > 0 && char.IsUpper(name[i])) s.Append('_');
            s.Append(char.ToUpperInvariant(name[i]));
        }
        return s.ToString();
    }
}
