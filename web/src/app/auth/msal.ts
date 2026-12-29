import { EnvironmentProviders, Provider, inject, makeEnvironmentProviders, provideAppInitializer } from '@angular/core';
import { MSAL_INSTANCE, MsalBroadcastService, MsalService } from '@azure/msal-angular';
import { BrowserCacheLocation, IPublicClientApplication, LogLevel, PublicClientApplication } from '@azure/msal-browser';

import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';

// MSAL (Microsoft Authentication Library) talks to Entra External ID for us.
// - Redirect flow: the whole page goes to the sign-in page and comes back. No popups to block.
// - Authorization code with PKCE: MSAL always uses it in the browser. The app makes a random secret for each
//   sign-in, sends only its hash, and proves it owns it when swapping the code for tokens. That replaces a
//   client secret, which a public web page could never keep.
// - sessionStorage: tokens live only in this tab and disappear when it closes.
export function createMsalInstance(): IPublicClientApplication {
  const origin = window.location.origin; // http://localhost:4200 locally, the Static Web Apps URL live
  return new PublicClientApplication({
    auth: {
      clientId: environment.auth.clientId,
      authority: environment.auth.authority,
      knownAuthorities: [...environment.auth.knownAuthorities],
      redirectUri: origin,
      postLogoutRedirectUri: origin
    },
    cache: {
      cacheLocation: BrowserCacheLocation.SessionStorage
    },
    system: {
      loggerOptions: {
        // Never write tokens, names or emails to the console.
        piiLoggingEnabled: false,
        logLevel: LogLevel.Warning,
        loggerCallback: (level, message, containsPii) => {
          if (containsPii) {
            return;
          }
          if (level === LogLevel.Error) {
            console.error(message);
          } else if (level === LogLevel.Warning) {
            console.warn(message);
          }
        }
      }
    }
  });
}

// Everything sign-in needs, for app.config.ts. Must come before other initializers that read the URL
// (telemetry), because AuthService.initialize() removes the sign-in response (#code=...) from it.
export function provideAuth(): (Provider | EnvironmentProviders)[] {
  return [
    makeEnvironmentProviders([
      { provide: MSAL_INSTANCE, useFactory: createMsalInstance },
      MsalService,
      MsalBroadcastService
    ]),
    // Runs before the first page shows: finishes a sign-in we are returning from, and restores the account.
    provideAppInitializer(() => inject(AuthService).initialize())
  ];
}
