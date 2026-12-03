using System.Globalization;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Mvc;
using TravelAssistant.API.Models.DTOs;

namespace TravelAssistant.API.Controllers;

[ApiController]
[Route("api/[controller]")]
public class AssistantController : ControllerBase
{
    private readonly IHttpClientFactory _httpClientFactory;

    public AssistantController(IHttpClientFactory httpClientFactory)
    {
        _httpClientFactory = httpClientFactory;
    }

    [HttpPost("ask")]
    [ProducesResponseType(typeof(AskAssistantResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<AskAssistantResponseDto>> Ask(
        [FromBody] AskAssistantRequestDto request,
        CancellationToken cancellationToken)
    {
        var day = request.Trip.Days.FirstOrDefault(d => d.Id == request.ActiveDayId)
                  ?? request.Trip.Days.FirstOrDefault();

        if (day is null)
        {
            return Ok(new AskAssistantResponseDto
            {
                Message = "Wybierz dzień planu, a pomogę Ci go ulepszyć lub sprawdzić pogodę."
            });
        }

        var prompt = request.Prompt ?? string.Empty;
        var dayLabel = string.IsNullOrWhiteSpace(day.CustomTitle) ? $"Dzień {day.DayNumber}" : day.CustomTitle;

        // 1. Pytanie o pogodę -> pobieramy prognozę z Open-Meteo (bez klucza API)
        if (Regex.IsMatch(prompt, @"pogod|deszcz|temperatur|ubra|parasol|słońc|slonc", RegexOptions.IgnoreCase))
        {
            var weatherText = await GetOpenMeteoSummaryAsync(
                request.Trip.Lat,
                request.Trip.Lng,
                day.Date,
                request.Trip.Location,
                cancellationToken);

            return Ok(new AskAssistantResponseDto { Message = weatherText });
        }

        // 2. Optymalizacja kolejności punktów (najbliższy sąsiad)
        if (Regex.IsMatch(prompt, @"optymal|kolejn|tras[aęe]|sortuj|posortuj|uporządk|uporzadk|przeorganiz", RegexOptions.IgnoreCase))
        {
            if (day.Items.Count < 3)
            {
                return Ok(new AskAssistantResponseDto
                {
                    Message = $"W planie „{dayLabel}” jest za mało punktów ({day.Items.Count}), żeby optymalizować trasę."
                });
            }

            var beforeKm = RouteLengthKm(day.Items);
            var sorted = SortByNearestNeighbor(day.Items);
            var afterKm = RouteLengthKm(sorted);

            var sortedTimes = day.Items.Select(i => i.Time).OrderBy(ParseMinutes).ToList();
            var reordered = sorted.Select((item, idx) => new AssistantScheduleItemDto
            {
                Id = item.Id,
                Title = item.Title,
                Time = idx < sortedTimes.Count ? sortedTimes[idx] : item.Time,
                Type = item.Type,
                Lat = item.Lat,
                Lng = item.Lng,
                Cost = item.Cost
            }).ToList();

            var savedPct = beforeKm > 0 ? Math.Max(0, (int)Math.Round(((beforeKm - afterKm) / beforeKm) * 100)) : 0;
            return Ok(new AskAssistantResponseDto
            {
                Message = $"Zoptymalizowałem trasę dla „{dayLabel}” ({request.Trip.Location}): z {beforeKm:F1} km na {afterKm:F1} km (−{savedPct}%).",
                ReorderedDayItems = reordered
            });
        }

        // 3. Ocena tempa i budżetu dnia
        if (Regex.IsMatch(prompt, @"temp|budżet|budzet|koszt|ocen|ile wydam|wydatk", RegexOptions.IgnoreCase))
        {
            var km = RouteLengthKm(day.Items);
            var dayCost = day.Items.Sum(i => i.Cost);
            var dailyBudget = request.Trip.Days.Count > 0 ? request.Trip.Budget / request.Trip.Days.Count : request.Trip.Budget;
            var pace = day.Items.Count <= 2 ? "spokojne" : day.Items.Count <= 4 ? "umiarkowane" : "intensywne";

            return Ok(new AskAssistantResponseDto
            {
                Message = $"Tempo „{dayLabel}” jest {pace}: {day.Items.Count} pkt, dystans ok. {km:F1} km, szacowany koszt atrakcji {dayCost:0} {request.Trip.Currency} (dzienny budżet: ~{dailyBudget:0} {request.Trip.Currency})."
            });
        }

        // 4. Propozycje miejsc w okolicy (z przyciskiem "+ Dodaj do planu" na froncie)
        var centerLat = day.Items.Count > 0 ? day.Items.Average(i => i.Lat) : request.Trip.Lat;
        var centerLng = day.Items.Count > 0 ? day.Items.Average(i => i.Lng) : request.Trip.Lng;
        var city = string.IsNullOrWhiteSpace(request.Trip.Location) ? "okolica" : request.Trip.Location.Split(',')[0].Trim();
        var baseMinutes = day.Items.Count > 0 ? day.Items.Max(i => ParseMinutes(i.Time)) + 120 : 11 * 60;

        var suggestions = new List<AssistantScheduleItemDto>
        {
            new()
            {
                Id = $"api-{Guid.NewGuid():N}"[..12],
                Title = $"Lokalna restauracja / lunch – {city}",
                Time = FormatMinutes(Math.Min(baseMinutes, 20 * 60)),
                Type = "activity",
                Lat = centerLat + 0.004,
                Lng = centerLng + 0.005,
                Cost = 65
            },
            new()
            {
                Id = $"api-{Guid.NewGuid():N}"[..12],
                Title = $"Spacer / punkt widokowy – {city}",
                Time = FormatMinutes(Math.Min(baseMinutes + 120, 21 * 60)),
                Type = "activity",
                Lat = centerLat - 0.004,
                Lng = centerLng + 0.003,
                Cost = 0
            },
            new()
            {
                Id = $"api-{Guid.NewGuid():N}"[..12],
                Title = $"Kawiarnia / deser – {city}",
                Time = FormatMinutes(Math.Min(baseMinutes + 240, 22 * 60)),
                Type = "activity",
                Lat = centerLat + 0.002,
                Lng = centerLng - 0.005,
                Cost = 25
            }
        };

        return Ok(new AskAssistantResponseDto
        {
            Message = $"Propozycje w okolicy dla „{dayLabel}” ({city}). Możesz dodać wybrane punkty bezpośrednio do planu.",
            SuggestedItems = suggestions
        });
    }

    private async Task<string> GetOpenMeteoSummaryAsync(
        double lat,
        double lng,
        string dateIso,
        string location,
        CancellationToken cancellationToken)
    {
        if (lat == 0 && lng == 0)
        {
            return $"Brak współrzędnych dla „{location}”, żeby sprawdzić prognozę pogody.";
        }

        try
        {
            var client = _httpClientFactory.CreateClient();
            var url = string.Format(
                CultureInfo.InvariantCulture,
                "https://api.open-meteo.com/v1/forecast?latitude={0}&longitude={1}&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto",
                lat,
                lng);

            using var doc = await client.GetFromJsonAsync<JsonDocument>(url, cancellationToken);
            if (doc is null) return $"Nie udało się pobrać pogody z Open-Meteo dla „{location}”.";

            var daily = doc.RootElement.GetProperty("daily");
            var times = daily.GetProperty("time");
            var tMax = daily.GetProperty("temperature_2m_max");
            var tMin = daily.GetProperty("temperature_2m_min");
            var precip = daily.GetProperty("precipitation_probability_max");

            var idx = 0;
            for (var i = 0; i < times.GetArrayLength(); i++)
            {
                if (times[i].GetString() == dateIso)
                {
                    idx = i;
                    break;
                }
            }

            var dStr = times[idx].GetString() ?? dateIso;
            var maxVal = tMax[idx].GetDouble();
            var minVal = tMin[idx].GetDouble();
            var popVal = precip[idx].GetInt32();

            return $"Prognoza (Open-Meteo) dla {location} ({dStr}): temp. {minVal:0.#}°C – {maxVal:0.#}°C, szansa opadów: {popVal}%.";
        }
        catch
        {
            return $"Nie udało się połączyć z Open-Meteo dla „{location}”.";
        }
    }

    private static double RouteLengthKm(List<AssistantScheduleItemDto> items)
    {
        double sum = 0;
        for (var i = 1; i < items.Count; i++)
        {
            sum += DistanceKm(items[i - 1].Lat, items[i - 1].Lng, items[i].Lat, items[i].Lng);
        }
        return sum;
    }

    private static List<AssistantScheduleItemDto> SortByNearestNeighbor(List<AssistantScheduleItemDto> items)
    {
        var remaining = items.ToList();
        var ordered = new List<AssistantScheduleItemDto> { remaining[0] };
        remaining.RemoveAt(0);

        while (remaining.Count > 0)
        {
            var current = ordered[^1];
            var next = remaining
                .OrderBy(x => DistanceKm(current.Lat, current.Lng, x.Lat, x.Lng))
                .First();
            ordered.Add(next);
            remaining.Remove(next);
        }

        return ordered;
    }

    private static double DistanceKm(double lat1, double lon1, double lat2, double lon2)
    {
        const double r = 6371.0;
        var dLat = (lat2 - lat1) * Math.PI / 180.0;
        var dLon = (lon2 - lon1) * Math.PI / 180.0;
        var a = Math.Sin(dLat / 2) * Math.Sin(dLat / 2) +
                Math.Cos(lat1 * Math.PI / 180.0) * Math.Cos(lat2 * Math.PI / 180.0) *
                Math.Sin(dLon / 2) * Math.Sin(dLon / 2);
        return 2 * r * Math.Atan2(Math.Sqrt(a), Math.Sqrt(1 - a));
    }

    private static int ParseMinutes(string time)
    {
        var parts = (time ?? "12:00").Split(':');
        return int.TryParse(parts[0], out var h) && int.TryParse(parts.ElementAtOrDefault(1), out var m)
            ? h * 60 + m
            : 12 * 60;
    }

    private static string FormatMinutes(int totalMinutes)
    {
        var clamped = Math.Clamp(totalMinutes, 0, 23 * 60 + 59);
        return $"{clamped / 60:D2}:{clamped % 60:D2}";
    }
}