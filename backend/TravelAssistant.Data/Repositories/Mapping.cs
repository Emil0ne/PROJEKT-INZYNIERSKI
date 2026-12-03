using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;
using TravelAssistant.Data.Contracts;
using TravelAssistant.Data.Entities;

namespace TravelAssistant.Data.Repositories;

/// <summary>Walidacja danych z frontu – czytelne komunikaty zamiast błędów bazy.</summary>
internal static partial class Validate
{
    private static readonly string[] TimeFormats = { "HH:mm", "H:mm", "HH:mm:ss" };

    [GeneratedRegex("^#[0-9A-Fa-f]{6}$")]
    private static partial Regex HexColor();

    [GeneratedRegex("^[A-Z]{3}$")]
    private static partial Regex CurrencyCode();

    public static string Title(string? value, string what)
    {
        var title = value?.Trim();
        if (string.IsNullOrEmpty(title)) throw new DataValidationException($"{what}: tytuł nie może być pusty.");
        if (title.Length > 255) throw new DataValidationException($"{what}: tytuł może mieć najwyżej 255 znaków.");
        return title;
    }

    public static string Currency(string? value)
    {
        var code = (value ?? "PLN").Trim().ToUpperInvariant();
        if (!CurrencyCode().IsMatch(code)) throw new DataValidationException($"Nieprawidłowy kod waluty: '{value}' (oczekiwano np. PLN, EUR).");
        return code;
    }

    public static string? Color(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        if (!HexColor().IsMatch(value)) throw new DataValidationException($"Nieprawidłowy kolor '{value}' (oczekiwano HEX, np. #10b981).");
        return value;
    }

    public static void Coordinates(double lat, double lng, string what)
    {
        if (lat is < -90 or > 90 || lng is < -180 or > 180 || double.IsNaN(lat) || double.IsNaN(lng))
            throw new DataValidationException($"{what}: współrzędne poza zakresem (lat {lat}, lng {lng}).");
    }

    public static void Dates(DateOnly? start, DateOnly? end)
    {
        if (start is not null && end is not null && end < start)
            throw new DataValidationException("Data zakończenia nie może być wcześniejsza niż data rozpoczęcia.");
    }

    public static decimal Money(decimal value, string what)
    {
        if (value < 0) throw new DataValidationException($"{what}: kwota nie może być ujemna.");
        return Math.Round(value, 2);
    }

    public static string ItemType(string? value)
    {
        var type = string.IsNullOrWhiteSpace(value) ? "activity" : value.Trim().ToLowerInvariant();
        if (type is not ("activity" or "transport"))
            throw new DataValidationException($"Nieprawidłowy typ punktu '{value}' (dozwolone: activity, transport).");
        return type;
    }

    public static TimeOnly? Time(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        if (TimeOnly.TryParseExact(value.Trim(), TimeFormats, CultureInfo.InvariantCulture, DateTimeStyles.None, out var time))
            return time;
        throw new DataValidationException($"Nieprawidłowa godzina '{value}' (oczekiwano HH:mm).");
    }

    public static string BudgetCategory(string? value)
    {
        var category = string.IsNullOrWhiteSpace(value) ? "Inne" : value.Trim();
        if (!AppDbContext.BudgetCategories.Contains(category))
            throw new DataValidationException(
                $"Nieprawidłowa kategoria '{value}' (dozwolone: {string.Join(", ", AppDbContext.BudgetCategories)}).");
        return category;
    }

    /// <summary>Kolumny jsonb przyjmują tylko poprawny JSON.</summary>
    public static string? Json(string? value, string what)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        try
        {
            using var _ = JsonDocument.Parse(value);
            return value;
        }
        catch (JsonException)
        {
            throw new DataValidationException($"{what}: niepoprawny format JSON.");
        }
    }
}

/// <summary>Zamiana encji bazy na modele kontraktu frontu i odwrotnie.</summary>
internal static class Map
{
    /// <summary>Kolory dni, gdy front nie poda własnego (jak w mockach frontu).</summary>
    private static readonly string[] DayColors = { "#10b981", "#2563eb", "#f59e0b", "#ef4444", "#8b5cf6", "#ec4899", "#14b8a6" };

    public static string DefaultDayColor(int dayNumber) => DayColors[(Math.Max(dayNumber, 1) - 1) % DayColors.Length];

    public static TripSummaryDto ToSummary(TripPlan p, DateOnly today) => new()
    {
        Id = p.Id.ToString(),
        Title = p.Title,
        Location = p.Location ?? p.Destination ?? "",
        StartDate = p.StartDate,
        EndDate = p.EndDate,
        Status = TripStatus.From(p.StartDate, p.EndDate, today),
        ImageUrl = p.ImageUrl ?? "",
        Lat = p.Lat,
        Lng = p.Lng,
        Zoom = p.Zoom,
        Budget = p.Budget ?? 0m,
        Currency = p.Currency.Trim(),
    };

    public static TripDto ToTrip(TripPlan p, DateOnly today)
    {
        var s = ToSummary(p, today);
        return new TripDto
        {
            Id = s.Id, Title = s.Title, Location = s.Location, StartDate = s.StartDate, EndDate = s.EndDate,
            Status = s.Status, ImageUrl = s.ImageUrl, Lat = s.Lat, Lng = s.Lng, Zoom = s.Zoom,
            Budget = s.Budget, Currency = s.Currency,
            Days = p.Days.OrderBy(d => d.DayNumber).Select(ToDay).ToList(),
        };
    }

    public static TripDayDto ToDay(TripDay d) => new()
    {
        Id = d.Id.ToString(),
        Date = d.Date,
        DayNumber = d.DayNumber,
        CustomTitle = d.Title ?? "",
        Color = d.Color ?? DefaultDayColor(d.DayNumber),
        Items = d.Items.OrderBy(i => i.OrderIndex).Select(ToItem).ToList(),
    };

    public static ScheduleItemDto ToItem(TripItem i) => new()
    {
        Id = i.Id.ToString(),
        Title = i.Title,
        Time = i.StartTime?.ToString("HH:mm", CultureInfo.InvariantCulture) ?? "",
        Type = i.Type,
        Lat = (double)i.Latitude,
        Lng = (double)i.Longitude,
        Cost = i.EstimatedCost,
    };

    /// <summary>
    /// Dni z frontu → encje. Zawsze nowe UUID: front wysyła własne id (np. "d-abc-1"),
    /// a harmonogram jest zapisywany w całości, więc stare wiersze i tak są zastępowane.
    /// </summary>
    public static List<TripDay> ToDayEntities(Guid tripId, IReadOnlyList<TripDayDto> days)
    {
        var duplicate = days.GroupBy(d => d.DayNumber).FirstOrDefault(g => g.Count() > 1);
        if (duplicate is not null)
            throw new DataValidationException($"Numer dnia {duplicate.Key} występuje w harmonogramie więcej niż raz.");

        return days.Select(d =>
        {
            if (d.DayNumber < 1) throw new DataValidationException("Numer dnia musi być większy od zera.");
            return new TripDay
            {
                Id = Guid.NewGuid(),
                TripPlanId = tripId,
                DayNumber = d.DayNumber,
                Date = d.Date,
                Title = string.IsNullOrWhiteSpace(d.CustomTitle) ? null : d.CustomTitle.Trim(),
                Color = Validate.Color(d.Color) ?? DefaultDayColor(d.DayNumber),
                Items = (d.Items ?? Array.Empty<ScheduleItemDto>())
                    .Select((item, index) => ToItemEntity(item, index, $"Dzień {d.DayNumber}"))
                    .ToList(),
            };
        }).ToList();
    }

    private static TripItem ToItemEntity(ScheduleItemDto item, int index, string where)
    {
        var what = $"{where}, punkt {index + 1}";
        Validate.Coordinates(item.Lat, item.Lng, what);
        return new TripItem
        {
            Id = Guid.NewGuid(),
            Title = Validate.Title(item.Title, what),
            Type = Validate.ItemType(item.Type),
            StartTime = Validate.Time(item.Time),
            EstimatedCost = Validate.Money(item.Cost, what),
            Latitude = (decimal)Math.Round(item.Lat, 6),
            Longitude = (decimal)Math.Round(item.Lng, 6),
            OrderIndex = index,
        };
    }

    public static BudgetItemDto ToBudgetItem(BudgetItem b) => new()
    {
        Id = b.Id.ToString(),
        Title = b.Title,
        Category = b.Category,
        Cost = b.Cost,
        Currency = b.Currency.Trim(),
    };

    public static PackingItemDto ToPacking(PackingListItem p) => new()
    {
        Id = p.Id.ToString(),
        Text = p.ItemName,
        Packed = p.IsPacked,
    };

    public static PlaceDto ToPlace(VisitedPlace v) => new()
    {
        Id = v.Id.ToString(),
        Name = v.Name,
        DisplayName = v.DisplayName,
        Lat = v.Lat,
        Lng = v.Lng,
        Color = v.Color,
    };

    public static UserDto ToUser(User u) => new()
    {
        Id = u.Id.ToString(),
        Email = u.Email,
        DisplayName = u.DisplayName,
    };
}
