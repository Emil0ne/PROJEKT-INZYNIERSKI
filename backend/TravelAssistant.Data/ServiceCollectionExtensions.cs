using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using TravelAssistant.Data.Demo;
using TravelAssistant.Data.Repositories;

namespace TravelAssistant.Data;

public static class ServiceCollectionExtensions
{
    /// <summary>
    /// Rejestruje AppDbContext (PostgreSQL) oraz repozytoria zapisu i odczytu.
    /// Użycie w Program.cs projektu API:
    /// <code>builder.Services.AddTravelAssistantData(builder.Configuration.GetConnectionString("Default")!);</code>
    /// Potem w kontrolerze wystarczy wstrzyknąć ITripRepository / IVisitedPlaceRepository / IUserRepository.
    /// </summary>
    public static IServiceCollection AddTravelAssistantData(this IServiceCollection services, string connectionString)
    {
        if (string.IsNullOrWhiteSpace(connectionString))
            throw new InvalidOperationException(
                "Brak ConnectionStrings:Default (User Secrets, appsettings lub zmienna ConnectionStrings__Default).");

        services.AddDbContext<AppDbContext>(options => AppDbContext.Configure(options, connectionString));

        services.TryAddSingleton(TimeProvider.System);
        services.AddScoped<ITripRepository, TripRepository>();
        services.AddScoped<IVisitedPlaceRepository, VisitedPlaceRepository>();
        services.AddScoped<IUserRepository, UserRepository>();
        services.AddScoped<ICountryCacheRepository, CountryCacheRepository>();
        services.AddScoped<DemoDataSeeder>();
        return services;
    }
}
