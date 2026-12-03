namespace TravelAssistant.Data.Contracts;

// =====================================================================
//  Modele zgodne z kontraktem frontendu (frontend/src/types/*.ts,
//  frontend/src/services/tripsApi.ts). Serializowane przez ASP.NET
//  domyślnie do camelCase, więc kontroler może je zwracać bez mapowania.
//  Identyfikatory są stringami: front tworzy własne id (np. "i-lq3k9x-0")
//  dla nowych dni i punktów – baza nadaje im UUID przy zapisie.
// =====================================================================

/// <summary>Punkt harmonogramu (front: ScheduleItem).</summary>
public sealed record ScheduleItemDto
{
    public string? Id { get; init; }
    public string Title { get; init; } = "";
    /// <summary>Godzina "HH:mm" (może być pusta).</summary>
    public string? Time { get; init; }
    /// <summary>activity | transport</summary>
    public string Type { get; init; } = "activity";
    public double Lat { get; init; }
    public double Lng { get; init; }
    public decimal Cost { get; init; }
}

/// <summary>Dzień podróży (front: TripDay).</summary>
public sealed record TripDayDto
{
    public string? Id { get; init; }
    public DateOnly Date { get; init; }
    public int DayNumber { get; init; }
    public string? CustomTitle { get; init; }
    /// <summary>HEX, np. #10b981.</summary>
    public string? Color { get; init; }
    public IReadOnlyList<ScheduleItemDto> Items { get; init; } = Array.Empty<ScheduleItemDto>();
}

/// <summary>Podróż na liście w Dashboardzie (front: TripSummary).</summary>
public record TripSummaryDto
{
    public string Id { get; init; } = "";
    public string Title { get; init; } = "";
    public string Location { get; init; } = "";
    public DateOnly? StartDate { get; init; }
    public DateOnly? EndDate { get; init; }
    /// <summary>upcoming | ongoing | past – liczony z dat, nie zapisywany w bazie.</summary>
    public string Status { get; init; } = TripStatus.Upcoming;
    public string ImageUrl { get; init; } = "";
    public double? Lat { get; init; }
    public double? Lng { get; init; }
    public int? Zoom { get; init; }
    public decimal Budget { get; init; }
    public string Currency { get; init; } = "PLN";
}

/// <summary>Pełna podróż z harmonogramem (front: Trip).</summary>
public sealed record TripDto : TripSummaryDto
{
    public IReadOnlyList<TripDayDto> Days { get; init; } = Array.Empty<TripDayDto>();
}

/// <summary>
/// Dane podróży z frontu – POST /api/trips (wszystkie wymagane pola) oraz PUT /api/trips/{id}
/// (zmieniane są tylko pola różne od null).
/// </summary>
public sealed record TripInput
{
    public string? Title { get; init; }
    public string? Location { get; init; }
    public DateOnly? StartDate { get; init; }
    public DateOnly? EndDate { get; init; }
    public string? ImageUrl { get; init; }
    public double? Lat { get; init; }
    public double? Lng { get; init; }
    public int? Zoom { get; init; }
    public decimal? Budget { get; init; }
    public string? Currency { get; init; }
    /// <summary>Tylko przy tworzeniu: opcjonalny gotowy harmonogram.</summary>
    public IReadOnlyList<TripDayDto>? Days { get; init; }
}

/// <summary>Koszt stały (front: BudgetItem).</summary>
public sealed record BudgetItemDto
{
    public string? Id { get; init; }
    public string Title { get; init; } = "";
    public string Category { get; init; } = "Inne";
    public decimal Cost { get; init; }
    /// <summary>Brak waluty = waluta całego budżetu.</summary>
    public string? Currency { get; init; }
}

/// <summary>Budżet wyjazdu – GET/PUT /api/trips/{id}/budget (front: TripBudget).</summary>
public sealed record TripBudgetDto
{
    public decimal TotalBudget { get; init; }
    public string Currency { get; init; } = "PLN";
    public IReadOnlyList<BudgetItemDto> FixedExpenses { get; init; } = Array.Empty<BudgetItemDto>();
}

/// <summary>Rzecz do spakowania (front: PackingItem).</summary>
public sealed record PackingItemDto
{
    public string? Id { get; init; }
    public string Text { get; init; } = "";
    public bool Packed { get; init; }
}

/// <summary>Odwiedzone miejsce na mapie (front: Place).</summary>
public sealed record PlaceDto
{
    public string? Id { get; init; }
    public string Name { get; init; } = "";
    public string? DisplayName { get; init; }
    public double Lat { get; init; }
    public double Lng { get; init; }
    public string? Color { get; init; }
}

/// <summary>Użytkownik w odpowiedzi logowania (front: SessionUser).</summary>
public sealed record UserDto
{
    public string Id { get; init; } = "";
    public string Email { get; init; } = "";
    public string? DisplayName { get; init; }
}

/// <summary>Użytkownik razem z hashem hasła – tylko do weryfikacji logowania w API, nie zwracać na zewnątrz.</summary>
public sealed record UserCredentials
{
    public Guid Id { get; init; }
    public string Email { get; init; } = "";
    public string PasswordHash { get; init; } = "";
    public string? DisplayName { get; init; }
}

// ---------------------------------------------------------------------
//  Zapis planu wygenerowanego przez AI (POST /api/trips/generate)
//  Pola odpowiadają TripRequestDto / TripPlanResponseDto z projektu API,
//  ale są niezależne od niego – API mapuje swoje DTO na te klasy.
// ---------------------------------------------------------------------

public sealed record GeneratedActivityInput
{
    public string? Time { get; init; }
    public string Title { get; init; } = "";
    public string? Description { get; init; }
    public decimal EstimatedCost { get; init; }
    public double Latitude { get; init; }
    public double Longitude { get; init; }
    public string Type { get; init; } = "activity";
}

public sealed record GeneratedDayInput
{
    public int DayNumber { get; init; }
    public string? Theme { get; init; }
    public IReadOnlyList<GeneratedActivityInput> Activities { get; init; } = Array.Empty<GeneratedActivityInput>();
}

/// <summary>Parametry z kreatora AI (zapisywane w trip_requests).</summary>
public sealed record TripRequestInput
{
    public string? Origin { get; init; }
    public decimal? Budget { get; init; }
    public string Currency { get; init; } = "PLN";
    public DateOnly StartDate { get; init; }
    public DateOnly EndDate { get; init; }
    public string? TransportMode { get; init; }
    public string? Companion { get; init; }
    public string? Pace { get; init; }
    public string? Notes { get; init; }
    public IReadOnlyList<string> Interests { get; init; } = Array.Empty<string>();
}

public sealed record GeneratedPlanInput
{
    public string? Title { get; init; }
    public string Destination { get; init; } = "";
    public string? Location { get; init; }
    public string? DestinationSummary { get; init; }
    public double? Lat { get; init; }
    public double? Lng { get; init; }
    public int? Zoom { get; init; }
    public DateOnly StartDate { get; init; }
    public decimal? Budget { get; init; }
    public string Currency { get; init; } = "PLN";
    public decimal TotalEstimatedCost { get; init; }
    public IReadOnlyList<GeneratedDayInput> Days { get; init; } = Array.Empty<GeneratedDayInput>();
    public IReadOnlyList<string> PackingList { get; init; } = Array.Empty<string>();
    /// <summary>LocalInfo (culture / law / averageCosts) jako JSON.</summary>
    public string? LocalInfoJson { get; init; }
    /// <summary>Surowa odpowiedź modelu jako JSON.</summary>
    public string? RawLlmResponseJson { get; init; }
    public string? Model { get; init; }
    public int? GenerationMs { get; init; }
    /// <summary>Parametry kreatora – opcjonalne (zapisywane jako trip_requests).</summary>
    public TripRequestInput? Request { get; init; }
}

// ---------------------------------------------------------------------
//  Informacje o kraju – GET /api/countries/{kod} (dane z REST Countries)
// ---------------------------------------------------------------------

public sealed record CurrencyDto
{
    public string Code { get; init; } = "";
    public string Name { get; init; } = "";
}

/// <summary>Kształt odpowiedzi uzgodniony z Emilem (widok „Informacje lokalne”).</summary>
public sealed record CountryInfoDto
{
    public string Code { get; init; } = "";
    public string Name { get; init; } = "";
    public string? FlagUrl { get; init; }
    public string? Capital { get; init; }
    public IReadOnlyList<string> Languages { get; init; } = Array.Empty<string>();
    public IReadOnlyList<CurrencyDto> Currencies { get; init; } = Array.Empty<CurrencyDto>();
    /// <summary>left | right</summary>
    public string? DrivingSide { get; init; }
    public IReadOnlyList<string> Timezones { get; init; } = Array.Empty<string>();
}
