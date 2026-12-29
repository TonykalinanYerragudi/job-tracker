import { authSettings } from './auth-settings';

// Development settings. `ng serve` and `ng build` (default) use this file.
// The API must be running locally: `dotnet run --launch-profile http` in api/ (port 5297).
export const environment = {
  apiBaseUrl: 'http://localhost:5297',
  // Empty = Application Insights is off, so local runs send no telemetry.
  appInsightsConnectionString: '',
  // Log MSAL sign-in error details (errorCode, AADSTS code, message) to the browser console: on in development.
  logAuthErrors: true,
  // Sign-in settings (same in every build). See auth-settings.ts.
  auth: authSettings
};
