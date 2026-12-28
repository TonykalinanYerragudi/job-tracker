# syntax=docker/dockerfile:1

# ---------- Stage 1: build the Angular app with Node ----------
FROM node:22-alpine AS build
WORKDIR /app

# Use the npm version that package.json declares (packageManager: npm@11.6.2). The image's default npm is older
# and refuses this lock file with `npm ci`.
RUN npm install -g npm@11.6.2

# Copy the lock file first and install. This layer is cached until package*.json changes.
COPY package.json package-lock.json ./
RUN npm ci

# Copy the source, then build with the "docker" configuration (API at http://localhost:5050).
COPY . ./
RUN npm run build -- --configuration docker

# ---------- Stage 2: serve the built files with nginx ----------
FROM nginx:alpine AS final

# Replace nginx's default site with ours, which handles Angular routes on refresh.
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Angular 21 writes the app to dist/web/browser (index.html and assets).
COPY --from=build /app/dist/web/browser /usr/share/nginx/html

EXPOSE 80
