using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using TravelAssistant.Data.Contracts;
using TravelAssistant.Data.Entities;

namespace TravelAssistant.Data.Repositories;

/// <summary>
/// Bufor danych o krajach z REST Countries. Użycie w endpoincie GET /api/countries/{kod}:
/// <code>
/// var cached = await _countries.GetAsync(code);              // 1. najpierw baza
/// if (cached is not null) return Ok(cached);
/// var fresh = await restCountriesClient.GetAsync(code);      // 2. tylko gdy brak – zewnętrzne API
/// if (fresh is null) return NotFound();
/// return Ok(await _countries.SaveAsync(fresh));              // 3. zapis na następne razy
/// </code>
/// </summary>
public interface ICountryCacheRepository
{
    /// <summary>Kraj z bufora albo null (brak lub starszy niż maxAge – domyślnie 30 dni). Zły kod → DataValidationException.</summary>
    Task<CountryInfoDto?> GetAsync(string code, TimeSpan? maxAge = null, CancellationToken ct = default);

    /// <summary>Zapisuje albo nadpisuje dane kraju (upsert) i zwraca je w znormalizowanej postaci.</summary>
    Task<CountryInfoDto> SaveAsync(CountryInfoDto country, CancellationToken ct = default);
}

public class CountryCacheRepository : ICountryCacheRepository
{
    public static readonly TimeSpan DefaultMaxAge = TimeSpan.FromDays(30);

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private readonly AppDbContext _db;
    private readonly TimeProvider _time;

    public CountryCacheRepository(AppDbContext db, TimeProvider time)
    {
        _db = db;
        _time = time;
    }

    /// <summary>Kod kraju: dwie litery, wielkie (jp → JP). Inaczej DataValidationException (API: 404/400).</summary>
    public static string NormalizeCode(string? code)
    {
        var normalized = (code ?? "").Trim().ToUpperInvariant();
        if (normalized.Length != 2 || !normalized.All(c => c is >= 'A' and <= 'Z'))
            throw new DataValidationException($"Nieprawidłowy kod kraju '{code}' (oczekiwano 2 liter, np. JP).");
        return normalized;
    }

    public async Task<CountryInfoDto?> GetAsync(string code, TimeSpan? maxAge = null, CancellationToken ct = default)
    {
        var key = NormalizeCode(code);
        var oldest = _time.GetUtcNow() - (maxAge ?? DefaultMaxAge);

        var entity = await _db.Countries
            .AsNoTracking()
            .FirstOrDefaultAsync(c => c.Code == key && c.FetchedAt >= oldest, ct);
        return entity is null ? null : ToDto(entity);
    }

    public async Task<CountryInfoDto> SaveAsync(CountryInfoDto country, CancellationToken ct = default)
    {
        var key = NormalizeCode(country.Code);
        if (string.IsNullOrWhiteSpace(country.Name))
            throw new DataValidationException($"Kraj {key}: brak nazwy.");
        var drivingSide = string.IsNullOrWhiteSpace(country.DrivingSide) ? null : country.DrivingSide.Trim().ToLowerInvariant();
        if (drivingSide is not (null or "left" or "right"))
            throw new DataValidationException($"Kraj {key}: nieznany ruch drogowy '{country.DrivingSide}' (left/right).");

        var entity = await _db.Countries.FirstOrDefaultAsync(c => c.Code == key, ct);
        var isNew = entity is null;
        entity ??= new CountryInfo { Code = key };

        entity.Name = country.Name.Trim();
        entity.FlagUrl = country.FlagUrl;
        entity.Capital = country.Capital;
        entity.Languages = country.Languages.Where(l => !string.IsNullOrWhiteSpace(l)).ToArray();
        entity.Currencies = JsonSerializer.Serialize(country.Currencies, Json);
        entity.DrivingSide = drivingSide;
        entity.Timezones = country.Timezones.Where(t => !string.IsNullOrWhiteSpace(t)).ToArray();
        entity.FetchedAt = _time.GetUtcNow();

        if (isNew) _db.Countries.Add(entity);

        try
        {
            await _db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            // Ktoś zapisał ten kraj w tej samej chwili – jego wpis jest równie dobry
            _db.Entry(entity).State = EntityState.Detached;
        }

        return ToDto(entity);
    }

    private static CountryInfoDto ToDto(CountryInfo c) => new()
    {
        Code = c.Code.Trim(),
        Name = c.Name,
        FlagUrl = c.FlagUrl,
        Capital = c.Capital,
        Languages = c.Languages,
        Currencies = JsonSerializer.Deserialize<List<CurrencyDto>>(c.Currencies, Json) ?? new List<CurrencyDto>(),
        DrivingSide = c.DrivingSide,
        Timezones = c.Timezones,
    };
}
