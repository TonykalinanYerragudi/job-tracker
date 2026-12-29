namespace JobTracker.Api.Auth;

// Settings for Microsoft Entra External ID, from the "EntraExternalId" config section
// (appsettings.json, or env vars such as EntraExternalId__Authority).
// These are identifiers, not secrets: the API only checks tokens, it never signs in itself.
public class EntraExternalIdOptions
{
    public const string SectionName = "EntraExternalId";

    // Who issues the tokens. The API downloads {Authority}/.well-known/openid-configuration
    // to learn the expected issuer and the public keys that check token signatures.
    public string Authority { get; set; } = string.Empty;

    // Who the token is for: this API's application (client) ID. Tokens for other apps are refused.
    public string Audience { get; set; } = string.Empty;

    // The delegated permission the token must carry in its "scp" claim.
    public string RequiredScope { get; set; } = string.Empty;
}

public static class AuthPolicies
{
    // Signed in, has the RequiredScope, and has an "oid" claim to identify the user.
    public const string JobsReadWrite = "JobsReadWrite";
}

// Claim names as they appear in the token. Program.cs turns off ASP.NET Core's claim renaming
// (MapInboundClaims = false), so "oid" stays "oid" instead of a long schemas.microsoft.com URL.
public static class ClaimNames
{
    public const string ObjectId = "oid";
    public const string Scope = "scp";
    public const string Email = "email";
    public const string Name = "name";
}
