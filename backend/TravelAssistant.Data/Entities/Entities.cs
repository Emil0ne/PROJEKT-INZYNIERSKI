namespace TravelAssistant.Data.Entities;

/// <summary>Encja z kolumną updated_at aktualizowaną automatycznie przy SaveChanges.</summary>
public interface IHasUpdatedAt
{
    DateTimeOffset UpdatedAt { get; set; }
}

/// <summary>Użytkownik aplikacji (tabela users).</summary>
public class User : IHasUpdatedAt
{
    public Guid Id { get; set; }
    public string Email { get; set; } = null!;
    public string PasswordHash { get; set; } = null!;
    public string? DisplayName { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }

    public ICollection<TripRequest> TripRequests { get; set; } = new List<TripRequest>();
    public ICollection<TripPlan> TripPlans { get; set; } = new List<TripPlan>();
    public ICollection<VisitedPlace> VisitedPlaces { get; set; } = new List<VisitedPlace>();
}

/// <summary>Parametry wpisane w kreatorze AI (tabela trip_requests).</summary>
public class TripRequest
{
    public Guid Id { get; set; }
    public Guid? UserId { get; set; }
    public string? Origin { get; set; }
    public decimal? Budget { get; set; }
    public string Currency { get; set; } = "PLN";
    public DateOnly StartDate { get; set; }
    public DateOnly EndDate { get; set; }
    public string? TransportMode { get; set; }
    public string? Companion { get; set; }
    /// <summary>relaxed | balanced | intensive</summary>
    public string? Pace { get; set; }
    public string? Notes { get; set; }
    /// <summary>monuments | food | nature | museums | nightlife</summary>
    public string[] Interests { get; set; } = Array.Empty<string>();
    /// <summary>Dodatkowe preferencje w formacie JSON (kolumna jsonb).</summary>
    public string? Preferences { get; set; }
    public DateTimeOffset CreatedAt { get; set; }

    public User? User { get; set; }
    public ICollection<TripPlan> TripPlans { get; set; } = new List<TripPlan>();
}

/// <summary>
/// Podróż (tabela trip_plans) = "Trip" z frontendu. Może powstać z AI albo ręcznie.
/// Status upcoming/ongoing/past nie jest zapisywany – liczy się go z dat.
/// </summary>
public class TripPlan : IHasUpdatedAt
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    /// <summary>NULL = podróż utworzona ręcznie.</summary>
    public Guid? TripRequestId { get; set; }
    public string Title { get; set; } = null!;
    public string? Location { get; set; }
    public string? ImageUrl { get; set; }
    public double? Lat { get; set; }
    public double? Lng { get; set; }
    public int? Zoom { get; set; }
    public DateOnly? StartDate { get; set; }
    public DateOnly? EndDate { get; set; }
    public decimal? Budget { get; set; }
    public string Currency { get; set; } = "PLN";

    // Pola z generowania AI
    public string? Destination { get; set; }
    public decimal TotalEstimatedCost { get; set; }
    public string? Summary { get; set; }
    /// <summary>Surowa odpowiedź modelu w formacie JSON (kolumna jsonb).</summary>
    public string? RawLlmResponse { get; set; }
    /// <summary>Informacje lokalne z AI (culture / law / averageCosts) w formacie JSON (kolumna jsonb).</summary>
    public string? LocalInfo { get; set; }
    /// <summary>Model AI, który wygenerował plan, np. gpt-4o-mini.</summary>
    public string? Model { get; set; }
    /// <summary>Czas generowania planu w milisekundach.</summary>
    public int? GenerationMs { get; set; }

    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }

    public User User { get; set; } = null!;
    public TripRequest? TripRequest { get; set; }
    public ICollection<TripDay> Days { get; set; } = new List<TripDay>();
    public ICollection<PackingListItem> PackingItems { get; set; } = new List<PackingListItem>();
    public ICollection<BudgetItem> BudgetItems { get; set; } = new List<BudgetItem>();
}

/// <summary>Dzień podróży (tabela trip_days). Title = customTitle we froncie.</summary>
public class TripDay
{
    public Guid Id { get; set; }
    public Guid TripPlanId { get; set; }
    public int DayNumber { get; set; }
    public DateOnly Date { get; set; }
    public string? Title { get; set; }
    public string? Description { get; set; }
    /// <summary>Kolor pinezek dnia w formacie HEX, np. #10b981.</summary>
    public string? Color { get; set; }

    public TripPlan TripPlan { get; set; } = null!;
    public ICollection<TripItem> Items { get; set; } = new List<TripItem>();
}

/// <summary>Punkt harmonogramu – atrakcja lub przejazd (tabela trip_items).</summary>
public class TripItem
{
    public Guid Id { get; set; }
    public Guid TripDayId { get; set; }
    /// <summary>activity | transport</summary>
    public string Type { get; set; } = "activity";
    public string Title { get; set; } = null!;
    public string? Description { get; set; }
    public decimal EstimatedCost { get; set; }
    /// <summary>"time" (HH:mm) we froncie.</summary>
    public TimeOnly? StartTime { get; set; }
    public TimeOnly? EndTime { get; set; }
    public string? LocationName { get; set; }
    public decimal Latitude { get; set; }
    public decimal Longitude { get; set; }
    /// <summary>Kolejność w dniu – bez UNIQUE, bo drag&amp;drop ją przelicza.</summary>
    public int OrderIndex { get; set; }

    public TripDay TripDay { get; set; } = null!;
}

/// <summary>Rzecz do spakowania (tabela packing_list_items). Front: text + packed.</summary>
public class PackingListItem
{
    public Guid Id { get; set; }
    public Guid TripPlanId { get; set; }
    public string Category { get; set; } = "Inne";
    public string ItemName { get; set; } = null!;
    public bool IsPacked { get; set; }
    public int OrderIndex { get; set; }

    public TripPlan TripPlan { get; set; } = null!;
}

/// <summary>
/// Koszt stały wyjazdu (tabela budget_items) – widoki Budżet oraz Loty i nocleg.
/// Front: fixedExpenses[] = { id, title, category, cost, currency }.
/// </summary>
public class BudgetItem
{
    public Guid Id { get; set; }
    public Guid TripPlanId { get; set; }
    public string Title { get; set; } = null!;
    /// <summary>Loty | Hotel | Wynajem auta | Ubezpieczenie | Transport | Jedzenie | Atrakcje | Inne</summary>
    public string Category { get; set; } = "Inne";
    public decimal Cost { get; set; }
    public string Currency { get; set; } = "PLN";
    // Opcjonalne szczegóły lotu / noclegu
    public string? FromAirport { get; set; }
    public string? ToAirport { get; set; }
    public DateOnly? CheckIn { get; set; }
    public DateOnly? CheckOut { get; set; }
    public string? BookingRef { get; set; }
    public int OrderIndex { get; set; }
    public DateTimeOffset CreatedAt { get; set; }

    public TripPlan TripPlan { get; set; } = null!;
}

/// <summary>Miejsce odwiedzone przez użytkownika – mapa w Dashboardzie (tabela visited_places).</summary>
public class VisitedPlace
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public string Name { get; set; } = null!;
    public string? DisplayName { get; set; }
    /// <summary>Kod kraju ISO 3166-1 alfa-2, np. PL.</summary>
    public string? CountryCode { get; set; }
    /// <summary>city | region | country | other</summary>
    public string Kind { get; set; } = "city";
    public double Lat { get; set; }
    public double Lng { get; set; }
    /// <summary>Kolor pinezki w formacie HEX.</summary>
    public string? Color { get; set; }
    public DateTimeOffset VisitedAt { get; set; }

    public User User { get; set; } = null!;
}

/// <summary>
/// Bufor danych o kraju z REST Countries (tabela country_info) – każdy kraj pobierany z zewnętrznego API raz,
/// potem czytany z bazy (limit darmowego planu: 1000 zapytań/mies.). Widok „Informacje lokalne”.
/// </summary>
public class CountryInfo
{
    /// <summary>Kod ISO 3166-1 alfa-2, np. JP (klucz główny).</summary>
    public string Code { get; set; } = null!;
    public string Name { get; set; } = null!;
    public string? FlagUrl { get; set; }
    public string? Capital { get; set; }
    public string[] Languages { get; set; } = Array.Empty<string>();
    /// <summary>Lista walut [{ code, name }] w formacie JSON (kolumna jsonb).</summary>
    public string Currencies { get; set; } = "[]";
    /// <summary>left | right</summary>
    public string? DrivingSide { get; set; }
    public string[] Timezones { get; set; } = Array.Empty<string>();
    /// <summary>Kiedy dane pobrano z REST Countries (do odświeżania po czasie).</summary>
    public DateTimeOffset FetchedAt { get; set; }
}
