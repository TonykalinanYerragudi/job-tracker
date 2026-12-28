# syntax=docker/dockerfile:1

# ---------- Stage 1: build (SDK image has the compilers and NuGet) ----------
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

# Copy only the project file, then restore. Docker caches this layer, so the
# NuGet download runs again only when the .csproj changes, not on every code edit.
COPY JobTracker.Api.csproj ./
RUN dotnet restore JobTracker.Api.csproj

# Now copy the rest of the code. The build context is api/, so this is everything
# in api/ except what .dockerignore excludes.
COPY . ./
RUN dotnet publish JobTracker.Api.csproj -c Release -o /app/publish --no-restore

# ---------- Stage 2: run (ASP.NET runtime only, no SDK, smaller image) ----------
FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS final
WORKDIR /app

# Copy only the published output from the build stage. Source code and the SDK stay behind.
COPY --from=build /app/publish .

# Listen on port 8080 inside the container. Non-root users cannot use ports below 1024.
ENV ASPNETCORE_HTTP_PORTS=8080
EXPOSE 8080

# The aspnet image defines APP_UID (1654) for a built-in non-root user called "app".
# Running as that user limits what a compromised process can do.
USER $APP_UID

ENTRYPOINT ["dotnet", "JobTracker.Api.dll"]
