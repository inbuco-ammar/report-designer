using System.Security.Claims;
using ExampleHost;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.Extensions.FileProviders;
using PrintDesigns;
using PrintDesigns.Contracts;
using SampleInvoices;

if (args is ["--oracle-script", var target])
{
    OracleScript.Write(target);
    return;
}

var builder = WebApplication.CreateBuilder(args);
var root = builder.Environment.ContentRootPath;
var bundle = Path.GetFullPath(Path.Combine(root, builder.Configuration["Pdf:BundlePath"] ?? "../../../frontend/dist"));
var dataFolder = Path.GetFullPath(Path.Combine(root, builder.Configuration["DataFolder"] ?? "App_Data"));

builder.Services.AddProblemDetails();
builder.Services.AddHttpContextAccessor();
builder.Services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme).AddCookie(o =>
{
    o.Cookie.Name = "print-designs-example";
    o.Cookie.SameSite = SameSiteMode.Strict;
    o.Events.OnRedirectToLogin = c => { c.Response.StatusCode = 401; return Task.CompletedTask; };
    o.Events.OnRedirectToAccessDenied = c => { c.Response.StatusCode = 403; return Task.CompletedTask; };
});
builder.Services.AddAuthorizationBuilder()
    .AddPolicy("platform", p => p.RequireRole("platform"))
    .AddPolicy("tenant", p => p.RequireRole("tenant").RequireClaim(ExampleTenants.SchemaClaim));

builder.Services.AddScoped<ITenantContext, ClaimsTenantContext>();
builder.Services.AddScoped<IBrandingProvider, ExampleBranding>();
builder.Services.AddSingleton<IPrintDesignsDatabase>(new SqliteFiles(dataFolder));
builder.Services.AddPrintDesigns(builder.Configuration.GetSection("Pdf"));
builder.Services.PostConfigure<PrintDesigns.Infrastructure.PdfOptions>(o =>
{
    o.BundlePath = bundle;
    o.ProfilePath = Path.Combine(dataFolder, "pdf-browser");
});
builder.Services.AddSampleInvoices();

var app = builder.Build();

// Sign-in here is only a switch between made-up users. It must never run on a real server.
if (!app.Environment.IsDevelopment()) throw new InvalidOperationException("The example host runs only in Development.");

app.UseExceptionHandler();
app.UseAuthentication();
app.UseAuthorization();

app.MapPost("/api/example/session/{user}", async (string user, HttpContext http) =>
{
    List<Claim> claims = [new(ClaimTypes.Name, user)];
    if (user == "admin") claims.Add(new(ClaimTypes.Role, "platform"));
    else if (ExampleTenants.All.FirstOrDefault(t => t.Key == user) is { } tenant)
        claims.AddRange([new(ClaimTypes.Role, "tenant"), new(ExampleTenants.SchemaClaim, tenant.SchemaName)]);
    else return Results.NotFound();
    await http.SignInAsync(new ClaimsPrincipal(new ClaimsIdentity(claims, CookieAuthenticationDefaults.AuthenticationScheme)));
    return Results.NoContent();
});
app.MapGet("/api/example/session", (HttpContext http) =>
{
    var user = http.User.Identity?.Name;
    var tenant = ExampleTenants.All.FirstOrDefault(t => t.Key == user);
    return new
    {
        User = user,
        Tenants = ExampleTenants.All.Select(t => new { t.Key, t.SchemaName, t.Brand.NameAr, t.Brand.NameEn }),
        Current = tenant?.SchemaName,
    };
});

app.MapPrintDesigns("platform", "tenant");
app.Map("/api/{**rest}", () => Results.NotFound());

if (Directory.Exists(bundle))
{
    var files = new PhysicalFileProvider(bundle);
    app.UseDefaultFiles(new DefaultFilesOptions { FileProvider = files });
    app.UseStaticFiles(new StaticFileOptions { FileProvider = files });
    app.MapFallbackToFile("index.html", new StaticFileOptions { FileProvider = files });
}

await ExampleData.EnsureAsync(app.Services);
app.Run();

public partial class Program;
