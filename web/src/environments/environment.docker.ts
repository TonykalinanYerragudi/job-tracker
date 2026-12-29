import { authSettings } from './auth-settings';

// Local Docker Compose build only. `ng build --configuration docker` swaps this in for environment.ts
// (see the "docker" configuration in angular.json). The browser runs on your Mac, so it calls the API
// on the port that Compose publishes: 5050. Production still uses environment.production.ts.
export const environment = {
  apiBaseUrl: 'http://localhost:5050',
  // Empty = Application Insights is off, so local Docker runs send no telemetry.
  appInsightsConnectionString: '',
  // Log MSAL sign-in error details (errorCode, AADSTS code, message) to the browser console: on in the Docker build.
  logAuthErrors: true,
  // Sign-in settings (same in every build). See auth-settings.ts.
  auth: authSettings
};
