// Local Docker Compose build only. `ng build --configuration docker` swaps this in for environment.ts
// (see the "docker" configuration in angular.json). The browser runs on your Mac, so it calls the API
// on the port that Compose publishes: 5050. Production still uses environment.production.ts.
export const environment = {
  apiBaseUrl: 'http://localhost:5050',
  // Empty = Application Insights is off, so local Docker runs send no telemetry.
  appInsightsConnectionString: ''
};
