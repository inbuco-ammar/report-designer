using System.Net;
using System.Text.Json.Nodes;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using PrintDesigns.Contracts;
using PuppeteerSharp;

namespace PrintDesigns.Infrastructure;

public sealed class PdfOptions
{
    /// <summary>Folder with the built front end. It contains print.html and assets/.</summary>
    public string BundlePath { get; set; } = "";

    /// <summary>
    /// Chrome. Empty means look in the usual places. Not Edge: on first start it copies the history, favourites
    /// and passwords of the Windows user from their other browsers into the new profile.
    /// </summary>
    public string? BrowserPath { get; set; }

    /// <summary>The browser's own folder, reused on every start. Two running programs cannot share one.</summary>
    public string ProfilePath { get; set; } = Path.Combine(Path.GetTempPath(), "print-designs-browser");

    public int MaxParallel { get; set; } = 2;
    public int TimeoutSeconds { get; set; } = 30;
}

/// <summary>
/// Prints the same React renderer the designer uses. The page is served from disk through request
/// interception, and every other request is refused, so a design can never reach the network.
/// </summary>
public sealed class ChromiumPdfRenderer(IOptions<PdfOptions> options, ILogger<ChromiumPdfRenderer> log) : IPdfRenderer, IAsyncDisposable
{
    private const string Origin = "http://print.invalid";
    private readonly PdfOptions _options = options.Value;
    private readonly SemaphoreSlim _slots = new(options.Value.MaxParallel);
    private readonly SemaphoreSlim _launch = new(1);
    private IBrowser? _browser;

    public async Task<byte[]> RenderAsync(JsonObject payload, CancellationToken ct)
    {
        await _slots.WaitAsync(ct);
        try
        {
            var browser = await GetBrowserAsync(ct);
            await using var context = await browser.CreateBrowserContextAsync();
            await using var page = await context.NewPageAsync();
            var timeout = _options.TimeoutSeconds * 1000;
            page.DefaultTimeout = timeout;

            await page.SetRequestInterceptionAsync(true);
            page.Request += (_, e) => _ = AnswerAsync(e.Request);

            await page.EvaluateExpressionOnNewDocumentAsync($"window.__PRINT__ = {payload.ToJsonString()};");
            await page.GoToAsync($"{Origin}/print.html", timeout);
            await page.WaitForFunctionAsync("() => window.__PRINT_STATE__ !== undefined", new WaitForFunctionOptions { Timeout = timeout });

            var state = await page.EvaluateExpressionAsync<string>("window.__PRINT_STATE__");
            if (state != "ready") throw new InvalidOperationException($"The print page failed: {state}");

            return await page.PdfDataAsync(new PuppeteerSharp.PdfOptions { PreferCSSPageSize = true, PrintBackground = true });
        }
        finally { _slots.Release(); }
    }

    private async Task AnswerAsync(IRequest request)
    {
        try
        {
            if (request.Url.StartsWith("data:", StringComparison.Ordinal) || request.Url.StartsWith("blob:", StringComparison.Ordinal))
            {
                await request.ContinueAsync();
                return;
            }

            var file = Resolve(request.Url);
            if (file is null) { await request.AbortAsync(); return; }

            await request.RespondAsync(new ResponseData
            {
                Status = HttpStatusCode.OK,
                ContentType = Path.GetExtension(file) switch
                {
                    ".html" => "text/html; charset=utf-8",
                    ".js" => "text/javascript; charset=utf-8",
                    ".css" => "text/css; charset=utf-8",
                    ".woff2" => "font/woff2",
                    _ => "application/octet-stream",
                },
                BodyData = await File.ReadAllBytesAsync(file),
            });
        }
        catch (Exception ex) { log.LogWarning(ex, "Could not answer a print page request"); }
    }

    private string? Resolve(string url)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) || uri.GetLeftPart(UriPartial.Authority) != Origin) return null;
        var path = Uri.UnescapeDataString(uri.AbsolutePath);
        if (path != "/print.html" && !path.StartsWith("/assets/", StringComparison.Ordinal)) return null;

        var root = Path.GetFullPath(_options.BundlePath);
        var full = Path.GetFullPath(Path.Combine(root, path.TrimStart('/')));
        return full.StartsWith(root + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase) && File.Exists(full) ? full : null;
    }

    private async Task<IBrowser> GetBrowserAsync(CancellationToken ct)
    {
        if (_browser is { IsConnected: true } ready) return ready;
        await _launch.WaitAsync(ct);
        try
        {
            if (_browser is { IsConnected: true } raced) return raced;
            if (!File.Exists(Path.Combine(_options.BundlePath, "print.html")))
                throw new InvalidOperationException("The front end is not built. Run 'npm run build' in the frontend folder.");
            if (_browser is not null) await _browser.DisposeAsync();
            _browser = await Puppeteer.LaunchAsync(new LaunchOptions
            {
                Headless = true,
                // No local port: other programs on the server cannot reach the browser, and no firewall rule can stop it.
                Pipe = true,
                ExecutablePath = FindBrowser(),
                UserDataDir = Path.GetFullPath(_options.ProfilePath),
                Args = ["--disable-extensions", "--no-first-run", "--disable-background-networking"],
            });
            return _browser;
        }
        finally { _launch.Release(); }
    }

    private string FindBrowser()
    {
        if (!string.IsNullOrWhiteSpace(_options.BrowserPath)) return _options.BrowserPath;
        string[] roots = [
            Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),
            Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),
        ];
        return roots.Select(r => Path.Combine(r, @"Google\Chrome\Application\chrome.exe")).FirstOrDefault(File.Exists)
            ?? throw new InvalidOperationException("Chrome was not found. Install it or set Pdf:BrowserPath.");
    }

    public async ValueTask DisposeAsync()
    {
        if (_browser is not null) await _browser.DisposeAsync();
    }
}
