using Microsoft.EntityFrameworkCore;
using TravelAssistant.Data.Contracts;

namespace TravelAssistant.Data.Tests;

[Collection("db")]
public class TripRepositoryTests
{
    private readonly DatabaseFixture _fx;

    public TripRepositoryTests(DatabaseFixture fx) => _fx = fx;

    private static TripInput NewTrip(string title = "Weekend w Rzymie", DateOnly? start = null, DateOnly? end = null) => new()
    {
        Title = title,
        Location = "Rzym, Włochy",
        StartDate = start ?? new DateOnly(2027, 7, 1),
        EndDate = end ?? new DateOnly(2027, 7, 3),
        Lat = 41.9028,
        Lng = 12.4964,
        Zoom = 12,
        Budget = 3000m,
        Currency = "pln",
        ImageUrl = "https://example.com/rzym.jpg",
    };

    private static List<TripDayDto> TwoDays() => new()
    {
        new TripDayDto
        {
            Id = "d-front-1", DayNumber = 1, Date = new DateOnly(2027, 7, 1), CustomTitle = "Starożytny Rzym", Color = "#10b981",
            Items = new List<ScheduleItemDto>
            {
                new() { Id = "i-front-1", Title = "Koloseum", Time = "09:30", Type = "activity", Lat = 41.8902, Lng = 12.4922, Cost = 90m },
                new() { Id = "i-front-2", Title = "Forum Romanum", Time = "12:00", Type = "activity", Lat = 41.8925, Lng = 12.4853, Cost = 0m },
            },
        },
        new TripDayDto
        {
            Id = "d-front-2", DayNumber = 2, Date = new DateOnly(2027, 7, 2), CustomTitle = "Watykan",
            Items = new List<ScheduleItemDto>
            {
                new() { Id = "i-front-3", Title = "Metro do Watykanu", Time = "08:45", Type = "transport", Lat = 41.9067, Lng = 12.4547, Cost = 7m },
            },
        },
    };

    [Fact]
    public async Task Utworzenie_podrozy_z_harmonogramem_i_odczyt()
    {
        var userId = await _fx.CreateUserAsync();
        await using var db = _fx.CreateContext();
        var repo = _fx.Trips(db);

        var created = await repo.CreateTripAsync(userId, NewTrip() with { Days = TwoDays() });
        var read = await repo.GetTripAsync(userId, Guid.Parse(created.Id));

        Assert.NotNull(read);
        Assert.Equal("Weekend w Rzymie", read!.Title);
        Assert.Equal("PLN", read.Currency);                       // waluta znormalizowana
        Assert.Equal(TripStatus.Upcoming, read.Status);           // lipiec 2027 > "dziś" (15.06.2027)
        Assert.Equal(2, read.Days.Count);
        Assert.Equal(new[] { "Koloseum", "Forum Romanum" }, read.Days[0].Items.Select(i => i.Title));
        Assert.Equal("09:30", read.Days[0].Items[0].Time);
        Assert.Equal("transport", read.Days[1].Items[0].Type);
        Assert.Equal(41.8902, read.Days[0].Items[0].Lat, 6);
        Assert.Equal("#2563eb", read.Days[1].Color);               // domyślny kolor dla dnia 2
        Assert.True(Guid.TryParse(read.Days[0].Items[0].Id, out _)); // id z frontu zamienione na UUID
    }

    [Fact]
    public async Task Status_podrozy_liczony_z_dat_i_sortowanie_listy()
    {
        var userId = await _fx.CreateUserAsync();
        await using var db = _fx.CreateContext();
        var repo = _fx.Trips(db);

        await repo.CreateTripAsync(userId, NewTrip("Zakończona", new DateOnly(2027, 1, 10), new DateOnly(2027, 1, 12)));
        await repo.CreateTripAsync(userId, NewTrip("Nadchodząca", new DateOnly(2027, 8, 1), new DateOnly(2027, 8, 5)));
        await repo.CreateTripAsync(userId, NewTrip("Trwająca", new DateOnly(2027, 6, 14), new DateOnly(2027, 6, 16)));

        var list = await repo.GetTripsAsync(userId);

        Assert.Equal(new[] { "Trwająca", "Nadchodząca", "Zakończona" }, list.Select(t => t.Title));
        Assert.Equal(new[] { TripStatus.Ongoing, TripStatus.Upcoming, TripStatus.Past }, list.Select(t => t.Status));
    }

    [Fact]
    public async Task Uzytkownik_nie_widzi_i_nie_zmienia_cudzej_podrozy()
    {
        var owner = await _fx.CreateUserAsync();
        var stranger = await _fx.CreateUserAsync();
        await using var db = _fx.CreateContext();
        var repo = _fx.Trips(db);
        var trip = await repo.CreateTripAsync(owner, NewTrip() with { Days = TwoDays() });
        var tripId = Guid.Parse(trip.Id);

        Assert.Null(await repo.GetTripAsync(stranger, tripId));
        Assert.Empty(await repo.GetTripsAsync(stranger));
        Assert.Null(await repo.UpdateTripAsync(stranger, tripId, new TripInput { Title = "Przejęta" }));
        Assert.False(await repo.SaveDaysAsync(stranger, tripId, new List<TripDayDto>()));
        Assert.Null(await repo.GetBudgetAsync(stranger, tripId));
        Assert.False(await repo.DeleteTripAsync(stranger, tripId));

        var stillThere = await repo.GetTripAsync(owner, tripId);
        Assert.Equal("Weekend w Rzymie", stillThere!.Title);
        Assert.Equal(2, stillThere.Days.Count);
    }

    [Fact]
    public async Task Zapis_harmonogramu_zastepuje_calosc_przeniesienie_punktu_miedzy_dniami()
    {
        var userId = await _fx.CreateUserAsync();
        await using var db = _fx.CreateContext();
        var repo = _fx.Trips(db);
        var trip = await repo.CreateTripAsync(userId, NewTrip() with { Days = TwoDays() });
        var tripId = Guid.Parse(trip.Id);

        // Drag&drop: "Forum Romanum" przeniesione z dnia 1 na początek dnia 2
        var day1 = trip.Days[0];
        var day2 = trip.Days[1];
        var moved = day1.Items[1];
        var newSchedule = new List<TripDayDto>
        {
            day1 with { Items = new List<ScheduleItemDto> { day1.Items[0] } },
            day2 with { Items = new List<ScheduleItemDto> { moved, day2.Items[0] } },
        };

        Assert.True(await repo.SaveDaysAsync(userId, tripId, newSchedule));

        await using var check = _fx.CreateContext();
        var read = await _fx.Trips(check).GetTripAsync(userId, tripId);
        Assert.Single(read!.Days[0].Items);
        Assert.Equal(new[] { "Forum Romanum", "Metro do Watykanu" }, read.Days[1].Items.Select(i => i.Title));
        Assert.Equal(3, await check.TripItems.CountAsync(i => i.TripDay.TripPlanId == tripId));   // brak starych wierszy
    }

    [Fact]
    public async Task Bledny_harmonogram_jest_odrzucany_a_stary_zostaje()
    {
        var userId = await _fx.CreateUserAsync();
        await using var db = _fx.CreateContext();
        var repo = _fx.Trips(db);
        var trip = await repo.CreateTripAsync(userId, NewTrip() with { Days = TwoDays() });
        var tripId = Guid.Parse(trip.Id);

        var badType = TwoDays();
        badType[0] = badType[0] with
        {
            Items = new List<ScheduleItemDto> { new() { Title = "Rakieta", Type = "rocket", Lat = 41.9, Lng = 12.5 } },
        };
        await Assert.ThrowsAsync<DataValidationException>(() => repo.SaveDaysAsync(userId, tripId, badType));

        var duplicateDay = TwoDays();
        duplicateDay[1] = duplicateDay[1] with { DayNumber = 1 };
        await Assert.ThrowsAsync<DataValidationException>(() => repo.SaveDaysAsync(userId, tripId, duplicateDay));

        var badCoords = TwoDays();
        badCoords[0] = badCoords[0] with
        {
            Items = new List<ScheduleItemDto> { new() { Title = "Poza mapą", Lat = 123, Lng = 12.5 } },
        };
        await Assert.ThrowsAsync<DataValidationException>(() => repo.SaveDaysAsync(userId, tripId, badCoords));

        await using var check = _fx.CreateContext();
        var read = await _fx.Trips(check).GetTripAsync(userId, tripId);
        Assert.Equal(3, read!.Days.Sum(d => d.Items.Count));       // harmonogram bez zmian
    }

    [Fact]
    public async Task Aktualizacja_zmienia_tylko_podane_pola()
    {
        var userId = await _fx.CreateUserAsync();
        await using var db = _fx.CreateContext();
        var repo = _fx.Trips(db);
        var trip = await repo.CreateTripAsync(userId, NewTrip());

        var updated = await repo.UpdateTripAsync(userId, Guid.Parse(trip.Id), new TripInput { Title = "Rzym 2027", Budget = 3500m });

        Assert.Equal("Rzym 2027", updated!.Title);
        Assert.Equal(3500m, updated.Budget);
        Assert.Equal("Rzym, Włochy", updated.Location);            // niezmienione
        Assert.Equal(new DateOnly(2027, 7, 1), updated.StartDate);

        await Assert.ThrowsAsync<DataValidationException>(() =>
            repo.UpdateTripAsync(userId, Guid.Parse(trip.Id), new TripInput { EndDate = new DateOnly(2027, 6, 1) }));
    }

    [Fact]
    public async Task Usuniecie_podrozy_kasuje_dni_punkty_budzet_i_liste()
    {
        var userId = await _fx.CreateUserAsync();
        await using var db = _fx.CreateContext();
        var repo = _fx.Trips(db);
        var trip = await repo.CreateTripAsync(userId, NewTrip() with { Days = TwoDays() });
        var tripId = Guid.Parse(trip.Id);
        await repo.SaveBudgetAsync(userId, tripId, new TripBudgetDto
        {
            TotalBudget = 3000m, Currency = "PLN",
            FixedExpenses = new List<BudgetItemDto> { new() { Title = "Lot", Category = "Loty", Cost = 600m } },
        });
        await repo.SavePackingAsync(userId, tripId, new List<PackingItemDto> { new() { Text = "Paszport" } });

        Assert.True(await repo.DeleteTripAsync(userId, tripId));

        await using var check = _fx.CreateContext();
        Assert.False(await check.TripPlans.AnyAsync(p => p.Id == tripId));
        Assert.False(await check.TripDays.AnyAsync(d => d.TripPlanId == tripId));
        Assert.False(await check.BudgetItems.AnyAsync(b => b.TripPlanId == tripId));
        Assert.False(await check.PackingListItems.AnyAsync(p => p.TripPlanId == tripId));
    }

    [Fact]
    public async Task Budzet_zapis_odczyt_i_walidacja_kategorii()
    {
        var userId = await _fx.CreateUserAsync();
        await using var db = _fx.CreateContext();
        var repo = _fx.Trips(db);
        var trip = await repo.CreateTripAsync(userId, NewTrip());
        var tripId = Guid.Parse(trip.Id);

        await repo.SaveBudgetAsync(userId, tripId, new TripBudgetDto
        {
            TotalBudget = 4200m,
            Currency = "EUR",
            FixedExpenses = new List<BudgetItemDto>
            {
                new() { Id = "e-1", Title = "Lot WAW-FCO", Category = "Loty", Cost = 150m, Currency = "EUR" },
                new() { Id = "e-2", Title = "Hotel", Category = "Hotel", Cost = 300m },
            },
        });

        var budget = await repo.GetBudgetAsync(userId, tripId);
        Assert.Equal(4200m, budget!.TotalBudget);
        Assert.Equal("EUR", budget.Currency);
        Assert.Equal(new[] { "Lot WAW-FCO", "Hotel" }, budget.FixedExpenses.Select(e => e.Title));
        Assert.Equal("EUR", budget.FixedExpenses[1].Currency);     // brak waluty kosztu = waluta budżetu

        await Assert.ThrowsAsync<DataValidationException>(() => repo.SaveBudgetAsync(userId, tripId, new TripBudgetDto
        {
            TotalBudget = 1m,
            FixedExpenses = new List<BudgetItemDto> { new() { Title = "Pamiątki", Category = "Zakupy", Cost = 10m } },
        }));
        Assert.Equal(2, (await repo.GetBudgetAsync(userId, tripId))!.FixedExpenses.Count);
    }

    [Fact]
    public async Task Lista_rzeczy_zapis_i_odczyt_w_kolejnosci()
    {
        var userId = await _fx.CreateUserAsync();
        await using var db = _fx.CreateContext();
        var repo = _fx.Trips(db);
        var trip = await repo.CreateTripAsync(userId, NewTrip());
        var tripId = Guid.Parse(trip.Id);

        await repo.SavePackingAsync(userId, tripId, new List<PackingItemDto>
        {
            new() { Id = "p-1", Text = "Paszport", Packed = true },
            new() { Id = "p-2", Text = "Krem z filtrem" },
            new() { Id = "p-3", Text = "Ładowarka" },
        });
        await repo.SavePackingAsync(userId, tripId, new List<PackingItemDto>
        {
            new() { Text = "Ładowarka", Packed = true },
            new() { Text = "Paszport", Packed = true },
        });

        var items = await repo.GetPackingAsync(userId, tripId);
        Assert.Equal(new[] { "Ładowarka", "Paszport" }, items!.Select(i => i.Text));
        Assert.All(items!, i => Assert.True(i.Packed));
    }

    [Fact]
    public async Task Zapis_planu_AI_w_jednej_operacji()
    {
        var userId = await _fx.CreateUserAsync();
        await using var db = _fx.CreateContext();
        var repo = _fx.Trips(db);

        var trip = await repo.SaveGeneratedPlanAsync(userId, new GeneratedPlanInput
        {
            Destination = "Lizbona",
            DestinationSummary = "Trzy dni w Lizbonie",
            StartDate = new DateOnly(2027, 9, 10),
            Budget = 2500m,
            Currency = "EUR",
            TotalEstimatedCost = 410m,
            Model = "gpt-4o-mini",
            GenerationMs = 5300,
            RawLlmResponseJson = "{\"destination\":\"Lizbona\"}",
            LocalInfoJson = "{\"culture\":\"Fado\",\"law\":\"-\",\"averageCosts\":\"-\"}",
            PackingList = new[] { "Wygodne buty", "Powerbank" },
            Days = new List<GeneratedDayInput>
            {
                new() { DayNumber = 1, Theme = "Alfama", Activities = new List<GeneratedActivityInput>
                {
                    new() { Time = "10:00", Title = "Zamek św. Jerzego", EstimatedCost = 15m, Latitude = 38.7139, Longitude = -9.1335 },
                } },
                new() { DayNumber = 2, Theme = "Belém", Activities = new List<GeneratedActivityInput>
                {
                    new() { Time = "09:30", Title = "Tramwaj 15", EstimatedCost = 3m, Latitude = 38.7071, Longitude = -9.1440, Type = "transport" },
                    new() { Time = "11:00", Title = "Klasztor Hieronimitów", EstimatedCost = 18m, Latitude = 38.6979, Longitude = -9.2068 },
                } },
            },
            Request = new TripRequestInput
            {
                StartDate = new DateOnly(2027, 9, 10), EndDate = new DateOnly(2027, 9, 11),
                Budget = 2500m, Currency = "EUR", Pace = "balanced", Interests = new[] { "food", "Monuments" },
            },
        });

        Assert.Equal("Podróż: Lizbona", trip.Title);
        Assert.Equal(new DateOnly(2027, 9, 11), trip.EndDate);
        Assert.Equal(new DateOnly(2027, 9, 11), trip.Days[1].Date);
        Assert.Equal(2, trip.Days[1].Items.Count);

        await using var check = _fx.CreateContext();
        var saved = await check.TripPlans.Include(p => p.TripRequest).Include(p => p.PackingItems)
            .SingleAsync(p => p.Id == Guid.Parse(trip.Id));
        Assert.Equal("gpt-4o-mini", saved.Model);
        Assert.Contains("Lizbona", saved.RawLlmResponse);
        Assert.Equal(new[] { "food", "monuments" }, saved.TripRequest!.Interests);
        Assert.Equal(2, saved.PackingItems.Count);
    }

    [Fact]
    public async Task Plan_AI_z_niepoprawnym_JSON_nie_zapisuje_niczego()
    {
        var userId = await _fx.CreateUserAsync();
        await using var db = _fx.CreateContext();
        var repo = _fx.Trips(db);

        await Assert.ThrowsAsync<DataValidationException>(() => repo.SaveGeneratedPlanAsync(userId, new GeneratedPlanInput
        {
            Destination = "Porto",
            StartDate = new DateOnly(2027, 10, 1),
            RawLlmResponseJson = "to nie jest JSON",
            Days = new List<GeneratedDayInput> { new() { DayNumber = 1 } },
        }));

        Assert.Empty(await repo.GetTripsAsync(userId));
    }
}
