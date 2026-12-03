using System.Globalization;
using System.Security.Claims;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using TravelAssistant.API.Models.DTOs;
using TravelAssistant.API.Services;
using TravelAssistant.Data;
using TravelAssistant.Data.Entities;

namespace TravelAssistant.API.Controllers;

[ApiController]
[Route("api/[controller]")]
public class TripsController : ControllerBase
{
    // Domyślny użytkownik demo (zgodny z SeedData.DemoUserId), gdy brak tokenu JWT
    private static readonly Guid FallbackUserId = Guid.Parse("11111111-1111-1111-1111-111111111111");

    private readonly AppDbContext _db;
    private readonly ITravelPlannerService _travelPlannerService;

    public TripsController(AppDbContext db, ITravelPlannerService travelPlannerService)
    {
        _db = db;
        _travelPlannerService = travelPlannerService;
    }

    // ---------------- AI / Generator ----------------

    /// <summary>
    /// Generuje spersonalizowany plan podróży za pomocą modelu AI (Structured Outputs).
    /// </summary>
    [HttpPost("generate")]
    [ProducesResponseType(typeof(TripPlanResponseDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<TripPlanResponseDto>> GenerateTripPlan(
        [FromBody] TripRequestDto request,
        CancellationToken cancellationToken)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        try
        {
            var plan = await _travelPlannerService.GenerateTripPlanAsync(request, cancellationToken);
            return Ok(plan);
        }
        catch (Exception ex)
        {
            return StatusCode(StatusCodes.Status502BadGateway, new
            {
                message = "Błąd komunikacji z modułem AI.",
                details = ex.Message
            });
        }
    }

    /// <summary>
    /// Zwraca przykładowy plan podróży (mock) do testów integracji UI bez zużywania tokenów AI.
    /// </summary>
    [HttpPost("mock")]
    [ProducesResponseType(typeof(TripPlanResponseDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public ActionResult<TripPlanResponseDto> GenerateMockTripPlan([FromBody] TripRequestDto request)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        var mockPlan = new TripPlanResponseDto
        {
            Destination = string.IsNullOrWhiteSpace(request.Destination) ? "Kraków, Polska" : request.Destination,
            DestinationSummary = $"Przykładowy {request.DurationDays}-dniowy plan dopasowany do budżetu {request.Budget} PLN ({request.TransportMode}).",
            TotalEstimatedCost = Math.Min(request.Budget, 850m),
            Currency = "PLN",
            Days =
            [
                new DayItineraryDto
                {
                    DayNumber = 1,
                    Theme = "Stare Miasto i Wawel",
                    Activities =
                    [
                        new ActivityItemDto
                        {
                            Time = "09:30",
                            Title = "Zamek Królewski na Wawelu",
                            Description = "Zwiedzanie dziedzińca arkadowego oraz Katedry Wawelskiej.",
                            EstimatedCost = 45,
                            Latitude = 50.0540,
                            Longitude = 19.9354
                        },
                        new ActivityItemDto
                        {
                            Time = "13:00",
                            Title = "Rynek Główny i Sukiennice",
                            Description = "Spacer po Rynku, hejnał z Wieży Mariackiej i obiad w lokalnej restauracji.",
                            EstimatedCost = 80,
                            Latitude = 50.0619,
                            Longitude = 19.9368
                        }
                    ]
                }
            ],
            PackingList = ["Wygodne buty", "Powerbank", "Dokument tożsamości", "Kurtka przeciwdeszczowa"],
            LocalInfo = new LocalInfoDto
            {
                Culture = "Warto rezerwować bilety do głównych muzeów z wyprzedzeniem online.",
                Law = "Zakaz spożywania alkoholu w miejscach publicznych poza wyznaczonymi ogródkami.",
                AverageCosts = "Obiad w restauracji: 45-70 PLN, bilet komunikacji miejskiej (20 min): 4 PLN."
            }
        };

        return Ok(mockPlan);
    }

    // ---------------- Podróże, harmonogram, budżet i pakowanie ----------------

    private Guid GetUserId()
    {
        var raw = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("sub");
        return Guid.TryParse(raw, out var id) ? id : FallbackUserId;
    }

    private static string ComputeStatus(DateOnly? startDate, DateOnly? endDate)
    {
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        if (startDate.HasValue && today < startDate.Value) return "upcoming";
        if (endDate.HasValue && today > endDate.Value) return "past";
        return "ongoing";
    }

    private static string NormalizeCurrency(string? raw, string fallback = "PLN") =>
        string.IsNullOrWhiteSpace(raw) ? fallback : raw.Trim().ToUpperInvariant();

    private static decimal NormalizeNonNegative(decimal value) => value < 0 ? 0 : value;

    private static TripSummaryDto ToSummary(TripPlan p) => new(
        Id: p.Id.ToString(),
        Title: p.Title,
        Location: p.Location ?? p.Destination ?? string.Empty,
        StartDate: (p.StartDate ?? DateOnly.FromDateTime(DateTime.UtcNow)).ToString("yyyy-MM-dd"),
        EndDate: (p.EndDate ?? p.StartDate ?? DateOnly.FromDateTime(DateTime.UtcNow)).ToString("yyyy-MM-dd"),
        Status: ComputeStatus(p.StartDate, p.EndDate),
        ImageUrl: p.ImageUrl ?? string.Empty,
        Lat: p.Lat ?? 0,
        Lng: p.Lng ?? 0,
        Zoom: p.Zoom ?? 10,
        Budget: p.Budget ?? 0,
        Currency: NormalizeCurrency(p.Currency)
    );

    private static TripDto ToTripDto(TripPlan p)
    {
        var s = ToSummary(p);
        var days = p.Days
            .OrderBy(d => d.DayNumber)
            .Select(d => new TripDayDto(
                Id: d.Id.ToString(),
                Date: d.Date.ToString("yyyy-MM-dd"),
                DayNumber: d.DayNumber,
                CustomTitle: d.Title ?? string.Empty,
                Color: d.Color ?? "#2563eb",
                Items: d.Items
                    .OrderBy(i => i.OrderIndex)
                    .Select(i => new ScheduleItemDto(
                        Id: i.Id.ToString(),
                        Title: i.Title,
                        Time: i.StartTime.HasValue ? i.StartTime.Value.ToString("HH:mm") : "12:00",
                        Type: i.Type == "transport" ? "transport" : "activity",
                        Lat: (double)i.Latitude,
                        Lng: (double)i.Longitude,
                        Cost: i.EstimatedCost
                    ))
                    .ToList()
            ))
            .ToList();

        return new TripDto(
            s.Id, s.Title, s.Location, s.StartDate, s.EndDate, s.Status,
            s.ImageUrl, s.Lat, s.Lng, s.Zoom, s.Budget, s.Currency, days
        );
    }

    private static DateOnly ParseDate(string? value, DateOnly fallback) =>
        !string.IsNullOrWhiteSpace(value) &&
        DateOnly.TryParseExact(value, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d)
            ? d
            : fallback;

    private static TimeOnly ParseTime(string? value)
    {
        if (!string.IsNullOrWhiteSpace(value) && TimeOnly.TryParse(value, CultureInfo.InvariantCulture, out var t))
            return t;
        return new TimeOnly(12, 0);
    }

    private static List<TripDay> BuildTripDays(
        Guid planId,
        IReadOnlyList<TripDayDto>? days,
        DateOnly fallbackStart,
        bool freshIds)
    {
        var result = new List<TripDay>();
        if (days is null or { Count: 0 }) return result;

        var usedDayNumbers = new HashSet<int>();
        for (var i = 0; i < days.Count; i++)
        {
            var d = days[i];
            var dayNumber = d.DayNumber > 0 ? d.DayNumber : i + 1;
            while (!usedDayNumbers.Add(dayNumber))
            {
                dayNumber++;
            }

            var dayId = freshIds || string.IsNullOrWhiteSpace(d.Id) || !Guid.TryParse(d.Id, out var parsedDayId)
                ? Guid.NewGuid()
                : parsedDayId;

            var items = (d.Items ?? []).Select((item, idx) =>
            {
                var itemId = freshIds || string.IsNullOrWhiteSpace(item.Id) || !Guid.TryParse(item.Id, out var parsedItemId)
                    ? Guid.NewGuid()
                    : parsedItemId;

                return new TripItem
                {
                    Id = itemId,
                    Title = item.Title,
                    Type = item.Type == "transport" ? "transport" : "activity",
                    StartTime = ParseTime(item.Time),
                    Latitude = (decimal)item.Lat,
                    Longitude = (decimal)item.Lng,
                    EstimatedCost = NormalizeNonNegative(item.Cost),
                    OrderIndex = idx
                };
            }).ToList();

            result.Add(new TripDay
            {
                Id = dayId,
                TripPlanId = planId,
                DayNumber = dayNumber,
                Date = ParseDate(d.Date, fallbackStart.AddDays(i)),
                Title = d.CustomTitle,
                Color = d.Color,
                Items = items
            });
        }

        return result;
    }

    // GET /api/trips
    [HttpGet]
    public async Task<ActionResult<List<TripSummaryDto>>> GetTrips(CancellationToken ct)
    {
        var userId = GetUserId();
        var plans = await _db.TripPlans
            .AsNoTracking()
            .Where(p => p.UserId == userId)
            .OrderByDescending(p => p.CreatedAt)
            .ToListAsync(ct);

        return Ok(plans.Select(ToSummary).ToList());
    }

    // GET /api/trips/{id}
    [HttpGet("{id:guid}")]
    public async Task<ActionResult<TripDto>> GetTrip(Guid id, CancellationToken ct)
    {
        var userId = GetUserId();
        var plan = await _db.TripPlans
            .AsNoTracking()
            .Include(p => p.Days).ThenInclude(d => d.Items)
            .FirstOrDefaultAsync(p => p.Id == id && p.UserId == userId, ct);

        if (plan is null) return NotFound();
        return Ok(ToTripDto(plan));
    }

    // POST /api/trips
    [HttpPost]
    public async Task<ActionResult<TripDto>> CreateTrip([FromBody] CreateTripRequest body, CancellationToken ct)
    {
        var userId = GetUserId();
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var startDate = ParseDate(body.StartDate, today);
        var endDate = ParseDate(body.EndDate, startDate);
        if (endDate < startDate) endDate = startDate;

        var planId = Guid.NewGuid();
        var trimmedLocation = body.Location?.Trim();

        var plan = new TripPlan
        {
            Id = planId,
            UserId = userId,
            Title = string.IsNullOrWhiteSpace(body.Title) ? $"Wyjazd – {trimmedLocation}" : body.Title.Trim(),
            Location = trimmedLocation,
            Destination = trimmedLocation,
            ImageUrl = body.ImageUrl,
            Lat = body.Lat,
            Lng = body.Lng,
            Zoom = body.Zoom ?? 11,
            StartDate = startDate,
            EndDate = endDate,
            Budget = NormalizeNonNegative(body.Budget ?? 0),
            Currency = NormalizeCurrency(body.Currency)
        };

        foreach (var day in BuildTripDays(planId, body.Days, startDate, freshIds: false))
        {
            plan.Days.Add(day);
        }

        _db.TripPlans.Add(plan);
        await _db.SaveChangesAsync(ct);

        return CreatedAtAction(nameof(GetTrip), new { id = plan.Id }, ToTripDto(plan));
    }

    // PUT /api/trips/{id}
    [HttpPut("{id:guid}")]
    public async Task<ActionResult<TripDto>> UpdateTrip(Guid id, [FromBody] UpdateTripRequest body, CancellationToken ct)
    {
        var userId = GetUserId();
        var plan = await _db.TripPlans
            .Include(p => p.Days).ThenInclude(d => d.Items)
            .FirstOrDefaultAsync(p => p.Id == id && p.UserId == userId, ct);

        if (plan is null) return NotFound();

        if (body.Title is not null) plan.Title = body.Title.Trim();
        if (body.Location is not null)
        {
            var loc = body.Location.Trim();
            plan.Location = loc;
            plan.Destination = loc;
        }
        if (body.StartDate is not null)
            plan.StartDate = ParseDate(body.StartDate, plan.StartDate ?? DateOnly.FromDateTime(DateTime.UtcNow));
        if (body.EndDate is not null)
            plan.EndDate = ParseDate(body.EndDate, plan.EndDate ?? plan.StartDate ?? DateOnly.FromDateTime(DateTime.UtcNow));
        if (plan.StartDate.HasValue && plan.EndDate.HasValue && plan.EndDate < plan.StartDate)
            plan.EndDate = plan.StartDate;
        if (body.ImageUrl is not null) plan.ImageUrl = body.ImageUrl;
        if (body.Lat.HasValue) plan.Lat = body.Lat.Value;
        if (body.Lng.HasValue) plan.Lng = body.Lng.Value;
        if (body.Zoom.HasValue) plan.Zoom = body.Zoom.Value;
        if (body.Budget.HasValue) plan.Budget = NormalizeNonNegative(body.Budget.Value);
        if (!string.IsNullOrWhiteSpace(body.Currency)) plan.Currency = NormalizeCurrency(body.Currency);

        await _db.SaveChangesAsync(ct);
        return Ok(ToTripDto(plan));
    }

    // DELETE /api/trips/{id}
    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> DeleteTrip(Guid id, CancellationToken ct)
    {
        var userId = GetUserId();
        var plan = await _db.TripPlans.FirstOrDefaultAsync(p => p.Id == id && p.UserId == userId, ct);
        if (plan is null) return NotFound();

        _db.TripPlans.Remove(plan);
        await _db.SaveChangesAsync(ct);
        return NoContent();
    }

    // PUT /api/trips/{id}/days
    [HttpPut("{id:guid}/days")]
    public async Task<IActionResult> SaveDays(Guid id, [FromBody] List<TripDayDto> days, CancellationToken ct)
    {
        var userId = GetUserId();
        var plan = await _db.TripPlans
            .FirstOrDefaultAsync(p => p.Id == id && p.UserId == userId, ct);

        if (plan is null) return NotFound();

        await using var tx = await _db.Database.BeginTransactionAsync(ct);

        await _db.TripDays
            .Where(d => d.TripPlanId == plan.Id)
            .ExecuteDeleteAsync(ct);

        var fallbackStart = plan.StartDate ?? DateOnly.FromDateTime(DateTime.UtcNow);
        var builtDays = BuildTripDays(plan.Id, days ?? [], fallbackStart, freshIds: true);
        _db.TripDays.AddRange(builtDays);

        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);

        return NoContent();
    }

    // GET /api/trips/{id}/budget
    [HttpGet("{id:guid}/budget")]
    public async Task<ActionResult<TripBudgetDto>> GetBudget(Guid id, CancellationToken ct)
    {
        var userId = GetUserId();
        var plan = await _db.TripPlans
            .AsNoTracking()
            .Include(p => p.BudgetItems)
            .FirstOrDefaultAsync(p => p.Id == id && p.UserId == userId, ct);

        if (plan is null) return NotFound();

        var currency = NormalizeCurrency(plan.Currency);
        var items = plan.BudgetItems
            .OrderBy(b => b.OrderIndex)
            .Select(b => new BudgetItemDto(
                Id: b.Id.ToString(),
                Title: b.Title,
                Category: b.Category,
                Cost: b.Cost,
                Currency: NormalizeCurrency(b.Currency, currency)
            ))
            .ToList();

        return Ok(new TripBudgetDto(plan.Budget ?? 0, currency, items));
    }

    // PUT /api/trips/{id}/budget
    [HttpPut("{id:guid}/budget")]
    public async Task<IActionResult> SaveBudget(Guid id, [FromBody] TripBudgetDto body, CancellationToken ct)
    {
        var userId = GetUserId();
        var plan = await _db.TripPlans
            .FirstOrDefaultAsync(p => p.Id == id && p.UserId == userId, ct);

        if (plan is null) return NotFound();

        await using var tx = await _db.Database.BeginTransactionAsync(ct);

        plan.Budget = NormalizeNonNegative(body.TotalBudget);
        if (!string.IsNullOrWhiteSpace(body.Currency))
            plan.Currency = NormalizeCurrency(body.Currency);

        await _db.BudgetItems
            .Where(b => b.TripPlanId == plan.Id)
            .ExecuteDeleteAsync(ct);

        var defaultCurrency = NormalizeCurrency(plan.Currency);
        var incoming = body.FixedExpenses ?? [];
        for (var i = 0; i < incoming.Count; i++)
        {
            var item = incoming[i];
            _db.BudgetItems.Add(new BudgetItem
            {
                Id = Guid.NewGuid(),
                TripPlanId = plan.Id,
                Title = item.Title,
                Category = string.IsNullOrWhiteSpace(item.Category) ? "Inne" : item.Category.Trim(),
                Cost = NormalizeNonNegative(item.Cost),
                Currency = NormalizeCurrency(item.Currency, defaultCurrency),
                OrderIndex = i
            });
        }

        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);

        return NoContent();
    }

    // GET /api/trips/{id}/packing
    [HttpGet("{id:guid}/packing")]
    public async Task<ActionResult<List<PackingItemDto>>> GetPacking(Guid id, CancellationToken ct)
    {
        var userId = GetUserId();
        var exists = await _db.TripPlans.AsNoTracking().AnyAsync(p => p.Id == id && p.UserId == userId, ct);
        if (!exists) return NotFound();

        var items = await _db.PackingListItems
            .AsNoTracking()
            .Where(x => x.TripPlanId == id)
            .OrderBy(x => x.OrderIndex)
            .Select(x => new PackingItemDto(x.Id.ToString(), x.ItemName, x.IsPacked))
            .ToListAsync(ct);

        return Ok(items);
    }

    // PUT /api/trips/{id}/packing
    [HttpPut("{id:guid}/packing")]
    public async Task<IActionResult> SavePacking(Guid id, [FromBody] List<PackingItemDto> items, CancellationToken ct)
    {
        var userId = GetUserId();
        var plan = await _db.TripPlans
            .FirstOrDefaultAsync(p => p.Id == id && p.UserId == userId, ct);

        if (plan is null) return NotFound();

        await using var tx = await _db.Database.BeginTransactionAsync(ct);

        await _db.PackingListItems
            .Where(x => x.TripPlanId == plan.Id)
            .ExecuteDeleteAsync(ct);

        var incoming = items ?? [];
        for (var i = 0; i < incoming.Count; i++)
        {
            var item = incoming[i];
            _db.PackingListItems.Add(new PackingListItem
            {
                Id = Guid.NewGuid(),
                TripPlanId = plan.Id,
                Category = "Inne",
                ItemName = item.Text,
                IsPacked = item.Packed,
                OrderIndex = i
            });
        }

        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);

        return NoContent();
    }
}

// --- DTOs dopasowane do kontraktów frontendu ---

public record ScheduleItemDto(
    string Id,
    string Title,
    string Time,
    string Type,
    double Lat,
    double Lng,
    decimal Cost
);

public record TripDayDto(
    string Id,
    string Date,
    int DayNumber,
    string CustomTitle,
    string Color,
    List<ScheduleItemDto>? Items
);

public record TripSummaryDto(
    string Id,
    string Title,
    string Location,
    string StartDate,
    string EndDate,
    string Status,
    string ImageUrl,
    double Lat,
    double Lng,
    int Zoom,
    decimal Budget,
    string Currency
);

public record TripDto(
    string Id,
    string Title,
    string Location,
    string StartDate,
    string EndDate,
    string Status,
    string ImageUrl,
    double Lat,
    double Lng,
    int Zoom,
    decimal Budget,
    string Currency,
    List<TripDayDto> Days
);

public record CreateTripRequest(
    string? Title,
    string? Location,
    string? StartDate,
    string? EndDate,
    string? ImageUrl,
    double? Lat,
    double? Lng,
    int? Zoom,
    decimal? Budget,
    string? Currency,
    List<TripDayDto>? Days
);

public record UpdateTripRequest(
    string? Title,
    string? Location,
    string? StartDate,
    string? EndDate,
    string? ImageUrl,
    double? Lat,
    double? Lng,
    int? Zoom,
    decimal? Budget,
    string? Currency
);

public record BudgetItemDto(
    string Id,
    string Title,
    string Category,
    decimal Cost,
    string Currency
);

public record TripBudgetDto(
    decimal TotalBudget,
    string Currency,
    List<BudgetItemDto>? FixedExpenses
);

public record PackingItemDto(
    string Id,
    string Text,
    bool Packed
);