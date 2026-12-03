# Baza danych – Asystent planowania podróży

PostgreSQL 16 uruchamiany w Dockerze. Struktura bazy jest zdefiniowana w kodzie C# (EF Core, podejście *code-first*)
w projekcie `backend/TravelAssistant.Data` – migracje są jedynym źródłem prawdy o schemacie.

## Diagram ERD

```mermaid
erDiagram
    users ||--o{ trip_requests : "składa"
    users ||--o{ trip_plans : "posiada"
    trip_requests |o--o{ trip_plans : "generuje (AI)"
    trip_plans ||--o{ trip_days : "dzieli się na"
    trip_days ||--o{ trip_items : "zawiera"
    trip_plans ||--o{ packing_list_items : "ma listę"
    trip_plans ||--o{ budget_items : "ma koszty"
    users ||--o{ visited_places : "odwiedził"
    country_info {
        char code PK "ISO 3166-1, np. JP"
        varchar name
        varchar flag_url
        varchar capital
        text_array languages
        jsonb currencies "code, name"
        varchar driving_side "left | right"
        text_array timezones
        timestamptz fetched_at "do odświeżania"
    }

    users {
        uuid id PK
        varchar email UK
        text password_hash "bcrypt"
        varchar display_name
        timestamptz created_at
        timestamptz updated_at
    }

    trip_requests {
        uuid id PK
        uuid user_id FK
        numeric budget "opcjonalny"
        char currency "ISO 4217"
        date start_date
        date end_date
        varchar pace "relaxed | balanced | intensive"
        text_array interests "monuments, food, nature, museums, nightlife"
        varchar companion
        text notes
        jsonb preferences
    }

    trip_plans {
        uuid id PK
        uuid user_id FK
        uuid trip_request_id FK "NULL = podróż ręczna"
        varchar title
        varchar location
        float lat
        float lng
        int zoom
        date start_date
        date end_date
        numeric budget
        char currency
        numeric total_estimated_cost
        jsonb raw_llm_response "surowa odpowiedź AI"
        jsonb local_info "kultura, prawo, koszty"
        varchar model "np. gpt-4o-mini"
        int generation_ms
    }

    trip_days {
        uuid id PK
        uuid trip_plan_id FK
        int day_number "UNIQUE w podróży"
        date date
        varchar title "customTitle we froncie"
        varchar color "HEX, np. #10b981"
    }

    trip_items {
        uuid id PK
        uuid trip_day_id FK
        varchar type "activity | transport"
        varchar title
        numeric estimated_cost
        time start_time
        numeric latitude
        numeric longitude
        int order_index
    }

    budget_items {
        uuid id PK
        uuid trip_plan_id FK
        varchar title
        varchar category "Loty | Hotel | ... | Inne"
        numeric cost
        char currency
        varchar from_airport
        varchar to_airport
        date check_in
        date check_out
        int order_index
    }

    visited_places {
        uuid id PK
        uuid user_id FK
        varchar name
        varchar display_name
        char country_code
        varchar kind "city | region | country | other"
        float lat "UNIQUE z user_id, lng"
        float lng
        varchar color
    }

    packing_list_items {
        uuid id PK
        uuid trip_plan_id FK
        varchar category
        varchar item_name
        boolean is_packed
        int order_index
    }
```

## Najważniejsze decyzje projektowe

| Decyzja | Uzasadnienie |
|---|---|
| **Tabele relacyjne zamiast jednego JSON-a** na cały plan | Frontend edytuje pojedyncze punkty i przeciąga je między dniami – łatwiej i bezpieczniej zmieniać pojedyncze wiersze. |
| **JSONB tylko dla `raw_llm_response`** | Surowa odpowiedź modelu AI zostaje zapisana w całości (do analizy, buforowania i debugowania). |
| **UUID jako klucze główne** | Identyfikatory można bezpiecznie generować po stronie klienta i nie zdradzają liczby rekordów. |
| **Status podróży nie jest kolumną** | `upcoming / ongoing / past` liczony jest z dat – nie da się go rozsynchronizować. |
| **`ON DELETE CASCADE`** (dni, punkty, lista pakowania) | Usunięcie podróży lub użytkownika sprząta wszystkie zależne dane. |
| **`ON DELETE SET NULL`** dla `trip_request_id` | Usunięcie zapytania z kreatora AI nie kasuje podróży użytkownika. |
| **`order_index` bez UNIQUE** | Przy przeciąganiu punktów kolejność jest chwilowo przeliczana – UNIQUE blokowałby zapis. |
| **Ograniczenia CHECK w bazie** | Baza sama odrzuca błędne dane (zły typ punktu, kolor, współrzędne, daty), niezależnie od aplikacji. |

## Procedury zapisu i odczytu

Warstwa dostępu do danych jest w `backend/TravelAssistant.Data/Repositories` – metody odpowiadają 1:1 endpointom,
których oczekuje frontend (`frontend/src/services/tripsApi.ts`, `authApi.ts`):

| Repozytorium | Metody | Endpointy |
|---|---|---|
| `ITripRepository` | `GetTripsAsync`, `GetTripAsync`, `CreateTripAsync`, `UpdateTripAsync`, `DeleteTripAsync` | `GET/POST /api/trips`, `GET/PUT/DELETE /api/trips/{id}` |
| | `SaveDaysAsync` – cały harmonogram w jednej transakcji | `PUT /api/trips/{id}/days` |
| | `GetBudgetAsync`, `SaveBudgetAsync` | `GET/PUT /api/trips/{id}/budget` |
| | `GetPackingAsync`, `SavePackingAsync` | `GET/PUT /api/trips/{id}/packing` |
| | `SaveGeneratedPlanAsync` – plan AI + zapytanie + surowa odpowiedź, jedna transakcja | `POST /api/trips/generate` |
| `IVisitedPlaceRepository` | `GetAllAsync`, `AddAsync` (bez duplikatów), `DeleteAsync` | `GET/POST/DELETE /api/visited-places` |
| `ICountryCacheRepository` | `GetAsync` (z bazy, ważne 30 dni), `SaveAsync` (upsert) | `GET /api/countries/{kod}` – bufor REST Countries |
| `IUserRepository` | `GetCredentialsByEmailAsync`, `GetByIdAsync`, `CreateAsync` | `POST /api/auth/login`, `/register` |

Zasady:
- **Izolacja danych** – każda metoda przyjmuje `userId` (z tokenu JWT) i widzi wyłącznie dane tego użytkownika.
- **Wynik `null` / `false`** = nie znaleziono → API zwraca `404`.
- **`DataValidationException`** (złe dane, np. typ punktu, kolor, współrzędne) → `400`; **`DataConflictException`** (zajęty e-mail) → `409`.
- **Zapis całości** harmonogramu, budżetu i listy rzeczy w transakcji – przy błędzie dane zostają bez zmian.
- Modele w `Contracts/` mają nazwy pól jak typy frontu – kontroler może je zwracać bez mapowania.

## Dane demo

Konto `demo@travel.local` / `haslo123` jest w migracji. Podróże demo (te same 3 co we froncie: Sycylia, Londyn, Barcelona –
z atrakcjami, biletami, budżetem i listą rzeczy) wstawia `DemoDataSeeder` z pliku `TravelAssistant.Data/Demo/dane_demo_podrozy.json`.
Podróż trwająca (Barcelona) dostaje daty od dnia wstawienia – na każdej prezentacji jest „w trakcie” i ma prognozę pogody.
Wstawianie jest bezpieczne przy każdym uruchomieniu (nie dubluje danych).

## Uruchomienie i test

```bash
cp .env.example .env
docker compose up -d
dotnet run --project backend/TravelAssistant.DbTool          # migracje + dane demo (3 podróże jak we froncie)
# przed prezentacją: ... -- --reset-demo  (przywraca dane demo)

# test bazy – 18 sprawdzeń, wynik w tabelce, dane po teście bez zmian
docker exec -i travel_assistant_db psql -U dev_user -d travel_assistant < tests/db/test_bazy.sql

# testy integracyjne procedur zapisu i odczytu (xUnit, osobna baza travel_assistant_tests)
dotnet test backend/TravelAssistant.Data.Tests
```
