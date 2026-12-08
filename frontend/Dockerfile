# Obraz frontendu (React + Vite) serwowany przez nginx
# Budowany z folderu frontend/:  docker build -f frontend/Dockerfile frontend
# (w praktyce: docker compose up -d --build)
#
# Adres API i klucz map są wkompilowane w pliki JS podczas budowania (zmienne VITE_*),
# dlatego podaje się je jako argumenty budowania, a nie zmienne środowiskowe kontenera.
# Po ich zmianie trzeba przebudować obraz.

# ---------- etap 1: build ----------
FROM node:22-alpine AS build
WORKDIR /app

# Najpierw same pliki paczek -> npm ci jest cache'owany, dopóki nie zmienią się zależności
COPY package.json package-lock.json ./
RUN npm ci

# Reszta kodu (node_modules, dist i lokalne .env odfiltrowuje .dockerignore)
COPY . .

# Adres backendu widziany z PRZEGLĄDARKI użytkownika (nie z sieci Dockera).
# Pusty = frontend działa w trybie demo, bez backendu.
ARG VITE_API_URL=http://localhost:5022
# Klucz MapTiler (mapa z polskimi nazwami). Pusty = kafelki OpenStreetMap.
ARG VITE_MAPTILER_KEY=
ENV VITE_API_URL=$VITE_API_URL \
    VITE_MAPTILER_KEY=$VITE_MAPTILER_KEY

RUN npm run build

# ---------- etap 2: runtime ----------
FROM nginx:1.27-alpine AS runtime
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=5 \
  CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1
