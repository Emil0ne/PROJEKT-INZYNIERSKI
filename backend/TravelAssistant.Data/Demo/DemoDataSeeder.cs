using System.Reflection;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using TravelAssistant.Data.Contracts;
using TravelAssistant.Data.Repositories;

namespace TravelAssistant.Data.Demo;

/// <summary>
/// Wstawia dane demo konta demo@travel.local – te same 3 podróże co we froncie (frontend/src/mocks/trips.ts),
/// z pliku dane_demo_podrozy.json przygotowanego przez Emila (atrakcje, bilety, koszty, budżet, lista rzeczy).
///
/// Podróże oznaczone w pliku jako trwające ("ongoing", np. Barcelona) dostają daty liczone od dziś
/// (start = wczoraj), więc na każdej prezentacji są w trakcie i mają prognozę pogody.
/// Dane wstawiane są przez repozytoria – przechodzą tę samą walidację co dane z frontu.
/// </summary>
public class DemoDataSeeder
{
    public static readonly Guid DemoUserId = SeedData.DemoUserId;
    private const string ResourceName = "TravelAssistant.Data.Demo.dane_demo_podrozy.json";
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private readonly AppDbContext _db;
    private readonly ITripRepository _trips;
    private readonly IVisitedPlaceRepository _places;
    private readonly TimeProvider _time;

    public DemoDataSeeder(AppDbContext db, ITripRepository trips, IVisitedPlaceRepository places, TimeProvider time)
    {
        _db = db;
        _trips = trips;
        _places = places;
        _time = time;
    }

    /// <summary>
    /// Wstawia dane demo, jeśli konto demo nie ma jeszcze żadnej podróży (bezpieczne do wywołania przy każdym starcie).
    /// reset = true: najpierw usuwa podróże i odwiedzone miejsca konta demo (przywrócenie stanu przed prezentacją).
    /// Zwraca liczbę utworzonych podróży (0 = nic nie zrobiono).
    /// </summary>
    public async Task<int> SeedAsync(bool reset = false, CancellationToken ct = default)
    {
        if (!await _db.Users.AnyAsync(u => u.Id == DemoUserId, ct))
            return 0;   // konto demo tworzy migracja – bez niego nie ma do kogo przypisać danych

        if (reset)
        {
            await _db.TripPlans.Where(p => p.UserId == DemoUserId).ExecuteDeleteAsync(ct);
            await _db.VisitedPlaces.Where(v => v.UserId == DemoUserId).ExecuteDeleteAsync(ct);
        }
        else if (await _db.TripPlans.AnyAsync(p => p.UserId == DemoUserId, ct))
        {
            return 0;
        }

        var data = Load();
        var today = DateOnly.FromDateTime(_time.GetLocalNow().DateTime);
        var created = 0;

        foreach (var (demoId, trip) in data.Trips.OrderBy(t => t.Key, StringComparer.Ordinal))
        {
            var shift = trip.Status == TripStatus.Ongoing && trip.StartDate is { } start
                ? today.AddDays(-1).DayNumber - start.DayNumber
                : 0;

            var saved = await _trips.CreateTripAsync(DemoUserId, new TripInput
            {
                Title = trip.Title,
                Location = trip.Location,
                StartDate = trip.StartDate?.AddDays(shift),
                EndDate = trip.EndDate?.AddDays(shift),
                ImageUrl = trip.ImageUrl,
                Lat = trip.Lat,
                Lng = trip.Lng,
                Zoom = trip.Zoom,
                Budget = trip.Budget,
                Currency = trip.Currency,
                Days = trip.Days.Select(d => d with { Date = d.Date.AddDays(shift) }).ToList(),
            }, ct);
            var tripId = Guid.Parse(saved.Id);

            if (data.Budgets.TryGetValue(demoId, out var budget))
                await _trips.SaveBudgetAsync(DemoUserId, tripId, budget, ct);
            if (data.Packing.TryGetValue(demoId, out var packing))
                await _trips.SavePackingAsync(DemoUserId, tripId, packing, ct);
            created++;
        }

        foreach (var place in data.VisitedPlaces)
            await _places.AddAsync(DemoUserId, place, ct);

        return created;
    }

    private sealed record DemoFile(
        Dictionary<string, TripDto> Trips,
        Dictionary<string, TripBudgetDto> Budgets,
        Dictionary<string, List<PackingItemDto>> Packing,
        List<PlaceDto> VisitedPlaces);

    /// <summary>Czyta plik JSON wbudowany w bibliotekę (sekcje nazwane jak endpointy frontu).</summary>
    private static DemoFile Load()
    {
        using var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream(ResourceName)
            ?? throw new InvalidOperationException($"Brak zasobu {ResourceName} w TravelAssistant.Data.");
        using var doc = JsonDocument.Parse(stream);
        var root = doc.RootElement;

        T Section<T>(string name) where T : new() =>
            root.TryGetProperty(name, out var element) ? element.Deserialize<T>(Json) ?? new T() : new T();

        return new DemoFile(
            Section<Dictionary<string, TripDto>>("GET /api/trips/{id}"),
            Section<Dictionary<string, TripBudgetDto>>("GET /api/trips/{id}/budget"),
            Section<Dictionary<string, List<PackingItemDto>>>("GET /api/trips/{id}/packing"),
            Section<List<PlaceDto>>("GET /api/visited-places"));
    }
}
