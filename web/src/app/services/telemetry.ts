import { Injectable, inject } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { ApplicationInsights, DistributedTracingModes } from '@microsoft/applicationinsights-web';
import { filter } from 'rxjs';

import { environment } from '../../environments/environment';

// Sends browser telemetry to Application Insights: page views, failed HTTP calls (dependencies),
// and unhandled errors. The SDK adds trace headers to calls to the API, so the browser request and
// the API request appear as one transaction in Application Insights (distributed tracing).
@Injectable({ providedIn: 'root' })
export class TelemetryService {
  private readonly router = inject(Router);

  // Called once at startup (see app.config.ts). Does nothing when the connection string is empty.
  start(): void {
    const connectionString = environment.appInsightsConnectionString;
    if (!connectionString) {
      return; // development: telemetry is off
    }

    const appInsights = new ApplicationInsights({
      config: {
        connectionString,
        // Add trace headers to calls to other origins (our API), not only same-origin calls.
        enableCorsCorrelation: true,
        // Send both the Application Insights header (Request-Id) and the W3C standard (traceparent).
        distributedTracingMode: DistributedTracingModes.AI_AND_W3C,
        // Off: we send a page view ourselves on each navigation, so route changes are counted once.
        enableAutoRouteTracking: false,
        // Put the server's error text on failed calls, to make them easier to read in the portal.
        enableAjaxErrorStatusText: true
      }
    });
    appInsights.loadAppInsights();

    // Track the first page and every later navigation as a page view.
    this.router.events
      .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd))
      .subscribe((event) => appInsights.trackPageView({ uri: event.urlAfterRedirects }));
  }
}
