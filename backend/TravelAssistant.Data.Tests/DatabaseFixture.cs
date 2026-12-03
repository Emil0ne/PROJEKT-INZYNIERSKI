using Microsoft.EntityFrameworkCore;
using TravelAssistant.Data.Demo;
using TravelAssistant.Data.Entities;
using TravelAssistant.Data.Repositories;

namespace TravelAssistant.Data.Tests;

/// <summary>
/// Tworzy czystą bazę testową z migracji EF Core (raz na całe uruchomienie testów).
/// Connection string: zmienna ConnectionStrings__Tests, a gdy jej brak – lokalny Docker z .env.example.
/// Każdy test zakłada własnego użytkownika, więc testy nie przeszkadzają sobie nawzajem.
/// </summary>
public sealed class DatabaseFixture : IAsyncLifetime
{
    private const string LocalDefault =
        "Host=localhost;Port=5432;Database=travel_assistant_tests;Username=dev_user;Password=zmien_mnie";

    public string ConnectionString { get; } =
        Environment.GetEnvironmentVariable("ConnectionStrings__Tests") is { Length: > 0 } cs ? cs : LocalDefault;

    /// <summary>Stała "dzisiejsza" data w testach: 15.06.2027.</summary>
    public static readonly DateOnly Today = new(2027, 6, 15);

    public AppDbContext CreateContext()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>();
        AppDbContext.Configure(options, ConnectionString);
        return new AppDbContext(options.Options);
    }

    public TripRepository Trips(AppDbContext db) => new(db, new FixedTimeProvider(Today));
    public VisitedPlaceRepository Places(AppDbContext db) => new(db);
    public UserRepository Users(AppDbContext db) => new(db);
    public CountryCacheRepository Countries(AppDbContext db, DateOnly? today = null) => new(db, new FixedTimeProvider(today ?? Today));
    public DemoDataSeeder Seeder(AppDbContext db) => new(db, Trips(db), Places(db), new FixedTimeProvider(Today));

    /// <summary>Nowy użytkownik dla jednego testu.</summary>
    public async Task<Guid> CreateUserAsync()
    {
        await using var db = CreateContext();
        var user = new User
        {
            Id = Guid.NewGuid(),
            Email = $"test-{Guid.NewGuid():N}@travel.local",
            PasswordHash = "$2a$11$test",
        };
        db.Users.Add(user);
        await db.SaveChangesAsync();
        return user.Id;
    }

    public async Task InitializeAsync()
    {
        await using var db = CreateContext();
        await db.Database.EnsureDeletedAsync();
        await db.Database.MigrateAsync();
    }

    public Task DisposeAsync() => Task.CompletedTask;
}

[CollectionDefinition("db")]
public sealed class DatabaseCollection : ICollectionFixture<DatabaseFixture>
{
}

/// <summary>Zegar ze stałą datą – żeby status podróży (upcoming/ongoing/past) był przewidywalny.</summary>
public sealed class FixedTimeProvider : TimeProvider
{
    private readonly DateTimeOffset _now;

    public FixedTimeProvider(DateOnly today) => _now = new DateTimeOffset(today.ToDateTime(new TimeOnly(12, 0)), TimeSpan.Zero);

    public override DateTimeOffset GetUtcNow() => _now;
    public override TimeZoneInfo LocalTimeZone => TimeZoneInfo.Utc;
}
