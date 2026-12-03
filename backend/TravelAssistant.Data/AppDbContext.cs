using Microsoft.EntityFrameworkCore;
using TravelAssistant.Data.Entities;

namespace TravelAssistant.Data;

public class AppDbContext : DbContext
{
    public AppDbContext(DbContextOptions<AppDbContext> options) : base(options)
    {
    }

    public DbSet<User> Users => Set<User>();
    public DbSet<TripRequest> TripRequests => Set<TripRequest>();
    public DbSet<TripPlan> TripPlans => Set<TripPlan>();
    public DbSet<TripDay> TripDays => Set<TripDay>();
    public DbSet<TripItem> TripItems => Set<TripItem>();
    public DbSet<PackingListItem> PackingListItems => Set<PackingListItem>();
    public DbSet<BudgetItem> BudgetItems => Set<BudgetItem>();
    public DbSet<VisitedPlace> VisitedPlaces => Set<VisitedPlace>();
    public DbSet<CountryInfo> Countries => Set<CountryInfo>();

    /// <summary>Dozwolone kategorie kosztów (zgodne z BUDGET_CATEGORIES we froncie).</summary>
    public static readonly string[] BudgetCategories =
        { "Loty", "Hotel", "Wynajem auta", "Ubezpieczenie", "Transport", "Jedzenie", "Atrakcje", "Inne" };

    /// <summary>Dozwolone rodzaje odwiedzonych miejsc.</summary>
    public static readonly string[] PlaceKinds = { "city", "region", "country", "other" };

    /// <summary>Wspólna konfiguracja providera (runtime + narzędzie dotnet ef).</summary>
    public static void Configure(DbContextOptionsBuilder options, string connectionString) =>
        options
            .UseNpgsql(connectionString)
            .UseSnakeCaseNamingConvention();   // TripPlanId -> trip_plan_id, TripPlans -> trip_plans

    protected override void OnModelCreating(ModelBuilder b)
    {
        b.HasPostgresExtension("uuid-ossp");

        // ---------------- users ----------------
        b.Entity<User>(e =>
        {
            e.Property(x => x.Id).HasDefaultValueSql("uuid_generate_v4()");
            e.Property(x => x.Email).HasMaxLength(255);
            e.HasIndex(x => x.Email).IsUnique();
            e.Property(x => x.DisplayName).HasMaxLength(100);
            e.Property(x => x.CreatedAt).HasDefaultValueSql("CURRENT_TIMESTAMP");
            e.Property(x => x.UpdatedAt).HasDefaultValueSql("CURRENT_TIMESTAMP");
        });

        // ---------------- trip_requests ----------------
        b.Entity<TripRequest>(e =>
        {
            e.ToTable(t =>
            {
                t.HasCheckConstraint("chk_trip_requests_dates", "end_date >= start_date");
                t.HasCheckConstraint("chk_trip_requests_pace",
                    "pace IS NULL OR pace IN ('relaxed', 'balanced', 'intensive')");
                t.HasCheckConstraint("chk_trip_requests_interests",
                    "interests <@ ARRAY['monuments', 'food', 'nature', 'museums', 'nightlife']::TEXT[]");
            });

            e.Property(x => x.Id).HasDefaultValueSql("uuid_generate_v4()");
            e.Property(x => x.Origin).HasMaxLength(255);
            e.Property(x => x.Budget).HasPrecision(12, 2);
            e.Property(x => x.Currency).HasColumnType("character(3)").HasDefaultValue("PLN");
            e.Property(x => x.TransportMode).HasMaxLength(50);
            e.Property(x => x.Companion).HasMaxLength(100);
            e.Property(x => x.Pace).HasMaxLength(20);
            e.Property(x => x.Interests).HasDefaultValueSql("'{}'::text[]");
            e.Property(x => x.Preferences).HasColumnType("jsonb");
            e.Property(x => x.CreatedAt).HasDefaultValueSql("CURRENT_TIMESTAMP");

            e.HasOne(x => x.User)
                .WithMany(u => u.TripRequests)
                .HasForeignKey(x => x.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        // ---------------- trip_plans ----------------
        b.Entity<TripPlan>(e =>
        {
            e.ToTable(t =>
            {
                t.HasCheckConstraint("chk_trip_plans_dates",
                    "end_date IS NULL OR start_date IS NULL OR end_date >= start_date");
                t.HasCheckConstraint("chk_trip_plans_lat", "lat IS NULL OR lat BETWEEN -90 AND 90");
                t.HasCheckConstraint("chk_trip_plans_lng", "lng IS NULL OR lng BETWEEN -180 AND 180");
            });

            e.Property(x => x.Id).HasDefaultValueSql("uuid_generate_v4()");
            e.Property(x => x.Title).HasMaxLength(255);
            e.Property(x => x.Location).HasMaxLength(255);
            e.Property(x => x.Budget).HasPrecision(12, 2);
            e.Property(x => x.Currency).HasColumnType("character(3)").HasDefaultValue("PLN");
            e.Property(x => x.Destination).HasMaxLength(255);
            e.Property(x => x.TotalEstimatedCost).HasPrecision(12, 2);
            e.Property(x => x.RawLlmResponse).HasColumnType("jsonb");
            e.Property(x => x.LocalInfo).HasColumnType("jsonb");
            e.Property(x => x.Model).HasMaxLength(50);
            e.Property(x => x.CreatedAt).HasDefaultValueSql("CURRENT_TIMESTAMP");
            e.Property(x => x.UpdatedAt).HasDefaultValueSql("CURRENT_TIMESTAMP");

            e.HasOne(x => x.User)
                .WithMany(u => u.TripPlans)
                .HasForeignKey(x => x.UserId)
                .OnDelete(DeleteBehavior.Cascade);

            // Usunięcie zapytania AI nie kasuje podróży – tylko zeruje powiązanie
            e.HasOne(x => x.TripRequest)
                .WithMany(r => r.TripPlans)
                .HasForeignKey(x => x.TripRequestId)
                .OnDelete(DeleteBehavior.SetNull);
        });

        // ---------------- trip_days ----------------
        b.Entity<TripDay>(e =>
        {
            e.ToTable(t =>
            {
                t.HasCheckConstraint("chk_trip_days_number", "day_number >= 1");
                t.HasCheckConstraint("chk_trip_days_color", "color IS NULL OR color ~ '^#[0-9A-Fa-f]{6}$'");
            });

            e.Property(x => x.Id).HasDefaultValueSql("uuid_generate_v4()");
            e.Property(x => x.Title).HasMaxLength(255);
            e.Property(x => x.Color).HasMaxLength(7);

            e.HasIndex(x => new { x.TripPlanId, x.DayNumber })
                .IsUnique()
                .HasDatabaseName("uq_trip_days_plan_day");

            e.HasOne(x => x.TripPlan)
                .WithMany(p => p.Days)
                .HasForeignKey(x => x.TripPlanId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        // ---------------- trip_items ----------------
        b.Entity<TripItem>(e =>
        {
            e.ToTable(t =>
            {
                t.HasCheckConstraint("chk_trip_items_type", "type IN ('activity', 'transport')");
                t.HasCheckConstraint("chk_trip_items_lat", "latitude BETWEEN -90 AND 90");
                t.HasCheckConstraint("chk_trip_items_lng", "longitude BETWEEN -180 AND 180");
                t.HasCheckConstraint("chk_trip_items_cost", "estimated_cost >= 0");
            });

            e.Property(x => x.Id).HasDefaultValueSql("uuid_generate_v4()");
            e.Property(x => x.Type).HasMaxLength(20).HasDefaultValue("activity");
            e.Property(x => x.Title).HasMaxLength(255);
            e.Property(x => x.EstimatedCost).HasPrecision(12, 2);
            e.Property(x => x.LocationName).HasMaxLength(255);
            e.Property(x => x.Latitude).HasPrecision(9, 6);
            e.Property(x => x.Longitude).HasPrecision(9, 6);

            // Celowo bez UNIQUE na order_index (drag&drop między dniami go przelicza)
            e.HasIndex(x => new { x.TripDayId, x.OrderIndex });

            e.HasOne(x => x.TripDay)
                .WithMany(d => d.Items)
                .HasForeignKey(x => x.TripDayId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        // ---------------- packing_list_items ----------------
        b.Entity<PackingListItem>(e =>
        {
            e.Property(x => x.Id).HasDefaultValueSql("uuid_generate_v4()");
            e.Property(x => x.Category).HasMaxLength(100).HasDefaultValue("Inne");
            e.Property(x => x.ItemName).HasMaxLength(255);

            e.HasIndex(x => new { x.TripPlanId, x.OrderIndex });

            e.HasOne(x => x.TripPlan)
                .WithMany(p => p.PackingItems)
                .HasForeignKey(x => x.TripPlanId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        // ---------------- budget_items ----------------
        b.Entity<BudgetItem>(e =>
        {
            e.ToTable(t =>
            {
                t.HasCheckConstraint("chk_budget_items_category",
                    "category IN ('Loty', 'Hotel', 'Wynajem auta', 'Ubezpieczenie', 'Transport', 'Jedzenie', 'Atrakcje', 'Inne')");
                t.HasCheckConstraint("chk_budget_items_cost", "cost >= 0");
                t.HasCheckConstraint("chk_budget_items_stay",
                    "check_out IS NULL OR check_in IS NULL OR check_out >= check_in");
            });

            e.Property(x => x.Id).HasDefaultValueSql("uuid_generate_v4()");
            e.Property(x => x.Title).HasMaxLength(255);
            e.Property(x => x.Category).HasMaxLength(30).HasDefaultValue("Inne");
            e.Property(x => x.Cost).HasPrecision(12, 2);
            e.Property(x => x.Currency).HasColumnType("character(3)").HasDefaultValue("PLN");
            e.Property(x => x.FromAirport).HasMaxLength(10);
            e.Property(x => x.ToAirport).HasMaxLength(10);
            e.Property(x => x.BookingRef).HasMaxLength(50);
            e.Property(x => x.CreatedAt).HasDefaultValueSql("CURRENT_TIMESTAMP");

            e.HasIndex(x => new { x.TripPlanId, x.OrderIndex });

            e.HasOne(x => x.TripPlan)
                .WithMany(p => p.BudgetItems)
                .HasForeignKey(x => x.TripPlanId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        // ---------------- visited_places ----------------
        b.Entity<VisitedPlace>(e =>
        {
            e.ToTable(t =>
            {
                t.HasCheckConstraint("chk_visited_places_kind", "kind IN ('city', 'region', 'country', 'other')");
                t.HasCheckConstraint("chk_visited_places_lat", "lat BETWEEN -90 AND 90");
                t.HasCheckConstraint("chk_visited_places_lng", "lng BETWEEN -180 AND 180");
                t.HasCheckConstraint("chk_visited_places_color", "color IS NULL OR color ~ '^#[0-9A-Fa-f]{6}$'");
            });

            e.Property(x => x.Id).HasDefaultValueSql("uuid_generate_v4()");
            e.Property(x => x.Name).HasMaxLength(255);
            e.Property(x => x.DisplayName).HasMaxLength(500);
            e.Property(x => x.CountryCode).HasColumnType("character(2)");
            e.Property(x => x.Kind).HasMaxLength(20).HasDefaultValue("city");
            e.Property(x => x.Color).HasMaxLength(7);
            e.Property(x => x.VisitedAt).HasDefaultValueSql("CURRENT_TIMESTAMP");

            // To samo miejsce nie może być dodane dwa razy przez tego samego użytkownika
            e.HasIndex(x => new { x.UserId, x.Lat, x.Lng })
                .IsUnique()
                .HasDatabaseName("uq_visited_places_user_point");

            e.HasOne(x => x.User)
                .WithMany(u => u.VisitedPlaces)
                .HasForeignKey(x => x.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        // ---------------- country_info (bufor REST Countries) ----------------
        b.Entity<CountryInfo>(e =>
        {
            e.ToTable("country_info", t =>
            {
                t.HasCheckConstraint("chk_country_info_code", "code ~ '^[A-Z]{2}$'");
                t.HasCheckConstraint("chk_country_info_driving_side", "driving_side IS NULL OR driving_side IN ('left', 'right')");
            });

            e.HasKey(x => x.Code);
            e.Property(x => x.Code).HasColumnType("character(2)");
            e.Property(x => x.Name).HasMaxLength(255);
            e.Property(x => x.FlagUrl).HasMaxLength(500);
            e.Property(x => x.Capital).HasMaxLength(255);
            e.Property(x => x.Currencies).HasColumnType("jsonb");
            e.Property(x => x.DrivingSide).HasMaxLength(5);
            e.Property(x => x.FetchedAt).HasDefaultValueSql("CURRENT_TIMESTAMP");
        });

        SeedData.Apply(b);
    }

    // updated_at ustawiane automatycznie przy każdej zmianie
    public override int SaveChanges(bool acceptAllChangesOnSuccess)
    {
        TouchUpdatedAt();
        return base.SaveChanges(acceptAllChangesOnSuccess);
    }

    public override Task<int> SaveChangesAsync(bool acceptAllChangesOnSuccess, CancellationToken cancellationToken = default)
    {
        TouchUpdatedAt();
        return base.SaveChangesAsync(acceptAllChangesOnSuccess, cancellationToken);
    }

    private void TouchUpdatedAt()
    {
        var now = DateTimeOffset.UtcNow;
        foreach (var entry in ChangeTracker.Entries<IHasUpdatedAt>())
        {
            if (entry.State == EntityState.Modified)
                entry.Entity.UpdatedAt = now;
        }
    }
}
