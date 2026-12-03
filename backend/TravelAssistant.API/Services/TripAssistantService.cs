using System.Globalization;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using TravelAssistant.API.Models.DTOs;
using TravelAssistant.API.Services;

namespace TravelAssistant.API.Services;

public interface ITripAssistantService
{
    Task<AskAssistantResponseDto> AskAsync(AskAssistantRequestDto request, CancellationToken cancellationToken);
}

public class TripAssistantService : ITripAssistantService
{
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly IConfiguration _configuration;
    private readonly ILogger<TripAssistantService> _logger;

    public TripAssistantService(
        IHttpClientFactory httpClientFactory,
        IConfiguration configuration,
        ILogger<TripAssistantService> logger)
    {
        _httpClientFactory = httpClientFactory;
        _configuration = configuration;
        _logger = logger;
    }

    public async Task<AskAssistantResponseDto> AskAsync(AskAssistantRequestDto request, CancellationToken cancellationToken)
    {
        var day = request.Trip.Days.FirstOrDefault(d => d.Id == request.ActiveDayId)
                  ?? request.Trip.Days.FirstOrDefault();

        if (day is null)
        {
            return new AskAssistantResponseDto
            {
                Message = "Wybierz dzień planu, a pomogę Ci go ulepszyć lub sprawdzić pogodę."
            };
        }

        var prompt = request.Prompt ?? string.Empty;
        var apiKey = _configuration["OpenAI:ApiKey"] ?? Environment.GetEnvironmentVariable("OPENAI_API_KEY");
        var model = _configuration["OpenAI:Model"] ?? "gpt-4o-mini";

        if (!string.IsNullOrWhiteSpace(apiKey))
        {
            try
            {
                return await AskWithOpenAiToolsAsync(request, day, prompt, apiKey, model, cancellationToken);
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Błąd Tool Calling w OpenAI, przechodzę na lokalny tryb narzędzi.");
            }
        }

        return await ExecuteLocalFallbackAsync(request, day, prompt, cancellationToken);
    }

    private async Task<AskAssistantResponseDto> AskWithOpenAiToolsAsync(
        AskAssistantRequestDto request,
        AssistantDayDto day,
        string prompt,
        string apiKey,
        string model,
        CancellationToken cancellationToken)
    {
        var client = _httpClientFactory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", apiKey);

        List<AssistantScheduleItemDto>? suggestedItems = null;
        List<AssistantScheduleItemDto>? reorderedItems = null;

        var daySummary = JsonSerializer.Serialize(new
        {
            tripTitle = request.Trip.Title,
            location = request.Trip.Location,
            lat = request.Trip.Lat,
            lng = request.Trip.Lng,
            budget = request.Trip.Budget,
            currency = request.Trip.Currency,
            daysCount = request.Trip.Days.Count,
            activeDay = new
            {
                day.Id,
                day.Date,
                day.DayNumber,
                day.CustomTitle,
                items = day.Items
            }
        });

        var messages = new List<object>
        {
            new
            {
                role = "system",
                content = "Jesteś asystentem planowania podróży. Korzystaj z dostępnych narzędzi (tools) zawsze, gdy pytanie dotyczy pogody, kolejności/optymalizacji trasy, oceny tempa/budżetu lub propozycji nowych miejsc w okolicy. Odpowiadaj zwięźle po polsku."
            },
            new
            {
                role = "user",
                content = $"Kontekst podróży i aktywnego dnia: {daySummary}\n\nPolecenie użytkownika: {prompt}"
            }
        };

        var tools = BuildToolsDefinition();

        for (var step = 0; step < 4; step++)
        {
            var payload = new
            {
                model,
                messages,
                tools,
                tool_choice = "auto"
            };

            using var response = await client.PostAsJsonAsync(
                "https://api.openai.com/v1/chat/completions",
                payload,
                cancellationToken);

            response.EnsureSuccessStatusCode();
            using var doc = await response.Content.ReadFromJsonAsync<JsonDocument>(cancellationToken: cancellationToken);
            var messageEl = doc!.RootElement
                .GetProperty("choices")[0]
                .GetProperty("message");

            if (!messageEl.TryGetProperty("tool_calls", out var toolCallsEl) ||
                toolCallsEl.ValueKind != JsonValueKind.Array ||
                toolCallsEl.GetArrayLength() == 0)
            {
                var finalText = messageEl.TryGetProperty("content", out var contentEl) && contentEl.ValueKind == JsonValueKind.String
                    ? contentEl.GetString() ?? string.Empty
                    : string.Empty;

                return new AskAssistantResponseDto
                {
                    Message = string.IsNullOrWhiteSpace(finalText) ? "Gotowe." : finalText,
                    SuggestedItems = suggestedItems,
                    ReorderedDayItems = reorderedItems
                };
            }

            messages.Add(JsonSerializer.Deserialize<object>(messageEl.GetRawText())!);

            foreach (var call in toolCallsEl.EnumerateArray())
            {
                var callId = call.GetProperty("id").GetString() ?? Guid.NewGuid().ToString("N");
                var fn = call.GetProperty("function");
                var fnName = fn.GetProperty("name").GetString() ?? string.Empty;
                var argsRaw = fn.TryGetProperty("arguments", out var argsEl) && argsEl.ValueKind == JsonValueKind.String
                    ? argsEl.GetString() ?? "{}"
                    : "{}";

                using var argsDoc = JsonDocument.Parse(string.IsNullOrWhiteSpace(argsRaw) ? "{}" : argsRaw);
                var argsRoot = argsDoc.RootElement;

                string toolOutput;
                switch (fnName)
                {
                    case "get_weather_forecast":
                    {
                        var lat = argsRoot.TryGetProperty("lat", out var pLat) && pLat.TryGetDouble(out var vLat) ? vLat : request.Trip.Lat;
                        var lng = argsRoot.TryGetProperty("lng", out var pLng) && pLng.TryGetDouble(out var vLng) ? vLng : request.Trip.Lng;
                        var date = argsRoot.TryGetProperty("date", out var pDate) && pDate.ValueKind == JsonValueKind.String && !string.IsNullOrWhiteSpace(pDate.GetString())
                            ? pDate.GetString()!
                            : day.Date;
                        toolOutput = await GetOpenMeteoSummaryAsync(lat, lng, date, request.Trip.Location, cancellationToken);
                        break;
                    }
                    case "optimize_day_route":
                    {
                        var opt = OptimizeRouteTool(request, day);
                        toolOutput = opt.Summary;
                        if (opt.Reordered is not null) reorderedItems = opt.Reordered;
                        break;
                    }
                    case "assess_day_plan":
                    {
                        toolOutput = AssessDayTool(request, day);
                        break;
                    }
                    case "suggest_nearby_places":
                    {
                        var category = argsRoot.TryGetProperty("category", out var pCat) && pCat.ValueKind == JsonValueKind.String
                            ? pCat.GetString() ?? string.Empty
                            : string.Empty;
                        var count = argsRoot.TryGetProperty("count", out var pCnt) && pCnt.TryGetInt32(out var vCnt)
                            ? Math.Clamp(vCnt, 1, 5)
                            : 3;

                        var generated = SuggestNearbyTool(request, day, category, count);
                        suggestedItems = generated;
                        toolOutput = JsonSerializer.Serialize(new { count = generated.Count, items = generated });
                        break;
                    }
                    default:
                        toolOutput = "Nieznane narzędzie.";
                        break;
                }

                messages.Add(new
                {
                    role = "tool",
                    tool_call_id = callId,
                    content = toolOutput
                });
            }
        }

        return new AskAssistantResponseDto
        {
            Message = "Zakończono przetwarzanie polecenia.",
            SuggestedItems = suggestedItems,
            ReorderedDayItems = reorderedItems
        };
    }

    private async Task<AskAssistantResponseDto> ExecuteLocalFallbackAsync(
        AskAssistantRequestDto request,
        AssistantDayDto day,
        string prompt,
        CancellationToken cancellationToken)
    {
        if (Regex.IsMatch(prompt, @"pogod|deszcz|temperatur|ubra|parasol|słońc|slonc", RegexOptions.IgnoreCase))
        {
            var weatherText = await GetOpenMeteoSummaryAsync(
                request.Trip.Lat,
                request.Trip.Lng,
                day.Date,
                request.Trip.Location,
                cancellationToken);

            return new AskAssistantResponseDto { Message = weatherText };
        }

        if (Regex.IsMatch(prompt, @"optymal|kolejn|tras[aęe]|sortuj|posortuj|uporządk|uporzadk|przeorganiz", RegexOptions.IgnoreCase))
        {
            var opt = OptimizeRouteTool(request, day);
            return new AskAssistantResponseDto
            {
                Message = opt.Summary,
                ReorderedDayItems = opt.Reordered
            };
        }

        if (Regex.IsMatch(prompt, @"temp|budżet|budzet|koszt|ocen|ile wydam|wydatk", RegexOptions.IgnoreCase))
        {
            return new AskAssistantResponseDto { Message = AssessDayTool(request, day) };
        }

        var suggestions = SuggestNearbyTool(request, day, string.Empty, 3);
        var dayLabel = GetDayLabel(day);
        var city = GetCityLabel(request.Trip.Location);
        return new AskAssistantResponseDto
        {
            Message = $"Propozycje w okolicy dla „{dayLabel}” ({city}). Możesz dodać wybrane punkty bezpośrednio do planu.",
            SuggestedItems = suggestions
        };
    }

    private static object[] BuildToolsDefinition() =>
    [
        new
        {
            type = "function",
            function = new
            {
                name = "get_weather_forecast",
                description = "Pobiera prognozę pogody z Open-Meteo dla podanych współrzędnych i daty dnia.",
                parameters = new
                {
                    type = "object",
                    properties = new
                    {
                        lat = new { type = "number", description = "Szerokość geograficzna" },
                        lng = new { type = "number", description = "Długość geograficzna" },
                        date = new { type = "string", description = "Data w formacie YYYY-MM-DD" }
                    },
                    required = new[] { "lat", "lng", "date" }
                }
            }
        },
        new
        {
            type = "function",
            function = new
            {
                name = "optimize_day_route",
                description = "Optymalizuje kolejność punktów aktywnego dnia metodą najbliższego sąsiada i zwraca zaktualizowaną listę punktów.",
                parameters = new
                {
                    type = "object",
                    properties = new { }
                }
            }
        },
        new
        {
            type = "function",
            function = new
            {
                name = "assess_day_plan",
                description = "Ocenia tempo zwiedzania, łączny dystans oraz koszty aktywnego dnia w odniesieniu do budżetu.",
                parameters = new
                {
                    type = "object",
                    properties = new { }
                }
            }
        },
        new
        {
            type = "function",
            function = new
            {
                name = "suggest_nearby_places",
                description = "Proponuje nowe punkty w okolicy aktywnego dnia, które użytkownik może dodać do harmonogramu.",
                parameters = new
                {
                    type = "object",
                    properties = new
                    {
                        category = new { type = "string", description = "Kategoria lub typ miejsca np. jedzenie, muzeum, spacer, kawiarnia" },
                        count = new { type = "integer", description = "Liczba propozycji od 1 do 5" }
                    }
                }
            }
        }
    ];

    private static (string Summary, List<AssistantScheduleItemDto>? Reordered) OptimizeRouteTool(
        AskAssistantRequestDto request,
        AssistantDayDto day)
    {
        var dayLabel = GetDayLabel(day);
        if (day.Items.Count < 3)
        {
            return ($"W planie „{dayLabel}” jest za mało punktów ({day.Items.Count}), żeby optymalizować trasę.", null);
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
        return (
            $"Zoptymalizowałem trasę dla „{dayLabel}” ({request.Trip.Location}): z {beforeKm:F1} km na {afterKm:F1} km (−{savedPct}%).",
            reordered
        );
    }

    private static string AssessDayTool(AskAssistantRequestDto request, AssistantDayDto day)
    {
        var dayLabel = GetDayLabel(day);
        var km = RouteLengthKm(day.Items);
        var dayCost = day.Items.Sum(i => i.Cost);
        var dailyBudget = request.Trip.Days.Count > 0 ? request.Trip.Budget / request.Trip.Days.Count : request.Trip.Budget;
        var pace = day.Items.Count <= 2 ? "spokojne" : day.Items.Count <= 4 ? "umiarkowane" : "intensywne";

        return $"Tempo „{dayLabel}” jest {pace}: {day.Items.Count} pkt, dystans ok. {km:F1} km, szacowany koszt atrakcji {dayCost:0} {request.Trip.Currency} (dzienny budżet: ~{dailyBudget:0} {request.Trip.Currency}).";
    }

    private static List<AssistantScheduleItemDto> SuggestNearbyTool(
        AskAssistantRequestDto request,
        AssistantDayDto day,
        string category,
        int count)
    {
        var centerLat = day.Items.Count > 0 ? day.Items.Average(i => i.Lat) : request.Trip.Lat;
        var centerLng = day.Items.Count > 0 ? day.Items.Average(i => i.Lng) : request.Trip.Lng;
        var city = GetCityLabel(request.Trip.Location);
        var baseMinutes = day.Items.Count > 0 ? day.Items.Max(i => ParseMinutes(i.Time)) + 120 : 11 * 60;

        var templates = string.IsNullOrWhiteSpace(category)
            ? new[]
            {
                ($"Lokalna restauracja / lunch – {city}", 65m, 0.004, 0.005),
                ($"Spacer / punkt widokowy – {city}", 0m, -0.004, 0.003),
                ($"Kawiarnia / deser – {city}", 25m, 0.002, -0.005)
            }
            : Enumerable.Range(1, count).Select(i =>
                ($"{category.Trim()} #{i} – {city}", 30m * i, 0.003 * i, -0.003 * i)).ToArray();

        return templates.Take(count).Select((t, idx) => new AssistantScheduleItemDto
        {
            Id = $"api-{Guid.NewGuid():N}"[..12],
            Title = t.Item1,
            Time = FormatMinutes(Math.Min(baseMinutes + idx * 120, 21 * 60)),
            Type = "activity",
            Lat = centerLat + t.Item3,
            Lng = centerLng + t.Item4,
            Cost = t.Item2
        }).ToList();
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

    private static string GetDayLabel(AssistantDayDto day) =>
        string.IsNullOrWhiteSpace(day.CustomTitle) ? $"Dzień {day.DayNumber}" : day.CustomTitle;

    private static string GetCityLabel(string? location) =>
        string.IsNullOrWhiteSpace(location) ? "okolica" : location.Split(',')[0].Trim();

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

    private static int ParseMinutes(string? time)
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