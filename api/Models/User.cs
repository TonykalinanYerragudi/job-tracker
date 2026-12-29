using System.ComponentModel.DataAnnotations;

namespace JobTracker.Api.Models;

// One person who signed in with Microsoft Entra External ID.
// The row is created on that person's first API request (see Auth/UserProvisioner.cs).
public class User
{
    public int Id { get; set; }

    // The token's "oid" claim: the person's object ID in the Entra tenant. It never changes,
    // even if they change their email, so this (not Email) is how we recognise them. Unique.
    [Required, MaxLength(100)]
    public string ExternalId { get; set; } = string.Empty;

    // Optional: the token may not carry these, depending on how the user flow is set up.
    [MaxLength(320)]
    public string? Email { get; set; }

    [MaxLength(200)]
    public string? DisplayName { get; set; }

    // Always stored in UTC.
    public DateTime CreatedAt { get; set; }
}
