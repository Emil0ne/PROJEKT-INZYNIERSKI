# Obrazy backendu (.NET 8), budowane z folderu backend/:
#   runtime (domyślny) – TravelAssistant.API          docker build -f backend/Dockerfile backend
#   dbtool             – migracje + dane demo (DbTool) docker build -f backend/Dockerfile --target dbtool backend
# (w praktyce: docker compose up -d --build – Compose buduje oba)

# ---------- etap 1: build ----------
FROM mcr.microsoft.com/dotnet/sdk:8.0 AS build
WORKDIR /src

# Najpierw same pliki projektów -> restore jest cache'owany, dopóki nie zmienią się paczki
COPY TravelAssistant.API/TravelAssistant.API.csproj TravelAssistant.API/
COPY TravelAssistant.Data/TravelAssistant.Data.csproj TravelAssistant.Data/
RUN dotnet restore TravelAssistant.API/TravelAssistant.API.csproj

# Reszta kodu (bin/ i obj/ odfiltrowuje .dockerignore)
COPY . .
RUN dotnet publish TravelAssistant.API/TravelAssistant.API.csproj \
    -c Release -o /app/publish --no-restore /p:UseAppHost=false

# ---------- narzędzie bazy: migracje + dane demo ----------
# Uruchamiane w Compose jako jednorazowa usługa db-init przed startem API.
FROM build AS dbtool-build
RUN dotnet publish TravelAssistant.DbTool/TravelAssistant.DbTool.csproj \
    -c Release -o /app/dbtool /p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/runtime:8.0 AS dbtool
WORKDIR /app
COPY --from=dbtool-build /app/dbtool .
ENTRYPOINT ["dotnet", "TravelAssistant.DbTool.dll"]

# ---------- API (etap ostatni = obraz domyślny) ----------
FROM mcr.microsoft.com/dotnet/aspnet:8.0 AS runtime
WORKDIR /app
COPY --from=build /app/publish .

ENV ASPNETCORE_HTTP_PORTS=8080
EXPOSE 8080

ENTRYPOINT ["dotnet", "TravelAssistant.API.dll"]
