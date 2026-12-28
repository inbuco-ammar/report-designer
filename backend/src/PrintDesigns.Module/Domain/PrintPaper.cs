using System.Text.Json;

namespace PrintDesigns.Domain;

/// <summary>
/// The kinds of paper a tenant prints on. It has one usual design for each, so that the office printer and the receipt printer
/// can both print the same invoice. A design belongs to the kind that its page size says.
/// </summary>
public static class PrintPaper
{
    public const string Sheet = "SHEET";
    public const string Roll80 = "ROLL80";
    public const string Roll58 = "ROLL58";

    public static readonly IReadOnlyList<string> All = [Sheet, Roll80, Roll58];

    public static string Checked(string paper) => All.Contains(paper) ? paper : throw PrintDesignException.Invalid("paper: must be SHEET, ROLL80 or ROLL58");

    /// <summary>A custom size without a height is a roll. Its printer is the 58 mm one when it is about that narrow.</summary>
    public static string Of(string designJson)
    {
        using var json = JsonDocument.Parse(designJson);
        var page = json.RootElement.GetProperty("page");
        return page.GetProperty("size").GetString() switch
        {
            "ROLL80" => Roll80,
            "ROLL58" => Roll58,
            "CUSTOM" when !page.TryGetProperty("heightMm", out _) => page.GetProperty("widthMm").GetDouble() <= 65 ? Roll58 : Roll80,
            _ => Sheet,
        };
    }
}
