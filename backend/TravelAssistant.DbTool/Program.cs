// Przygotowanie bazy jedną komendą: migracje + dane demo.
//   dotnet run --project backend/TravelAssistant.DbTool                  migracje + dane demo (jeśli ich brak)
//   dotnet run --project backend/TravelAssistant.DbTool -- --reset-demo  przywraca dane demo (np. przed prezentacją)
//   dotnet run --project backend/TravelAssistant.DbTool -- --bez-demo    same migracje
using Microsoft.Extensions.DependencyInjection;
using TravelAssistant.Data;

// Connection string: zmienna ConnectionStrings__Default, a gdy jej brak – lokalny Docker z .env.example
const string LocalDefault = "Host=localhost;Port=5432;Database=travel_assistant;Username=dev_user;Password=zmien_mnie";
var connectionString = Environment.GetEnvironmentVariable("ConnectionStrings__Default") is { Length: > 0 } cs ? cs : LocalDefault;

Console.OutputEncoding = System.Text.Encoding.UTF8;

var resetDemo = args.Contains("--reset-demo");
var seedDemo = !args.Contains("--bez-demo");

var services = new ServiceCollection();
services.AddTravelAssistantData(connectionString);
await using var provider = services.BuildServiceProvider();

try
{
    Console.WriteLine("Baza danych: stosuję migracje...");
    var created = await provider.InitializeDatabaseAsync(seedDemo, resetDemo);

    Console.WriteLine("✅ Migracje zastosowane.");
    if (created > 0)
        Console.WriteLine($"✅ Dane demo: {created} podróże dla demo@travel.local (hasło: haslo123).");
    else if (seedDemo)
        Console.WriteLine("ℹ️  Dane demo już są w bazie (przywrócenie: --reset-demo).");
    return 0;
}
catch (Exception ex)
{
    Console.Error.WriteLine($"❌ Nie udało się przygotować bazy: {ex.Message}");
    Console.Error.WriteLine("   Czy baza działa? docker compose up -d postgres");
    return 1;
}
