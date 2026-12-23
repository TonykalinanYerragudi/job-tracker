import { ApplicationConfig, inject, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter } from '@angular/router';

import { routes } from './app.routes';
import { TelemetryService } from './services/telemetry';

// Providers are the services the app can inject. provideHttpClient() lets any service inject HttpClient.
export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    provideHttpClient(),
    // Runs once before the first page loads: starts Application Insights (no-op in development).
    provideAppInitializer(() => inject(TelemetryService).start())
  ]
};
