# PROJEKT-INZYNIERSKI

## Baza danych (PostgreSQL 16 + Docker + EF Core)

Schemat bazy i dane demo są zdefiniowane w kodzie (EF Core, code-first) w projekcie
`backend/TravelAssistant.Data` – migracje to jedno źródło prawdy o strukturze bazy.

```bash
cp .env.example .env                                   # uzupełnij hasło
docker compose up -d postgres                          # PostgreSQL 16
dotnet run --project backend/TravelAssistant.DbTool    # migracje + dane demo (3 podróże jak we froncie)
```

- Konto demo: `demo@travel.local` / `haslo123` (hash bcrypt); przywrócenie danych demo: `dotnet run --project backend/TravelAssistant.DbTool -- --reset-demo`
- Nowa zmiana w encjach → `dotnet tool restore` (raz), potem `dotnet ef migrations add NazwaZmiany --project backend/TravelAssistant.Data`
- Reset bazy od zera: `docker compose down -v && docker compose up -d postgres`, potem znowu DbTool
- Hasło inne niż w `.env.example`? Ustaw zmienną `ConnectionStrings__Default`
- Testy warstwy danych (xUnit, osobna baza): `dotnet test backend/TravelAssistant.Data.Tests`
- Podpięcie w API (`Program.cs`):
  `builder.Services.AddTravelAssistantData(builder.Configuration.GetConnectionString("Default")!);`
  oraz po `builder.Build()`: `await app.Services.InitializeDatabaseAsync(seedDemoData: app.Environment.IsDevelopment());`
- Opis tabel, procedur zapisu/odczytu i diagram ERD: [`docs/baza-danych.md`](docs/baza-danych.md)

## Uruchomienie całego systemu (Docker Compose)

Wymagany tylko **Docker Desktop**. Jedna komenda stawia bazę, tworzy tabele z danymi demo, uruchamia API i frontend.

```bash
cp .env.example .env            # opcjonalnie: OpenAI__ApiKey, VITE_MAPTILER_KEY
docker compose up -d --build    # pierwszy raz kilka minut (pobieranie obrazów, budowanie)
docker compose ps               # postgres "healthy", api i frontend "Up", db-init "Exited (0)"
```

| Usługa | Adres | Co robi |
|---|---|---|
| `frontend` | **http://localhost:5173** | aplikacja (React, nginx) |
| `api` | http://localhost:5022 · Swagger: http://localhost:5022/swagger | backend .NET 8 |
| `postgres` | `localhost:5432` (dane z `.env`) | baza PostgreSQL 16 |
| `db-init` | – (kończy się po starcie) | migracje EF Core + dane demo, przed startem API |

- Logowanie demo: `demo@travel.local` / `haslo123` (3 podróże jak we froncie)
- Bez klucza OpenAI działa `POST /api/Trips/mock`; generowanie planu przez AI wymaga `OpenAI__ApiKey` w `.env`
- Bez klucza MapTiler mapa używa OpenStreetMap
- **`VITE_API_URL` i `VITE_MAPTILER_KEY` są wkompilowane w obraz frontendu** – po ich zmianie: `docker compose up -d --build`
- Przywrócenie danych demo (np. przed prezentacją): `docker compose run --rm db-init --reset-demo`
- Reset bazy od zera: `docker compose down -v && docker compose up -d --build`
- Po zmianach w kodzie: `docker compose up -d --build` (albo tylko jedna usługa: `... --build api`)
- Logi: `docker compose logs -f api` · zatrzymanie: `docker compose down`

**Praca bez Dockera nad frontendem:** `cd frontend && npm install && npm run dev` (adres API w `frontend/.env.local`, wzór: `frontend/.env.example`).

## CI (GitHub Actions)

Plik `.github/workflows/ci.yml` uruchamia się przy każdym Pull Requeście i pushu do `main`:
- **Baza danych** – czysty PostgreSQL 16, kontrola zgodności modelu z migracjami, migracje + dane demo (DbTool), test SQL `tests/db/test_bazy.sql`
- **Backend** – build .NET 8 + testy integracyjne xUnit warstwy danych na PostgreSQL
- **Frontend** – lint, testy jednostkowe i komponentów (Vitest), build, testy e2e i responsywności (Playwright, 375/768/1280 px)
- **Docker Compose (cały system)** – `docker compose up --build` z `.env.example`; sprawdza db-init, API, frontend, dane demo i test SQL na bazie z Compose oraz testy API w Postmanie (`tests/postman`, Newman)

**Testy API w Postmanie:** kolekcja i instrukcja w [`tests/postman`](tests/postman/README.md).
