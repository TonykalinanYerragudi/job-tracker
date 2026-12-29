import { ApplicationConfig, inject, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideRouter } from '@angular/router';

import { routes } from './app.routes';
import { authInterceptor } from './auth/auth.interceptor';
import { provideAuth } from './auth/msal';
import { TelemetryService } from './services/telemetry';

// Providers are the services the app can inject. provideHttpClient() lets any service inject HttpClient;
// withInterceptors adds the sign-in token to requests to our API (and only those).
export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    provideHttpClient(withInterceptors([authInterceptor])),
    // First: finish a sign-in we're returning from (this also clears #code=... from the URL).
    provideAuth(),
    // Then: start Application Insights (no-op in development and Docker).
    provideAppInitializer(() => inject(TelemetryService).start())
  ]
};
