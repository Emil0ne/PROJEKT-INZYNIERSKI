using TravelAssistant.Data.Contracts;

namespace TravelAssistant.Data.Repositories;

// =====================================================================
//  Procedury zapisu i odczytu danych podróży.
//  Każda metoda przyjmuje userId (z tokenu JWT) i działa WYŁĄCZNIE na
//  danych tego użytkownika – cudza podróż zachowuje się jak nieistniejąca.
//  null / false w wyniku = "nie znaleziono" (API zwraca 404).
//  DataValidationException = złe dane (400), DataConflictException = konflikt (409).
// =====================================================================

/// <summary>Podróże, harmonogram, budżet i lista rzeczy – endpointy /api/trips/*.</summary>
public interface ITripRepository
{
    /// <summary>GET /api/trips – lista podróży użytkownika (status z dat, posortowana jak w Dashboardzie).</summary>
    Task<IReadOnlyList<TripSummaryDto>> GetTripsAsync(Guid userId, CancellationToken ct = default);

    /// <summary>GET /api/trips/{id} – podróż z dniami i punktami.</summary>
    Task<TripDto?> GetTripAsync(Guid userId, Guid tripId, CancellationToken ct = default);

    /// <summary>POST /api/trips – nowa podróż (opcjonalnie od razu z harmonogramem).</summary>
    Task<TripDto> CreateTripAsync(Guid userId, TripInput input, CancellationToken ct = default);

    /// <summary>PUT /api/trips/{id} – zmiana pól podróży (pola null pozostają bez zmian).</summary>
    Task<TripDto?> UpdateTripAsync(Guid userId, Guid tripId, TripInput fields, CancellationToken ct = default);

    /// <summary>DELETE /api/trips/{id} – usuwa podróż razem z dniami, punktami, budżetem i listą (CASCADE).</summary>
    Task<bool> DeleteTripAsync(Guid userId, Guid tripId, CancellationToken ct = default);

    /// <summary>PUT /api/trips/{id}/days – zapis CAŁEGO harmonogramu naraz (drag&amp;drop między dniami).</summary>
    Task<bool> SaveDaysAsync(Guid userId, Guid tripId, IReadOnlyList<TripDayDto> days, CancellationToken ct = default);

    /// <summary>GET /api/trips/{id}/budget</summary>
    Task<TripBudgetDto?> GetBudgetAsync(Guid userId, Guid tripId, CancellationToken ct = default);

    /// <summary>PUT /api/trips/{id}/budget – budżet całkowity + lista kosztów stałych (zastępuje poprzednią).</summary>
    Task<bool> SaveBudgetAsync(Guid userId, Guid tripId, TripBudgetDto budget, CancellationToken ct = default);

    /// <summary>GET /api/trips/{id}/packing</summary>
    Task<IReadOnlyList<PackingItemDto>?> GetPackingAsync(Guid userId, Guid tripId, CancellationToken ct = default);

    /// <summary>PUT /api/trips/{id}/packing – cała lista naraz (kolejność = kolejność w tablicy).</summary>
    Task<bool> SavePackingAsync(Guid userId, Guid tripId, IReadOnlyList<PackingItemDto> items, CancellationToken ct = default);

    /// <summary>
    /// Zapis planu wygenerowanego przez AI w jednej transakcji: zapytanie z kreatora (trip_requests),
    /// podróż z surową odpowiedzią modelu, dni, punkty i lista rzeczy. Zwraca gotową podróż.
    /// </summary>
    Task<TripDto> SaveGeneratedPlanAsync(Guid userId, GeneratedPlanInput plan, CancellationToken ct = default);
}

/// <summary>Odwiedzone miejsca – endpointy /api/visited-places.</summary>
public interface IVisitedPlaceRepository
{
    Task<IReadOnlyList<PlaceDto>> GetAllAsync(Guid userId, CancellationToken ct = default);

    /// <summary>Dodaje miejsce; to samo miejsce (te same współrzędne) dodane ponownie zwraca istniejący wpis.</summary>
    Task<PlaceDto> AddAsync(Guid userId, PlaceDto place, CancellationToken ct = default);

    Task<bool> DeleteAsync(Guid userId, Guid placeId, CancellationToken ct = default);
}

/// <summary>Konta użytkowników – dla logowania i rejestracji (/api/auth/*). Hashowanie hasła robi API (np. BCrypt).</summary>
public interface IUserRepository
{
    /// <summary>Do logowania: zwraca hash hasła do sprawdzenia w API. E-mail bez rozróżniania wielkości liter.</summary>
    Task<UserCredentials?> GetCredentialsByEmailAsync(string email, CancellationToken ct = default);

    Task<UserDto?> GetByIdAsync(Guid userId, CancellationToken ct = default);

    /// <summary>Rejestracja. Rzuca DataConflictException, gdy e-mail jest zajęty.</summary>
    Task<UserDto> CreateAsync(string email, string passwordHash, string? displayName, CancellationToken ct = default);
}
