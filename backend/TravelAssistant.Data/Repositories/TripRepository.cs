using Microsoft.EntityFrameworkCore;
using TravelAssistant.Data.Contracts;
using TravelAssistant.Data.Entities;

namespace TravelAssistant.Data.Repositories;

public class TripRepository : ITripRepository
{
    private readonly AppDbContext _db;
    private readonly TimeProvider _time;

    public TripRepository(AppDbContext db, TimeProvider time)
    {
        _db = db;
        _time = time;
    }

    private DateOnly Today => DateOnly.FromDateTime(_time.GetLocalNow().DateTime);

    /// <summary>Podróż należąca do użytkownika (do zmian – śledzona przez EF).</summary>
    private Task<TripPlan?> FindOwnedAsync(Guid userId, Guid tripId, CancellationToken ct) =>
        _db.TripPlans.FirstOrDefaultAsync(p => p.Id == tripId && p.UserId == userId, ct);

    private Task<bool> IsOwnedAsync(Guid userId, Guid tripId, CancellationToken ct) =>
        _db.TripPlans.AnyAsync(p => p.Id == tripId && p.UserId == userId, ct);

    // ------------------------------------------------------------------
    //  Podróże
    // ------------------------------------------------------------------

    public async Task<IReadOnlyList<TripSummaryDto>> GetTripsAsync(Guid userId, CancellationToken ct = default)
    {
        var today = Today;
        var trips = await _db.TripPlans
            .AsNoTracking()
            .Where(p => p.UserId == userId)
            .ToListAsync(ct);

        return trips
            .Select(p => Map.ToSummary(p, today))
            .OrderBy(t => TripStatus.SortOrder(t.Status))
            .ThenBy(t => t.StartDate)
            .ToList();
    }

    public async Task<TripDto?> GetTripAsync(Guid userId, Guid tripId, CancellationToken ct = default)
    {
        var trip = await _db.TripPlans
            .AsNoTracking()
            .AsSplitQuery()
            .Include(p => p.Days).ThenInclude(d => d.Items)
            .FirstOrDefaultAsync(p => p.Id == tripId && p.UserId == userId, ct);

        return trip is null ? null : Map.ToTrip(trip, Today);
    }

    public async Task<TripDto> CreateTripAsync(Guid userId, TripInput input, CancellationToken ct = default)
    {
        Validate.Dates(input.StartDate, input.EndDate);
        if (input.Lat is not null && input.Lng is not null) Validate.Coordinates(input.Lat.Value, input.Lng.Value, "Podróż");

        var trip = new TripPlan
        {
            Id = Guid.NewGuid(),
            UserId = userId,
            Title = Validate.Title(input.Title, "Podróż"),
            Location = input.Location?.Trim(),
            ImageUrl = input.ImageUrl,
            Lat = input.Lat,
            Lng = input.Lng,
            Zoom = input.Zoom,
            StartDate = input.StartDate,
            EndDate = input.EndDate,
            Budget = input.Budget is null ? null : Validate.Money(input.Budget.Value, "Budżet"),
            Currency = Validate.Currency(input.Currency),
        };
        if (input.Days is { Count: > 0 })
            trip.Days = Map.ToDayEntities(trip.Id, input.Days);

        _db.TripPlans.Add(trip);
        await _db.SaveChangesAsync(ct);

        return (await GetTripAsync(userId, trip.Id, ct))!;
    }

    public async Task<TripDto?> UpdateTripAsync(Guid userId, Guid tripId, TripInput fields, CancellationToken ct = default)
    {
        var trip = await FindOwnedAsync(userId, tripId, ct);
        if (trip is null) return null;

        if (fields.Title is not null) trip.Title = Validate.Title(fields.Title, "Podróż");
        if (fields.Location is not null) trip.Location = fields.Location.Trim();
        if (fields.ImageUrl is not null) trip.ImageUrl = fields.ImageUrl;
        if (fields.Lat is not null) trip.Lat = fields.Lat;
        if (fields.Lng is not null) trip.Lng = fields.Lng;
        if (fields.Zoom is not null) trip.Zoom = fields.Zoom;
        if (fields.StartDate is not null) trip.StartDate = fields.StartDate;
        if (fields.EndDate is not null) trip.EndDate = fields.EndDate;
        if (fields.Budget is not null) trip.Budget = Validate.Money(fields.Budget.Value, "Budżet");
        if (fields.Currency is not null) trip.Currency = Validate.Currency(fields.Currency);

        Validate.Dates(trip.StartDate, trip.EndDate);
        if (trip.Lat is not null && trip.Lng is not null) Validate.Coordinates(trip.Lat.Value, trip.Lng.Value, "Podróż");

        await _db.SaveChangesAsync(ct);
        return await GetTripAsync(userId, tripId, ct);
    }

    public async Task<bool> DeleteTripAsync(Guid userId, Guid tripId, CancellationToken ct = default)
    {
        // Dni, punkty, budżet i lista rzeczy usuwa baza (ON DELETE CASCADE)
        var deleted = await _db.TripPlans
            .Where(p => p.Id == tripId && p.UserId == userId)
            .ExecuteDeleteAsync(ct);
        return deleted > 0;
    }

    // ------------------------------------------------------------------
    //  Harmonogram – zapis całości w jednej transakcji
    // ------------------------------------------------------------------

    public async Task<bool> SaveDaysAsync(Guid userId, Guid tripId, IReadOnlyList<TripDayDto> days, CancellationToken ct = default)
    {
        if (!await IsOwnedAsync(userId, tripId, ct)) return false;
        var newDays = Map.ToDayEntities(tripId, days);   // walidacja przed jakąkolwiek zmianą w bazie

        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        await _db.TripDays.Where(d => d.TripPlanId == tripId).ExecuteDeleteAsync(ct);   // punkty: CASCADE
        _db.TripDays.AddRange(newDays);
        await _db.SaveChangesAsync(ct);
        await TouchTripAsync(tripId, ct);
        await tx.CommitAsync(ct);
        return true;
    }

    // ------------------------------------------------------------------
    //  Budżet
    // ------------------------------------------------------------------

    public async Task<TripBudgetDto?> GetBudgetAsync(Guid userId, Guid tripId, CancellationToken ct = default)
    {
        var trip = await _db.TripPlans
            .AsNoTracking()
            .Include(p => p.BudgetItems)
            .FirstOrDefaultAsync(p => p.Id == tripId && p.UserId == userId, ct);
        if (trip is null) return null;

        return new TripBudgetDto
        {
            TotalBudget = trip.Budget ?? 0m,
            Currency = trip.Currency.Trim(),
            FixedExpenses = trip.BudgetItems.OrderBy(b => b.OrderIndex).Select(Map.ToBudgetItem).ToList(),
        };
    }

    public async Task<bool> SaveBudgetAsync(Guid userId, Guid tripId, TripBudgetDto budget, CancellationToken ct = default)
    {
        var trip = await FindOwnedAsync(userId, tripId, ct);
        if (trip is null) return false;

        var currency = Validate.Currency(budget.Currency);
        var items = (budget.FixedExpenses ?? Array.Empty<BudgetItemDto>())
            .Select((e, index) =>
            {
                var what = $"Koszt {index + 1}";
                return new BudgetItem
                {
                    Id = Guid.NewGuid(),
                    TripPlanId = tripId,
                    Title = Validate.Title(e.Title, what),
                    Category = Validate.BudgetCategory(e.Category),
                    Cost = Validate.Money(e.Cost, what),
                    Currency = Validate.Currency(string.IsNullOrWhiteSpace(e.Currency) ? currency : e.Currency),
                    OrderIndex = index,
                };
            })
            .ToList();

        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        trip.Budget = Validate.Money(budget.TotalBudget, "Budżet");
        trip.Currency = currency;
        await _db.BudgetItems.Where(b => b.TripPlanId == tripId).ExecuteDeleteAsync(ct);
        _db.BudgetItems.AddRange(items);
        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return true;
    }

    // ------------------------------------------------------------------
    //  Lista rzeczy do spakowania
    // ------------------------------------------------------------------

    public async Task<IReadOnlyList<PackingItemDto>?> GetPackingAsync(Guid userId, Guid tripId, CancellationToken ct = default)
    {
        if (!await IsOwnedAsync(userId, tripId, ct)) return null;

        var items = await _db.PackingListItems
            .AsNoTracking()
            .Where(p => p.TripPlanId == tripId)
            .OrderBy(p => p.OrderIndex)
            .ToListAsync(ct);
        return items.Select(Map.ToPacking).ToList();
    }

    public async Task<bool> SavePackingAsync(Guid userId, Guid tripId, IReadOnlyList<PackingItemDto> items, CancellationToken ct = default)
    {
        if (!await IsOwnedAsync(userId, tripId, ct)) return false;

        var entities = items
            .Select((p, index) => new PackingListItem
            {
                Id = Guid.NewGuid(),
                TripPlanId = tripId,
                ItemName = Validate.Title(p.Text, $"Rzecz {index + 1}"),
                IsPacked = p.Packed,
                Category = "Inne",
                OrderIndex = index,
            })
            .ToList();

        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        await _db.PackingListItems.Where(p => p.TripPlanId == tripId).ExecuteDeleteAsync(ct);
        _db.PackingListItems.AddRange(entities);
        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return true;
    }

    // ------------------------------------------------------------------
    //  Plan wygenerowany przez AI
    // ------------------------------------------------------------------

    public async Task<TripDto> SaveGeneratedPlanAsync(Guid userId, GeneratedPlanInput plan, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(plan.Destination) && string.IsNullOrWhiteSpace(plan.Title))
            throw new DataValidationException("Plan AI: brak celu podróży.");
        if (plan.Days.Count == 0)
            throw new DataValidationException("Plan AI: brak dni w harmonogramie.");

        var currency = Validate.Currency(plan.Currency);
        var tripId = Guid.NewGuid();

        TripRequest? request = null;
        if (plan.Request is { } r)
        {
            Validate.Dates(r.StartDate, r.EndDate);
            var interests = r.Interests.Select(i => i.Trim().ToLowerInvariant()).Distinct().ToArray();
            var unknown = interests.FirstOrDefault(i => i is not ("monuments" or "food" or "nature" or "museums" or "nightlife"));
            if (unknown is not null) throw new DataValidationException($"Nieznane zainteresowanie '{unknown}'.");
            if (r.Pace is not null && r.Pace is not ("relaxed" or "balanced" or "intensive"))
                throw new DataValidationException($"Nieznane tempo '{r.Pace}' (relaxed, balanced, intensive).");

            request = new TripRequest
            {
                Id = Guid.NewGuid(),
                UserId = userId,
                Origin = r.Origin,
                Budget = r.Budget is null ? null : Validate.Money(r.Budget.Value, "Budżet"),
                Currency = Validate.Currency(r.Currency),
                StartDate = r.StartDate,
                EndDate = r.EndDate,
                TransportMode = r.TransportMode,
                Companion = r.Companion,
                Pace = r.Pace,
                Notes = r.Notes,
                Interests = interests,
            };
        }

        // Dni AI → format harmonogramu (data = start + numer dnia - 1)
        var days = plan.Days
            .OrderBy(d => d.DayNumber)
            .Select(d => new TripDayDto
            {
                DayNumber = d.DayNumber,
                Date = plan.StartDate.AddDays(Math.Max(d.DayNumber, 1) - 1),
                CustomTitle = d.Theme,
                Items = d.Activities.Select(a => new ScheduleItemDto
                {
                    Title = a.Title,
                    Time = a.Time,
                    Type = a.Type,
                    Lat = a.Latitude,
                    Lng = a.Longitude,
                    Cost = a.EstimatedCost,
                }).ToList(),
            })
            .ToList();

        var trip = new TripPlan
        {
            Id = tripId,
            UserId = userId,
            TripRequestId = request?.Id,
            Title = Validate.Title(plan.Title ?? $"Podróż: {plan.Destination}", "Plan AI"),
            Location = plan.Location ?? plan.Destination,
            Lat = plan.Lat,
            Lng = plan.Lng,
            Zoom = plan.Zoom,
            StartDate = plan.StartDate,
            EndDate = days.Max(d => d.Date),
            Budget = plan.Budget is null ? null : Validate.Money(plan.Budget.Value, "Budżet"),
            Currency = currency,
            Destination = plan.Destination,
            Summary = plan.DestinationSummary,
            TotalEstimatedCost = Validate.Money(plan.TotalEstimatedCost, "Koszt planu"),
            RawLlmResponse = Validate.Json(plan.RawLlmResponseJson, "Odpowiedź AI"),
            LocalInfo = Validate.Json(plan.LocalInfoJson, "Informacje lokalne"),
            Model = plan.Model,
            GenerationMs = plan.GenerationMs,
            Days = Map.ToDayEntities(tripId, days),
            PackingItems = plan.PackingList
                .Where(p => !string.IsNullOrWhiteSpace(p))
                .Select((p, index) => new PackingListItem
                {
                    Id = Guid.NewGuid(),
                    ItemName = Validate.Title(p, $"Rzecz {index + 1}"),
                    Category = "Inne",
                    OrderIndex = index,
                })
                .ToList(),
        };

        // Jedna transakcja: albo zapisuje się cały plan, albo nic
        if (request is not null) _db.TripRequests.Add(request);
        _db.TripPlans.Add(trip);
        await _db.SaveChangesAsync(ct);

        return (await GetTripAsync(userId, tripId, ct))!;
    }

    /// <summary>Aktualizuje updated_at podróży po zmianie harmonogramu.</summary>
    private Task<int> TouchTripAsync(Guid tripId, CancellationToken ct) =>
        _db.TripPlans
            .Where(p => p.Id == tripId)
            .ExecuteUpdateAsync(s => s.SetProperty(p => p.UpdatedAt, DateTimeOffset.UtcNow), ct);
}
