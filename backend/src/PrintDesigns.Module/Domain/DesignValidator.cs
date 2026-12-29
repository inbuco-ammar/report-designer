using System.Text.Json;
using System.Text.RegularExpressions;
using PrintDesigns.Contracts;

namespace PrintDesigns.Domain;

/// <summary>
/// Server-side check of a design. The browser checks too, but only this one can be trusted.
/// Unknown blocks, unknown fields and anything outside the limits are refused.
/// </summary>
public static partial class DesignValidator
{
    public const int MaxBytes = 1_000_000;
    private const int MaxBlocks = 200;
    private const int MaxImageChars = 400_000;

    private static readonly HashSet<string> Formats = ["text", "number", "currency", "date", "percent"];
    private static readonly HashSet<string> Operators = ["exists", "eq", "ne", "gt", "lt"];
    private static readonly HashSet<string> Aligns = ["start", "center", "end"];
    private static readonly HashSet<string> Charts = ["bar", "hbar", "stacked", "line", "area", "pie", "donut"];
    private static readonly HashSet<string> TotalKinds = ["NONE", "SUM", "AVG", "MIN", "MAX", "COUNT"];

    [GeneratedRegex("^#[0-9a-fA-F]{6}$")]
    private static partial Regex HexColor();

    [GeneratedRegex("^data:image/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$")]
    private static partial Regex ImageData();

    public static void EnsureValid(string json, string documentType, DesignScope scope)
    {
        var errors = Validate(json, documentType, scope);
        if (errors.Count > 0) throw PrintDesignException.Invalid(errors);
    }

    public static IReadOnlyList<string> Validate(string json, string documentType, DesignScope scope)
    {
        if (json.Length > MaxBytes) return ["design: too large"];

        JsonDocument document;
        try { document = JsonDocument.Parse(json, new JsonDocumentOptions { MaxDepth = 24 }); }
        catch (JsonException) { return ["design: not valid JSON"]; }

        using (document)
        {
            var root = document.RootElement;
            if (root.ValueKind != JsonValueKind.Object) return ["design: must be an object"];

            var errors = new List<string>();
            void Add(string at, string message) { if (errors.Count < 20) errors.Add($"{at}: {message}"); }
            var own = ReportDefinition.Check(root, documentType, scope, Add);
            // The design's own lists come first, because a calculated field extends a ready-made list.
            var run = new Run([.. own, .. scope.Fields], errors);

            if (!root.TryGetProperty("schemaVersion", out var v) || v.ValueKind != JsonValueKind.Number || !v.TryGetInt32(out var n) || n != 1)
                run.Error("schemaVersion", "must be 1");
            if (Text(root, "documentType") != documentType)
                run.Error("documentType", "does not match the design");

            run.Flag(root, "pageLocked", "design");
            run.Page(root);
            run.Theme(root);
            foreach (var section in new[] { "header", "body", "footer" })
                run.Blocks(root, section, section, nested: false);
            if (run.BlockCount > MaxBlocks) run.Error("design", $"more than {MaxBlocks} blocks");
            return run.Errors;
        }
    }

    private static string? Text(JsonElement e, string name) =>
        e.ValueKind == JsonValueKind.Object && e.TryGetProperty(name, out var p) && p.ValueKind == JsonValueKind.String ? p.GetString() : null;

    private sealed class Run(IReadOnlyList<FieldDefinition> fields, List<string> errors)
    {
        private static readonly string[] Sides = ["top", "right", "bottom", "left"];

        /// <summary>Parts whose text size can be set for the whole document, each with its largest size.</summary>
        private static readonly Dictionary<string, double> Parts = new()
        {
            ["tableHead"] = 60, ["tableBody"] = 60, ["totals"] = 60, ["label"] = 60, ["chart"] = 24, ["kpiLabel"] = 60, ["kpiValue"] = 60, ["pageNumber"] = 14,
        };

        public List<string> Errors { get; } = errors;
        public int BlockCount { get; private set; }

        public void Error(string at, string message)
        {
            if (Errors.Count < 20) Errors.Add($"{at}: {message}");
        }

        public void Flag(JsonElement e, string name, string at)
        {
            if (e.TryGetProperty(name, out var f) && f.ValueKind is not (JsonValueKind.True or JsonValueKind.False)) Error(at, $"{name} must be true or false");
        }

        public void Page(JsonElement root)
        {
            if (!root.TryGetProperty("page", out var page) || page.ValueKind != JsonValueKind.Object) { Error("page", "is missing"); return; }
            OneOf(page, "size", "page", ["A4", "A5", "LETTER", "ROLL80", "ROLL58", "CUSTOM"]);
            OneOf(page, "orientation", "page", ["portrait", "landscape"]);
            OneOf(page, "direction", "page", ["rtl", "ltr"]);
            OneOf(page, "language", "page", ["ar", "en", "both"]);
            Range(page, "marginMm", "page", 0, 40);
            if (Text(page, "size") == "CUSTOM")
            {
                Range(page, "widthMm", "page", 30, 600);
                // Without a height the page is as long as its content.
                if (page.TryGetProperty("heightMm", out _)) Range(page, "heightMm", "page", 20, 1200);
            }
            if (page.TryGetProperty("margins", out var sides))
                foreach (var side in Sides) Range(sides, side, "page.margins", 0, 100);
            if (Errors.Count == 0) Margins(page);
            Background(page);
            Watermark(page);
        }

        /// <summary>The margins must leave room to print. The designer (model.ts, maxMargin) applies the same limits.</summary>
        private void Margins(JsonElement page)
        {
            double Number(string name) => page.GetProperty(name).GetDouble();
            (double Width, double? Height) paper = Text(page, "size") switch
            {
                "ROLL80" => (80, null),
                "ROLL58" => (58, null),
                "CUSTOM" => (Number("widthMm"), page.TryGetProperty("heightMm", out _) ? Number("heightMm") : null),
                "LETTER" => Turned(216, 279),
                "A5" => Turned(148, 210),
                _ => Turned(210, 297),
            };
            (double, double?) Turned(double w, double h) => Text(page, "orientation") == "landscape" ? (h, w) : (w, h);
            var margin = Number("marginMm");
            double Side(string name) => page.TryGetProperty("margins", out var m) ? m.GetProperty(name).GetDouble() : margin;
            var numbered = page.TryGetProperty("pageNumbers", out var n) && n.ValueKind == JsonValueKind.True;
            if (paper.Width - Side("left") - Side("right") < 20 || paper.Height - Side("top") - (numbered ? Math.Max(Side("bottom"), 10) : Side("bottom")) < 10)
                Error("page", "the margins leave no room to print");
        }

        private void Background(JsonElement page)
        {
            const string at = "page.background";
            if (!page.TryGetProperty("background", out var b)) return;
            if (b.ValueKind != JsonValueKind.Object) { Error(at, "must be an object"); return; }
            Image(b, at);
            OneOf(b, "fit", at, ["cover", "contain", "stretch"]);
            Range(b, "opacity", at, 5, 100);
            if (b.TryGetProperty("scale", out _)) Range(b, "scale", at, 10, 100);
        }

        private void Watermark(JsonElement page)
        {
            const string at = "page.watermark";
            if (!page.TryGetProperty("watermark", out var w)) return;
            if (w.ValueKind != JsonValueKind.Object) { Error(at, "must be an object"); return; }
            Label(w, "text", at, 200);
            Color(w, "color", at, allowBrand: true, required: false);
            Range(w, "opacity", at, 5, 100);
            Range(w, "angle", at, -90, 90);
            if (w.TryGetProperty("size", out _)) Range(w, "size", at, 10, 300);
            Condition(w, at);
        }

        private void Image(JsonElement e, string at)
        {
            switch (Text(e, "source"))
            {
                case "brand.logo": break;
                case "upload":
                    Picture(e, at);
                    break;
                default: Error(at, "unknown image source"); break;
            }
        }

        private void Picture(JsonElement e, string at)
        {
            var image = Text(e, "dataUrl");
            if (image is null || image.Length > MaxImageChars || !ImageData().IsMatch(image)) Error(at, "image must be a PNG or JPEG under 300 KB");
        }

        private void TextWithFields(JsonElement b, string at)
        {
            if (!b.TryGetProperty("text", out var label)) return;
            foreach (var (path, format) in new[] { "ar", "en" }.SelectMany(l => TextFields.In(Text(label, l) ?? "")).Distinct())
            {
                var field = Path(path, at, list: false);
                if (format == "words") Words(field, at);
            }
        }

        private void Words(FieldDefinition? field, string at)
        {
            if (field is not null && field.Type != FieldType.Currency) Error(at, "only an amount can be written in words");
        }

        public void Theme(JsonElement root)
        {
            if (!root.TryGetProperty("theme", out var theme) || theme.ValueKind != JsonValueKind.Object) { Error("theme", "is missing"); return; }
            Color(theme, "primary", "theme", allowBrand: true, required: true);
            Range(theme, "fontSize", "theme", 7, 18);
            Font(theme, "theme");
            if (!theme.TryGetProperty("sizes", out var sizes)) return;
            if (sizes.ValueKind != JsonValueKind.Object) { Error("theme.sizes", "must be an object"); return; }
            foreach (var part in sizes.EnumerateObject())
            {
                if (Parts.TryGetValue(part.Name, out var max)) Range(sizes, part.Name, "theme.sizes", 6, max);
                else Error("theme.sizes", "unknown part");
            }
        }

        /// <summary>The same names as FONTS in model.ts. Each one is a font file that the front end brings along.</summary>
        private void Font(JsonElement e, string at)
        {
            OptionalOneOf(e, "font", at, ["noto-sans", "cairo", "tajawal", "plex", "kufi", "naskh", "amiri"]);
            if (e.TryGetProperty("lineHeight", out _)) Range(e, "lineHeight", at, 1, 3);
        }

        private FieldDefinition? Child(FieldDefinition? list, string? path, string at)
        {
            var field = list?.Children?.FirstOrDefault(f => f.Path == path);
            if (list is not null && field is null) Error(at, $"unknown field '{path}'");
            return field;
        }

        public void Blocks(JsonElement parent, string name, string at, bool nested)
        {
            if (!parent.TryGetProperty(name, out var list) || list.ValueKind != JsonValueKind.Array) { Error(at, "must be a list"); return; }
            var i = 0;
            foreach (var block in list.EnumerateArray()) Block(block, $"{at}[{i++}]", nested);
        }

        private void Block(JsonElement b, string at, bool nested)
        {
            BlockCount++;
            if (b.ValueKind != JsonValueKind.Object) { Error(at, "must be an object"); return; }
            if (string.IsNullOrEmpty(Text(b, "id"))) Error(at, "id is missing");
            Flag(b, "locked", at);
            Style(b, at);
            Condition(b, at);
            if (Text(b, "type") is "table" or "pivot" or "totals") Look(b, at);

            switch (Text(b, "type"))
            {
                case "text":
                    Label(b, "text", at, 2000);
                    TextWithFields(b, at);
                    break;
                case "field":
                    var field = Path(Text(b, "path"), at, list: false);
                    if (b.TryGetProperty("label", out _)) Label(b, "label", at, 200);
                    if (Text(b, "format") == "words") Words(field, at);
                    else Format(b, at);
                    break;
                case "image":
                    Range(b, "heightMm", at, 5, 120);
                    Image(b, at);
                    break;
                case "table": Table(b, at); break;
                case "totals": Totals(b, at); break;
                case "columns":
                    if (nested) { Error(at, "columns cannot be placed inside columns"); break; }
                    if (!b.TryGetProperty("columns", out var cols) || cols.ValueKind != JsonValueKind.Array || cols.GetArrayLength() is < 2 or > 3)
                    { Error(at, "needs 2 or 3 columns"); break; }
                    var c = 0;
                    foreach (var col in cols.EnumerateArray())
                    {
                        var here = $"{at}.columns[{c++}]";
                        if (col.ValueKind != JsonValueKind.Object) { Error(here, "must be an object"); continue; }
                        Range(col, "weight", here, 1, 12);
                        Blocks(col, "blocks", here, nested: true);
                    }
                    break;
                case "free": Free(b, at, nested); break;
                case "chart": Chart(b, at); break;
                case "kpi":
                    Child(Path(Text(b, "path"), at, list: true), Text(b, "value"), at);
                    OneOf(b, "agg", at, ["SUM", "AVG", "MIN", "MAX", "COUNT"]);
                    Label(b, "label", at, 200);
                    Format(b, at);
                    break;
                case "pivot":
                    var data = Path(Text(b, "path"), at, list: true);
                    foreach (var part in new[] { "row", "column", "value" }) Child(data, Text(b, part), $"{at}.{part}");
                    OneOf(b, "agg", at, ["SUM", "AVG", "MIN", "MAX", "COUNT"]);
                    Label(b, "label", at, 200);
                    Format(b, at);
                    break;
                case "spacer": Range(b, "heightMm", at, 1, 100); break;
                case "qr":
                    Path(Text(b, "path"), at, list: false);
                    Range(b, "sizeMm", at, 10, 80);
                    break;
                case "barcode":
                    Path(Text(b, "path"), at, list: false);
                    OneOf(b, "kind", at, ["code128", "ean13"]);
                    Range(b, "heightMm", at, 5, 60);
                    Range(b, "barMm", at, 0.15, 1);
                    Flag(b, "showValue", at);
                    break;
                case "shape":
                    OneOf(b, "shape", at, ["rect", "ellipse", "vline"]);
                    Range(b, "heightMm", at, 2, 250);
                    Color(b, "fill", at, allowBrand: true, required: false);
                    if (Text(b, "line") != "none") Color(b, "line", at, allowBrand: true, required: false);
                    OptionalOneOf(b, "lineStyle", at, ["solid", "dashed", "dotted"]);
                    if (b.TryGetProperty("lineMm", out _)) Range(b, "lineMm", at, 0.1, 5);
                    if (b.TryGetProperty("radiusMm", out _)) Range(b, "radiusMm", at, 0, 50);
                    break;
                case "signature":
                    OneOf(b, "shape", at, ["line", "circle", "box"]);
                    Label(b, "label", at, 200);
                    Range(b, "heightMm", at, 5, 80);
                    if (b.TryGetProperty("dataUrl", out _)) Picture(b, at);
                    break;
                case "pen":
                    Range(b, "perRow", at, 1, 4);
                    Range(b, "rowMm", at, 6, 40);
                    OptionalOneOf(b, "lineStyle", at, ["solid", "dashed", "dotted"]);
                    if (!b.TryGetProperty("items", out var items) || items.ValueKind != JsonValueKind.Array || items.GetArrayLength() is < 1 or > 12)
                    { Error(at, "needs 1 to 12 lines"); break; }
                    var n = 0;
                    foreach (var item in items.EnumerateArray())
                    {
                        var here = $"{at}.items[{n++}]";
                        if (item.ValueKind != JsonValueKind.Object) Error(here, "must be an object");
                        else Label(item, "label", here, 200);
                    }
                    break;
                case "line": break;
                case "pageBreak":
                    if (nested || !at.StartsWith("body", StringComparison.Ordinal)) Error(at, "a page break belongs directly in the body");
                    break;
                default: Error(at, "unknown block type"); break;
            }
        }

        private void Table(JsonElement b, string at)
        {
            var list = Path(Text(b, "path"), at, list: true);
            if (!b.TryGetProperty("columns", out var cols) || cols.ValueKind != JsonValueKind.Array || cols.GetArrayLength() is < 1 or > 12)
            { Error(at, "needs 1 to 12 columns"); return; }
            var i = 0;
            foreach (var col in cols.EnumerateArray())
            {
                var here = $"{at}.columns[{i++}]";
                if (col.ValueKind != JsonValueKind.Object) { Error(here, "must be an object"); continue; }
                var path = Text(col, "path");
                if (path != "#" && list is not null && list.Children?.Any(f => f.Path == path) != true) Error(here, $"unknown field '{path}'");
                Label(col, "label", here, 200);
                Range(col, "weight", here, 1, 100);
                Format(col, here);
                OptionalOneOf(col, "align", here, Aligns);
                OptionalOneOf(col, "total", here, TotalKinds);
            }

            if (b.TryGetProperty("groupBy", out var groups))
            {
                if (groups.ValueKind != JsonValueKind.Array || groups.GetArrayLength() > 3) Error(at, "at most 3 group levels");
                else foreach (var g in groups.EnumerateArray()) Child(list, g.ValueKind == JsonValueKind.String ? g.GetString() : null, $"{at}.groupBy");
            }
            if (b.TryGetProperty("rules", out var rules))
            {
                if (rules.ValueKind != JsonValueKind.Array || rules.GetArrayLength() > 10) { Error(at, "at most 10 colour rules"); return; }
                foreach (var rule in rules.EnumerateArray())
                {
                    var here = $"{at}.rules";
                    if (rule.ValueKind != JsonValueKind.Object) { Error(here, "must be an object"); continue; }
                    Child(list, Text(rule, "path"), here);
                    if (Text(rule, "op") is not { } op || !Operators.Contains(op)) Error(here, "unknown operator");
                    if ((Text(rule, "value")?.Length ?? 0) > 200) Error(here, "value is too long");
                    OneOf(rule, "target", here, ["row", "cell"]);
                    Color(rule, "color", here, allowBrand: false, required: false);
                    Color(rule, "background", here, allowBrand: false, required: false);
                }
            }
        }

        private void Free(JsonElement b, string at, bool nested)
        {
            if (nested) { Error(at, "a free area cannot be placed inside another block"); return; }
            Range(b, "heightMm", at, 5, 280);
            if (!b.TryGetProperty("items", out var items) || items.ValueKind != JsonValueKind.Array) { Error(at, "items must be a list"); return; }
            var i = 0;
            foreach (var item in items.EnumerateArray())
            {
                var here = $"{at}.items[{i++}]";
                if (item.ValueKind != JsonValueKind.Object || !item.TryGetProperty("block", out var inner)) { Error(here, "must hold a block"); continue; }
                Range(item, "x", here, 0, 300);
                Range(item, "y", here, 0, 280);
                Range(item, "w", here, 2, 300);
                Range(item, "h", here, 1, 280);
                Block(inner, here, nested: true);
            }
        }

        private void Chart(JsonElement b, string at)
        {
            var list = Path(Text(b, "path"), at, list: true);
            OneOf(b, "chart", at, Charts);
            Child(list, Text(b, "category"), $"{at}.category");
            Range(b, "heightMm", at, 20, 250);
            Label(b, "title", at, 200);
            Format(b, at);
            if (!b.TryGetProperty("series", out var series) || series.ValueKind != JsonValueKind.Array || series.GetArrayLength() is < 1 or > 8)
            { Error(at, "needs 1 to 8 series"); return; }
            foreach (var s in series.EnumerateArray())
            {
                if (s.ValueKind != JsonValueKind.Object) { Error(at, "series must be objects"); continue; }
                var field = Child(list, Text(s, "path"), $"{at}.series");
                if (field is not null && !ReportDefinition.IsNumeric(field.Type)) Error($"{at}.series", "must be a number");
                Label(s, "label", $"{at}.series", 200);
                Color(s, "color", $"{at}.series", allowBrand: true, required: false);
            }
        }

        private void Totals(JsonElement b, string at)
        {
            if (!b.TryGetProperty("rows", out var rows) || rows.ValueKind != JsonValueKind.Array || rows.GetArrayLength() is < 1 or > 12)
            { Error(at, "needs 1 to 12 rows"); return; }
            var i = 0;
            foreach (var row in rows.EnumerateArray())
            {
                var here = $"{at}.rows[{i++}]";
                if (row.ValueKind != JsonValueKind.Object) { Error(here, "must be an object"); continue; }
                Path(Text(row, "path"), here, list: false);
                Label(row, "label", here, 200);
                Format(row, here);
            }
        }

        private FieldDefinition? Path(string? path, string at, bool list)
        {
            var field = fields.FirstOrDefault(f => f.Path == path && (f.Type == FieldType.List) == list);
            if (field is null) Error(at, $"unknown field '{path}'");
            return field;
        }

        private void Condition(JsonElement b, string at)
        {
            if (!b.TryGetProperty("visibleWhen", out var c) || c.ValueKind == JsonValueKind.Null) return;
            if (c.ValueKind != JsonValueKind.Object) { Error(at, "condition must be an object"); return; }
            Path(Text(c, "path"), $"{at}.visibleWhen", list: false);
            var op = Text(c, "op");
            if (op is null || !Operators.Contains(op)) Error($"{at}.visibleWhen", "unknown operator");
            if (c.TryGetProperty("value", out var v) && (v.ValueKind != JsonValueKind.String || v.GetString()!.Length > 200))
                Error($"{at}.visibleWhen", "value must be a short text");
        }

        private void Style(JsonElement b, string at)
        {
            if (!b.TryGetProperty("style", out var s)) return;
            if (s.ValueKind != JsonValueKind.Object) { Error(at, "style must be an object"); return; }
            Font(s, at);
            foreach (var name in new[] { "size", "headSize", "labelSize", "valueSize" })
                if (s.TryGetProperty(name, out _)) Range(s, name, at, 6, 60);
            OptionalOneOf(s, "align", at, Aligns);
            Color(s, "color", at, allowBrand: true, required: false);
            Color(s, "background", at, allowBrand: true, required: false);
            Color(s, "borderColor", at, allowBrand: true, required: false);
            if (s.TryGetProperty("paddingMm", out _)) Range(s, "paddingMm", at, 0, 20);
        }

        private void Look(JsonElement b, string at)
        {
            if (!b.TryGetProperty("look", out var l)) return;
            at += ".look";
            if (l.ValueKind != JsonValueKind.Object) { Error(at, "must be an object"); return; }
            if (Text(l, "headBackground") != "none") Color(l, "headBackground", at, allowBrand: true, required: false);
            foreach (var name in new[] { "headColor", "stripeColor", "lineColor" }) Color(l, name, at, allowBrand: true, required: false);
            OptionalOneOf(l, "lines", at, ["rows", "grid", "outline", "none"]);
            OptionalOneOf(l, "lineStyle", at, ["solid", "dashed", "dotted"]);
            if (l.TryGetProperty("lineMm", out _)) Range(l, "lineMm", at, 0.1, 2);
            if (l.TryGetProperty("rowMm", out _)) Range(l, "rowMm", at, 4, 40);
        }

        private void Label(JsonElement e, string name, string at, int max)
        {
            if (!e.TryGetProperty(name, out var l) || l.ValueKind != JsonValueKind.Object || Text(l, "ar") is not { } ar || Text(l, "en") is not { } en)
            { Error(at, $"{name} needs Arabic and English text"); return; }
            if (ar.Length > max || en.Length > max) Error(at, $"{name} is too long");
        }

        private void Format(JsonElement e, string at)
        {
            if (Text(e, "format") is not { } f || !Formats.Contains(f)) Error(at, "unknown format");
        }

        private void Color(JsonElement e, string name, string at, bool allowBrand, bool required)
        {
            if (!e.TryGetProperty(name, out _)) { if (required) Error(at, $"{name} is missing"); return; }
            var value = Text(e, name);
            if (value is null || !(allowBrand && value == "brand") && !HexColor().IsMatch(value)) Error(at, $"{name} is not a colour");
        }

        private void Range(JsonElement e, string name, string at, double min, double max)
        {
            if (e.ValueKind != JsonValueKind.Object || !e.TryGetProperty(name, out var p) || p.ValueKind != JsonValueKind.Number || p.GetDouble() is var d && (d < min || d > max))
                Error(at, $"{name} must be between {min} and {max}");
        }

        private void OneOf(JsonElement e, string name, string at, IReadOnlyCollection<string> allowed)
        {
            if (Text(e, name) is not { } v || !allowed.Contains(v)) Error(at, $"{name} must be one of {string.Join(", ", allowed)}");
        }

        private void OptionalOneOf(JsonElement e, string name, string at, IReadOnlyCollection<string> allowed)
        {
            if (e.TryGetProperty(name, out _)) OneOf(e, name, at, allowed);
        }
    }
}
