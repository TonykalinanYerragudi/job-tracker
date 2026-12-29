// Microsoft Entra External ID settings, shared by every build (development, docker, production).
// These are identifiers, not secrets: they end up in the public JavaScript bundle, like in any single-page app.
// A browser app cannot keep a secret, which is why it uses PKCE instead of a client secret (see app/auth/msal.ts).
export const authSettings = {
  // The UI's app registration (a "Single-page application" platform with the redirect URIs below).
  clientId: '3119a8f5-9626-4a78-bf6a-d023aa0aac0c',
  // Where users sign in. knownAuthorities tells MSAL to trust this host (needed for ciamlogin.com).
  // The path is the tenant ID, not empty: MSAL checks that the "issuer" in the tenant's metadata
  // (https://<tenant-id>.ciamlogin.com/<tenant-id>/v2.0) belongs to this authority, and with no
  // tenant ID in the path that check fails with endpoints_resolution_error. See
  // https://github.com/AzureAD/microsoft-authentication-library-for-js/issues/8592
  authority: 'https://jobtrackertony01.ciamlogin.com/0139141f-69dc-49bc-8dad-1eb1845f68ce/',
  knownAuthorities: ['jobtrackertony01.ciamlogin.com'],
  // The permission the API requires (its "scp" claim). Requested at sign-in and for every API token.
  apiScope: 'api://d7b1970c-700c-44f4-bd04-da0ebd4c9dcf/Jobs.ReadWrite'
  // No redirect URI here: it is the site's own origin, read at runtime (window.location.origin),
  // so one build works on http://localhost:4200 and on the Static Web Apps URL.
} as const;
