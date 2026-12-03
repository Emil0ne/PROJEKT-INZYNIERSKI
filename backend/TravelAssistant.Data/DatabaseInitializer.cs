using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using TravelAssistant.Data.Demo;

namespace TravelAssistant.Data;

public static class DatabaseInitializer
{
    /// <summary>
    /// Stosuje brakujące migracje i (opcjonalnie) wstawia dane demo. Bezpieczne przy każdym uruchomieniu.
    /// Użycie w Program.cs API (po builder.Build()):
    /// <code>await app.Services.InitializeDatabaseAsync(seedDemoData: app.Environment.IsDevelopment());</code>
    /// </summary>
    /// <returns>Liczba utworzonych podróży demo (0 = dane już były albo seedDemoData = false).</returns>
    public static async Task<int> InitializeDatabaseAsync(
        this IServiceProvider services, bool seedDemoData, bool resetDemoData = false, CancellationToken ct = default)
    {
        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await db.Database.MigrateAsync(ct);

        if (!seedDemoData && !resetDemoData) return 0;
        var seeder = scope.ServiceProvider.GetRequiredService<DemoDataSeeder>();
        return await seeder.SeedAsync(resetDemoData, ct);
    }
}
