using Microsoft.EntityFrameworkCore;
using TravelAssistant.Data.Contracts;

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
    public async Task Dane_demo_z_migracji_sa_dostepne_przez_repozytoria()
    {
        var demoUserId = Guid.Parse("11111111-1111-1111-1111-111111111111");
        await using var db = _fx.CreateContext();

        var trips = await _fx.Trips(db).GetTripsAsync(demoUserId);
        var sicily = await _fx.Trips(db).GetTripAsync(demoUserId, Guid.Parse("33333333-3333-3333-3333-333333333333"));
        var budget = await _fx.Trips(db).GetBudgetAsync(demoUserId, Guid.Parse("33333333-3333-3333-3333-333333333333"));
        var places = await _fx.Places(db).GetAllAsync(demoUserId);

        Assert.Contains(trips, t => t.Title == "Włoskie Wakacje");
        Assert.Equal(3, sicily!.Days.Count);
        Assert.Equal(7, sicily.Days.Sum(d => d.Items.Count));
        Assert.Equal(3, budget!.FixedExpenses.Count);
        Assert.Equal(3, places.Count);
        Assert.True(await db.Users.AnyAsync(u => u.Email == "demo@travel.local"));
    }
}
