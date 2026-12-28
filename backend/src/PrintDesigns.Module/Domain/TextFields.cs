using System.Text.RegularExpressions;

namespace PrintDesigns.Domain;

/// <summary>Fields inside the text of a design, such as <c>{invoice.number}</c> or <c>{invoice.total:words}</c>. The same form as tokens.ts.</summary>
public static partial class TextFields
{
    public static readonly IReadOnlySet<string> Formats = new HashSet<string> { "text", "number", "currency", "date", "percent", "words" };

    [GeneratedRegex(@"\{([A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z0-9_]+)+)(?::([a-z]+))?\}")]
    private static partial Regex Token();

    /// <summary>Braces with an unknown format are plain text, for the renderer as well.</summary>
    public static IEnumerable<(string Path, string Format)> In(string text) =>
        Token().Matches(text).Select(m => (m.Groups[1].Value, m.Groups[2].Success ? m.Groups[2].Value : "text")).Where(t => Formats.Contains(t.Item2));

    /// <summary>True when the design uses this field, in a block of its own or inside text.</summary>
    public static bool Mentions(string json, string path) =>
        json.Contains($"\"{path}\"", StringComparison.Ordinal) || json.Contains($"{{{path}}}", StringComparison.Ordinal) || json.Contains($"{{{path}:", StringComparison.Ordinal);
}
