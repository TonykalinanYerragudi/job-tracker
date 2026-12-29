import { Injectable, inject } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { ApplicationInsights, DistributedTracingModes, ITelemetryItem } from '@microsoft/applicationinsights-web';
import { filter } from 'rxjs';

import { environment } from '../../environments/environment';

// Sends browser telemetry to Application Insights: page views, failed HTTP calls (dependencies),
// and unhandled errors. The SDK adds trace headers to calls to the API, so the browser request and
// the API request appear as one transaction in Application Insights (distributed tracing).
//
// Privacy: no tokens, names or emails are sent. We never call setAuthenticatedUserContext, request and
// response headers are not collected, calls to the sign-in service are not tracked, and any sign-in data
// left in a URL (#code=..., id_token=...) is replaced with [redacted] before an item is sent.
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
        enableAjaxErrorStatusText: true,
        // Only our API gets trace headers. The sign-in service would reject unexpected headers.
        correlationHeaderDomains: [new URL(environment.apiBaseUrl).host],
        correlationHeaderExcludedDomains: [`*.${SIGN_IN_HOST_SUFFIX}`],
        // Don't record calls to the sign-in service at all (token requests carry codes and refresh tokens).
        excludeRequestFromAutoTrackingPatterns: [SIGN_IN_HOST_PATTERN],
        // Headers include "Authorization: Bearer ...": never collect them.
        enableRequestHeaderTracking: false,
        enableResponseHeaderTracking: false
      }
    });
    appInsights.loadAppInsights();
    appInsights.addTelemetryInitializer(scrubTelemetry);

    // Track the first page and every later navigation as a page view.
    this.router.events
      .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd))
      .subscribe((event) => appInsights.trackPageView({ uri: event.urlAfterRedirects }));
  }
}

const SIGN_IN_HOST_SUFFIX = 'ciamlogin.com';
const SIGN_IN_HOST_PATTERN = /ciamlogin\.com/i;
// Names of URL parameters that carry sign-in data in a redirect response or token request.
const SENSITIVE_PARAMS = /([?#&](?:code|state|id_token|access_token|refresh_token|client_info|session_state)=)[^&#\s]*/gi;

// Replaces the values of sign-in parameters in a URL or text with [redacted].
export function redactAuthData(text: string): string {
  return text.replace(SENSITIVE_PARAMS, '$1[redacted]');
}

// Runs on every telemetry item before it is sent. Returning false drops the item.
export function scrubTelemetry(item: ITelemetryItem): boolean {
  const data = item.baseData as Record<string, unknown> | undefined;
  if (!data) {
    return true;
  }
  // Drop anything about the sign-in service that slipped past the exclude pattern.
  if (typeof data['target'] === 'string' && SIGN_IN_HOST_PATTERN.test(data['target'])) {
    return false;
  }
  for (const key of ['uri', 'refUri', 'name', 'target', 'url']) {
    if (typeof data[key] === 'string') {
      data[key] = redactAuthData(data[key]);
    }
  }
  return true;
}
