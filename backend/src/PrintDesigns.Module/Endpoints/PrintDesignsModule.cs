using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using PrintDesigns.Application;
using PrintDesigns.Contracts;
using PrintDesigns.Domain;
using PrintDesigns.Infrastructure;

namespace PrintDesigns;

public sealed record PreviewRequest(string DocumentType, JsonObject Content, long? DocumentId, Dictionary<string, string?>? Params, long? DesignId = null);
/// <param name="Export">For an Excel file: longer lists than a page can show.</param>
public sealed record RunReport(Dictionary<string, string?>? Params, bool Export = false);

public sealed record DocumentTypeView(string DocumentType, string NameAr, string NameEn, IReadOnlyList<FieldDefinition> Fields, JsonObject Sample);

/// <summary>
/// The only two calls a host makes. The host also registers <see cref="ITenantContext"/>,
/// <see cref="IPrintDesignsDatabase"/>, <see cref="IBrandingProvider"/> and its document sources.
/// </summary>
public static class PrintDesignsModule
{
    public static IServiceCollection AddPrintDesigns(this IServiceCollection services, IConfiguration pdfOptions)
    {
        services.Configure<PdfOptions>(pdfOptions);
        services.TryAddSingleton(TimeProvider.System);
        services.TryAddSingleton<IPdfRenderer, ChromiumPdfRenderer>();
        services.AddDbContext<PlatformDesignsDbContext>((sp, o) => sp.GetRequiredService<IPrintDesignsDatabase>().ConfigurePlatform(o));
        services.AddDbContext<TenantDesignsDbContext>((sp, o) =>
            sp.GetRequiredService<IPrintDesignsDatabase>().ConfigureTenant(o, sp.GetRequiredService<ITenantContext>().SchemaName));
        services.AddScoped<DocumentCatalog>();
        services.AddScoped<FieldAccess>();
        services.AddScoped<ReportEngine>();
        services.AddScoped<TenantDocumentService>();
        services.ConfigureHttpJsonOptions(o =>
        {
            o.SerializerOptions.Converters.Add(new JsonStringEnumConverter(JsonNamingPolicy.CamelCase));
        });
        return services;
    }

    public static void MapPrintDesigns(this IEndpointRouteBuilder app, string platformPolicy, string tenantPolicy)
    {
        MapPlatform(app.MapGroup("/api/platform/v1/print-designs").RequireAuthorization(platformPolicy).AddEndpointFilter(ToProblem));
        MapTenant(app.MapGroup("/api/tenant/v1/print-designs").RequireAuthorization(tenantPolicy).AddEndpointFilter(ToProblem));
    }

    private static void MapPlatform(RouteGroupBuilder g)
    {
        g.MapGet("/document-types", (DocumentCatalog c) => c.All
            .Select(s => new DocumentTypeView(s.DocumentType, s.NameAr, s.NameEn, c.Fields(s.DocumentType), DocumentCatalog.Compose(DocumentCatalog.SampleBrand, s.SampleData)))
            .Append(ReportType(DocumentCatalog.Compose(DocumentCatalog.SampleBrand, []))));
        g.MapGet("/report-sources", (DocumentCatalog c) => Sources(c.Sources));
        g.MapGet("/hidden-fields", (FieldAccess a, CancellationToken ct) => a.HiddenAsync(ct));
        g.MapPut("/hidden-fields", async (SetFieldAccess input, FieldAccess a, CancellationToken ct) =>
        {
            await a.SetAsync(input, ct);
            return Results.NoContent();
        });
        g.MapPost("/report-data", (PreviewRequest input, DocumentCatalog c, ReportEngine engine) =>
        {
            var json = input.Content.ToJsonString();
            DesignValidator.EnsureValid(json, ReportDefinition.DocumentType, c.Scope(ReportDefinition.DocumentType));
            return engine.Sample(json);
        });

        g.MapGet("/designs", (PlatformDesignsDbContext db, TimeProvider t, CancellationToken ct) => new DesignService(db, t).ListAsync(ct));
        g.MapGet("/designs/{id:long}", (long id, PlatformDesignsDbContext db, TimeProvider t, CancellationToken ct) => new DesignService(db, t).GetAsync(id, ct));
        g.MapGet("/designs/{id:long}/versions", (long id, PlatformDesignsDbContext db, TimeProvider t, CancellationToken ct) => new DesignService(db, t).VersionsAsync(id, ct));
        g.MapGet("/designs/{id:long}/versions/{version:int}", async (long id, int version, PlatformDesignsDbContext db, TimeProvider t, CancellationToken ct) =>
            JsonNode.Parse(await new DesignService(db, t).VersionJsonAsync(id, version, ct))!);
        g.MapDelete("/designs/{id:long}", async (long id, int revision, PlatformDesignsDbContext db, TimeProvider t, CancellationToken ct) =>
        {
            await new DesignService(db, t).DeleteDraftAsync(id, revision, ct);
            return Results.NoContent();
        });
        g.MapPost("/designs/{id:long}/copy", async (long id, PlatformDesignsDbContext db, DocumentCatalog c, TimeProvider t, CancellationToken ct) =>
        {
            var service = new DesignService(db, t);
            return await service.DuplicateAsync(id, c.Scope((await service.GetAsync(id, ct)).Design.DocumentType), ct);
        });
        g.MapPost("/designs", (CreateDesign input, PlatformDesignsDbContext db, DocumentCatalog c, TimeProvider t, CancellationToken ct) =>
            new DesignService(db, t).CreateAsync(input, c.Scope(input.DocumentType), ct));
        g.MapPut("/designs/{id:long}", async (long id, SaveDraft input, PlatformDesignsDbContext db, DocumentCatalog c, TimeProvider t, CancellationToken ct) =>
        {
            var service = new DesignService(db, t);
            var type = (await service.GetAsync(id, ct)).Design.DocumentType;
            return await service.SaveDraftAsync(id, input, c.Scope(type), ct);
        });
        g.MapPost("/designs/{id:long}/publish", async (long id, ChangeDesign input, PlatformDesignsDbContext db, DocumentCatalog c, TimeProvider t, CancellationToken ct) =>
        {
            var service = new DesignService(db, t);
            var type = (await service.GetAsync(id, ct)).Design.DocumentType;
            return await service.PublishAsync(id, input.Revision, c.Scope(type), ct);
        });
        g.MapPost("/designs/{id:long}/archive", (long id, ChangeDesign input, PlatformDesignsDbContext db, TimeProvider t, CancellationToken ct) =>
            new DesignService(db, t).SetArchivedAsync(id, input.Revision, true, ct));
        g.MapPost("/designs/{id:long}/restore", (long id, ChangeDesign input, PlatformDesignsDbContext db, TimeProvider t, CancellationToken ct) =>
            new DesignService(db, t).SetArchivedAsync(id, input.Revision, false, ct));

        g.MapPost("/preview", async (PreviewRequest input, DocumentCatalog c, ReportEngine engine, IPdfRenderer pdf, CancellationToken ct) =>
        {
            var json = input.Content.ToJsonString();
            DesignValidator.EnsureValid(json, input.DocumentType, c.Scope(input.DocumentType));
            var data = input.DocumentType == ReportDefinition.DocumentType
                ? engine.Sample(json)
                : DocumentCatalog.Compose(DocumentCatalog.SampleBrand, c.Get(input.DocumentType).SampleData);
            return await PdfAsync(input.Content, data, pdf, ct);
        });
    }

    private static void MapTenant(RouteGroupBuilder g)
    {
        // With designId, these include the hidden fields that this design already uses.
        g.MapGet("/document-types", async (long? designId, DocumentCatalog c, TenantDocumentService s, CancellationToken ct) =>
        {
            var result = new List<DocumentTypeView>();
            foreach (var type in c.All)
                result.Add(new(type.DocumentType, type.NameAr, type.NameEn, (await s.ScopeAsync(type.DocumentType, ct, designId)).Fields, await s.SampleAsync(type.DocumentType, ct)));
            result.Add(ReportType(await s.SampleAsync(ReportDefinition.DocumentType, ct), (await s.ScopeAsync(ReportDefinition.DocumentType, ct, designId)).Fields));
            return result;
        });
        g.MapGet("/report-sources", async (long? designId, TenantDocumentService s, CancellationToken ct) =>
            Sources((await s.ScopeAsync(ReportDefinition.DocumentType, ct, designId)).Sources));
        g.MapPost("/report-data", async (PreviewRequest input, TenantDocumentService s, CancellationToken ct) =>
        {
            var json = input.Content.ToJsonString();
            DesignValidator.EnsureValid(json, ReportDefinition.DocumentType, await s.ScopeAsync(ReportDefinition.DocumentType, ct, input.DesignId));
            return await s.RunReportAsync(json, input.Params, ct);
        });
        g.MapGet("/reports", (TenantDocumentService s, CancellationToken ct) => s.ReportsAsync(ct));
        g.MapGet("/reports/{source}/{id:long}", (string source, long id, TenantDocumentService s, CancellationToken ct) => s.ReportAsync(source, id, ct));
        g.MapPost("/reports/{source}/{id:long}/run", async (string source, long id, RunReport input, TenantDocumentService s, CancellationToken ct) =>
            await s.RunReportAsync((await s.ReportAsync(source, id, ct)).Content.ToJsonString(), input.Params, ct, input.Export));
        g.MapPost("/reports/{source}/{id:long}/pdf", async (string source, long id, RunReport input, TenantDocumentService s, IPdfRenderer pdf, CancellationToken ct) =>
        {
            var report = await s.ReportAsync(source, id, ct);
            return await PdfAsync(report.Content.AsObject(), await s.RunReportAsync(report.Content.ToJsonString(), input.Params, ct), pdf, ct);
        });

        g.MapGet("/gallery", (TenantDocumentService s, CancellationToken ct) => s.GalleryAsync(ct));
        g.MapPost("/gallery/{id:long}/copy", async (long id, TenantDocumentService s, TenantDesignsDbContext db, TimeProvider t, CancellationToken ct) =>
        {
            var item = (await s.GalleryAsync(ct)).FirstOrDefault(x => x.Id == id) ?? throw PrintDesignException.NotFound();
            var input = new CreateDesign(item.DocumentType, DesignService.CopyName(item.NameAr, "نسخة من "), DesignService.CopyName(item.NameEn, "Copy of "), item.Content.AsObject());
            return await new DesignService(db, t).CreateAsync(input, await s.ScopeAsync(item.DocumentType, [item.Content.ToJsonString()], ct), ct, item.Id, item.Version);
        });

        g.MapGet("/choices", (TenantDocumentService s, CancellationToken ct) => s.ChoicesAsync(ct));
        g.MapPut("/choices/{documentType}", (string documentType, ChooseDesign input, TenantDocumentService s, CancellationToken ct) =>
            s.ChooseAsync(documentType, input, ct));
        g.MapPut("/choices/{documentType}/{paper}/main", async (string documentType, string paper, TenantDocumentService s, CancellationToken ct) =>
        {
            await s.SetMainPaperAsync(documentType, paper, ct);
            return Results.NoContent();
        });
        g.MapDelete("/choices/{documentType}/{paper}", async (string documentType, string paper, TenantDocumentService s, CancellationToken ct) =>
        {
            await s.ForgetChoiceAsync(documentType, paper, ct);
            return Results.NoContent();
        });

        g.MapGet("/designs", (TenantDesignsDbContext db, TimeProvider t, CancellationToken ct) => new DesignService(db, t).ListAsync(ct));
        g.MapGet("/designs/{id:long}", (long id, TenantDesignsDbContext db, TimeProvider t, CancellationToken ct) => new DesignService(db, t).GetAsync(id, ct));
        g.MapGet("/designs/{id:long}/versions", (long id, TenantDesignsDbContext db, TimeProvider t, CancellationToken ct) => new DesignService(db, t).VersionsAsync(id, ct));
        g.MapGet("/designs/{id:long}/versions/{version:int}", async (long id, int version, TenantDesignsDbContext db, TimeProvider t, CancellationToken ct) =>
            JsonNode.Parse(await new DesignService(db, t).VersionJsonAsync(id, version, ct))!);
        g.MapDelete("/designs/{id:long}", async (long id, int revision, TenantDesignsDbContext db, TimeProvider t, CancellationToken ct) =>
        {
            await new DesignService(db, t).DeleteDraftAsync(id, revision, ct);
            return Results.NoContent();
        });
        g.MapPost("/designs/{id:long}/copy", async (long id, TenantDesignsDbContext db, TenantDocumentService s, TimeProvider t, CancellationToken ct) =>
        {
            var service = new DesignService(db, t);
            return await service.DuplicateAsync(id, await s.ScopeAsync((await service.GetAsync(id, ct)).Design.DocumentType, ct, id), ct);
        });
        g.MapPost("/designs", async (CreateDesign input, TenantDesignsDbContext db, TenantDocumentService s, TimeProvider t, CancellationToken ct) =>
            await new DesignService(db, t).CreateAsync(input, await s.ScopeAsync(input.DocumentType, ct), ct));
        g.MapPut("/designs/{id:long}", async (long id, SaveDraft input, TenantDesignsDbContext db, TenantDocumentService s, TimeProvider t, CancellationToken ct) =>
        {
            var service = new DesignService(db, t);
            var type = (await service.GetAsync(id, ct)).Design.DocumentType;
            await s.EnsureLocksAsync(id, input.Content, ct);
            return await service.SaveDraftAsync(id, input, await s.SaveScopeAsync(type, id, ct), ct);
        });
        g.MapPost("/designs/{id:long}/publish", async (long id, ChangeDesign input, TenantDesignsDbContext db, TenantDocumentService s, TimeProvider t, CancellationToken ct) =>
        {
            var service = new DesignService(db, t);
            var type = (await service.GetAsync(id, ct)).Design.DocumentType;
            var published = await service.PublishAsync(id, input.Revision, await s.ScopeAsync(type, ct, id), ct);
            await s.FollowOwnDesignAsync(published, ct);
            return published;
        });
        g.MapPost("/designs/{id:long}/archive", async (long id, ChangeDesign input, TenantDesignsDbContext db, TenantDocumentService s, TimeProvider t, CancellationToken ct) =>
        {
            await s.EnsureNotChosenAsync(id, ct);
            return await new DesignService(db, t).SetArchivedAsync(id, input.Revision, true, ct);
        });
        g.MapPost("/designs/{id:long}/restore", (long id, ChangeDesign input, TenantDesignsDbContext db, TimeProvider t, CancellationToken ct) =>
            new DesignService(db, t).SetArchivedAsync(id, input.Revision, false, ct));

        g.MapPost("/preview", async (PreviewRequest input, TenantDocumentService s, IPdfRenderer pdf, CancellationToken ct) =>
        {
            var json = input.Content.ToJsonString();
            DesignValidator.EnsureValid(json, input.DocumentType, await s.ScopeAsync(input.DocumentType, ct, input.DesignId));
            var data = input.DocumentType == ReportDefinition.DocumentType ? await s.RunReportAsync(json, input.Params, ct)
                : input.DocumentId is { } id ? await s.DataAsync(input.DocumentType, id, ct)
                : await s.SampleAsync(input.DocumentType, ct);
            return await PdfAsync(input.Content, data, pdf, ct);
        });

        g.MapGet("/custom-fields", (TenantDocumentService s, CancellationToken ct) => s.CustomFieldsAsync(ct));
        g.MapPost("/custom-fields", (NewCustomField input, TenantDocumentService s, CancellationToken ct) => s.AddCustomFieldAsync(input, ct));
        g.MapDelete("/custom-fields/{id:long}", async (long id, TenantDocumentService s, CancellationToken ct) =>
        {
            await s.DeleteCustomFieldAsync(id, ct);
            return Results.NoContent();
        });

        g.MapGet("/documents/{documentType}", (string documentType, TenantDocumentService s, CancellationToken ct) => s.DocumentsAsync(documentType, ct));
        g.MapGet("/documents/{documentType}/{id:long}/data", (string documentType, long id, long? designId, TenantDocumentService s, CancellationToken ct) => s.ShownDataAsync(documentType, id, designId, ct));
        g.MapPut("/documents/{documentType}/{id:long}/design", async (string documentType, long id, ChooseDesign input, TenantDocumentService s, CancellationToken ct) =>
        {
            await s.ChooseForDocumentAsync(documentType, id, input, ct);
            return Results.NoContent();
        });
        g.MapDelete("/documents/{documentType}/{id:long}/design", async (string documentType, long id, TenantDocumentService s, CancellationToken ct) =>
        {
            await s.ChooseForDocumentAsync(documentType, id, null, ct);
            return Results.NoContent();
        });
        g.MapPut("/documents/{documentType}/{id:long}/custom-values", async (string documentType, long id, Dictionary<string, string?> values, TenantDocumentService s, CancellationToken ct) =>
        {
            await s.SaveCustomValuesAsync(documentType, id, values, ct);
            return Results.NoContent();
        });
        g.MapPost("/documents/{documentType}/{id:long}/issue", async (string documentType, long id, TenantDocumentService s, CancellationToken ct) =>
        {
            await s.IssueAsync(documentType, id, ct);
            return Results.NoContent();
        });
        g.MapGet("/documents/{documentType}/{id:long}/pdf", async (string documentType, long id, string? paper, TenantDocumentService s, CancellationToken ct) =>
            Results.File(await s.PdfAsync(documentType, id, paper, ct), "application/pdf"));
    }

    private static DocumentTypeView ReportType(JsonObject sample, IReadOnlyList<FieldDefinition>? fields = null) =>
        new(ReportDefinition.DocumentType, "تقرير", "Report", fields ?? DocumentCatalog.BrandFields, sample);

    /// <summary>Column and view names stay on the server.</summary>
    private static object Sources(IReadOnlyList<ReportSource> sources) => sources.Select(s => new
    {
        s.Code, s.NameAr, s.NameEn,
        Fields = s.Fields.Select(f => new { f.Code, f.Type, f.LabelAr, f.LabelEn }),
    });

    private static async Task<IResult> PdfAsync(JsonObject design, JsonObject data, IPdfRenderer pdf, CancellationToken ct) =>
        Results.File(await pdf.RenderAsync(new JsonObject { ["design"] = design.DeepClone(), ["data"] = data }, ct), "application/pdf");

    private static async ValueTask<object?> ToProblem(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        try { return await next(context); }
        catch (PrintDesignException ex)
        {
            return Results.Problem(statusCode: ex.Status, title: ex.Code,
                extensions: new Dictionary<string, object?> { ["code"] = ex.Code, ["details"] = ex.Details });
        }
    }
}
