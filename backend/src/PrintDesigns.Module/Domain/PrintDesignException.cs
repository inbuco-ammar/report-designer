namespace PrintDesigns.Domain;

/// <summary>An expected failure, returned to the caller as problem details with a stable code.</summary>
public sealed class PrintDesignException(int status, string code, IReadOnlyList<string>? details = null) : Exception(code)
{
    public int Status { get; } = status;
    public string Code { get; } = code;
    public IReadOnlyList<string> Details { get; } = details ?? [];

    public static PrintDesignException NotFound() => new(404, "NOT_FOUND");
    public static PrintDesignException Conflict(string code = "CONCURRENCY_CONFLICT") => new(409, code);
    public static PrintDesignException Invalid(params IReadOnlyList<string> details) => new(400, "VALIDATION_FAILED", details);
}
