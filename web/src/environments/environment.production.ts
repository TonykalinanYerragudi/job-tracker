// Production settings. `ng build --configuration production` swaps this file in for environment.ts
// (see fileReplacements in angular.json).
export const environment = {
  apiBaseUrl: 'https://app-tracker-api-tony01-gmeadtancbc9b2fz.centralindia-01.azurewebsites.net',
  // Browser connection string for the Application Insights resource. It is not a secret: it ends up in the
  // public JavaScript bundle anyway. It only says where telemetry goes; it cannot read any data.
  appInsightsConnectionString:
    'InstrumentationKey=12e4bb47-b7e6-47e7-a492-c41ffc8e1a5d;IngestionEndpoint=https://centralindia-0.in.applicationinsights.azure.com/;LiveEndpoint=https://centralindia.livediagnostics.monitor.azure.com/;ApplicationId=1ae36930-5700-4033-b128-3505d3db6f89'
};
