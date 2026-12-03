using Microsoft.EntityFrameworkCore;
using TravelAssistant.Data.Contracts;
using TravelAssistant.Data.Demo;

namespace TravelAssistant.Data.Tests;

[Collection("db")]
public class UserAndPlaceRepositoryTests
{
    private readonly DatabaseFixture _fx;

    public UserAndPlaceRepositoryTests(DatabaseFixture fx) => _fx = fx;

    [Fact]
    public async Task Rejestracja_i_dane_do_logowania()
    {
        await using var db = _fx.CreateContext();
        var repo = _fx.Users(db);
        var email = $"Nowy.{Guid.NewGuid():N}@Travel.Local";

        var user = await repo.CreateAsync(email, "$2a$11$hash", "  Kuba  ");
        var credentials = await repo.GetCredentialsByEmailAsync(email.ToUpperInvariant());

        Assert.Equal(email.ToLowerInvariant(), user.Email);        // e-mail znormalizowany
        Assert.Equal("Kuba", user.DisplayName);
        Assert.NotNull(credentials);
        Assert.Equal("$2a$11$hash", credentials!.PasswordHash);
        Assert.Equal(user.Id, credentials.Id.ToString());
    }

    [Fact]
    public async Task Drugie_konto_z_tym_samym_emailem_to_konflikt()
    {
        await using var db = _fx.CreateContext();
        var repo = _fx.Users(db);
        var email = $"dubel.{Guid.NewGuid():N}@travel.local";
        await repo.CreateAsync(email, "$2a$11$hash", null);

        await Assert.ThrowsAsync<DataConflictException>(() => repo.CreateAsync(email.ToUpperInvariant(), "$2a$11$inny", null));
        await Assert.ThrowsAsync<DataValidationException>(() => repo.CreateAsync("bez-malpy", "$2a$11$hash", null));
        Assert.Null(await repo.GetCredentialsByEmailAsync("nie.ma.takiego@travel.local"));
    }

    [Fact]
    public async Task Odwiedzone_miejsca_dodanie_bez_duplikatow_i_usuniecie()
    {
        var userId = await _fx.CreateUserAsync();
        var otherUser = await _fx.CreateUserAsync();
        await using var db = _fx.CreateContext();
        var repo = _fx.Places(db);

        var krakow = await repo.AddAsync(userId, new PlaceDto { Name = "Kraków", DisplayName = "Kraków, Polska", Lat = 50.0647, Lng = 19.945 });
        var again = await repo.AddAsync(userId, new PlaceDto { Name = "Kraków", Lat = 50.0647, Lng = 19.945 });
        await repo.AddAsync(userId, new PlaceDto { Name = "Gdańsk", Lat = 54.352, Lng = 18.6466 });

        Assert.Equal(krakow.Id, again.Id);                          // to samo miejsce nie dubluje się
        Assert.Equal(2, (await repo.GetAllAsync(userId)).Count);
        Assert.Empty(await repo.GetAllAsync(otherUser));
        Assert.False(await repo.DeleteAsync(otherUser, Guid.Parse(krakow.Id!)));   // cudzego nie usunie
        Assert.True(await repo.DeleteAsync(userId, Guid.Parse(krakow.Id!)));
        Assert.Equal(new[] { "Gdańsk" }, (await repo.GetAllAsync(userId)).Select(p => p.Name));

        await Assert.ThrowsAsync<DataValidationException>(() =>
            repo.AddAsync(userId, new PlaceDto { Name = "Poza mapą", Lat = 95, Lng = 0 }));
    }

    [Fact]
    public async Task Dane_demo_Emila_wstawiane_raz_z_datami_od_dzis()
    {
        var demoUserId = DemoDataSeeder.DemoUserId;
        await using var db = _fx.CreateContext();
        var seeder = _fx.Seeder(db);

        Assert.Equal(3, await seeder.SeedAsync(reset: true));      // stan od zera
        Assert.Equal(0, await seeder.SeedAsync());                  // drugi raz nic nie dubluje

        await using var check = _fx.CreateContext();
        var trips = await _fx.Trips(check).GetTripsAsync(demoUserId);
        // "dziś" w testach = 15.06.2027: Barcelona trwa, Sycylia (05.2026) i Londyn (04.2027) już zakończone
        Assert.Equal(new[] { "Zima w Barcelonie", "Włoskie Wakacje", "Mecz Chelsea" }, trips.Select(t => t.Title));

        var barcelona = trips[0];
        Assert.Equal(TripStatus.Ongoing, barcelona.Status);        // zawsze "w trakcie"
        Assert.Equal(DatabaseFixture.Today.AddDays(-1), barcelona.StartDate);
        Assert.Equal(DatabaseFixture.Today.AddDays(14), barcelona.EndDate);

        var sicily = await _fx.Trips(check).GetTripAsync(demoUserId, Guid.Parse(trips[1].Id));
        Assert.Equal(5, sicily!.Days.Count);
        Assert.Equal(18, sicily.Days.Sum(d => d.Items.Count));
        Assert.Equal(new DateOnly(2026, 5, 25), sicily.StartDate); // zakończona – daty bez przesunięcia

        var fullBarcelona = await _fx.Trips(check).GetTripAsync(demoUserId, Guid.Parse(barcelona.Id));
        Assert.Equal(16, fullBarcelona!.Days.Count);
        Assert.Equal(barcelona.EndDate, fullBarcelona.Days[^1].Date); // dni przesunięte razem z podróżą

        Assert.Equal(4, (await _fx.Trips(check).GetBudgetAsync(demoUserId, Guid.Parse(trips[1].Id)))!.FixedExpenses.Count);
        Assert.Equal(4, (await _fx.Trips(check).GetPackingAsync(demoUserId, Guid.Parse(trips[1].Id)))!.Count);
        Assert.Equal(new[] { "Londyn", "Wrocław" }, (await _fx.Places(check).GetAllAsync(demoUserId)).Select(p => p.Name).OrderBy(n => n));
        Assert.True(await check.Users.AnyAsync(u => u.Email == "demo@travel.local"));
    }
}
