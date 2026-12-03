using System.Text.Json.Serialization;

namespace TravelAssistant.API.Models.DTOs;

public class AskAssistantRequestDto
{
    [JsonPropertyName("trip")]
    public AssistantTripContextDto Trip { get; set; } = new();

    [JsonPropertyName("activeDayId")]
    public string ActiveDayId { get; set; } = string.Empty;

    [JsonPropertyName("prompt")]
    public string Prompt { get; set; } = string.Empty;
}

public class AssistantTripContextDto
{
    [JsonPropertyName("id")]
    public string Id { get; set; } = string.Empty;

    [JsonPropertyName("title")]
    public string Title { get; set; } = string.Empty;

    [JsonPropertyName("location")]
    public string Location { get; set; } = string.Empty;

    [JsonPropertyName("startDate")]
    public string StartDate { get; set; } = string.Empty;

    [JsonPropertyName("endDate")]
    public string EndDate { get; set; } = string.Empty;

    [JsonPropertyName("budget")]
    public decimal Budget { get; set; }

    [JsonPropertyName("currency")]
    public string Currency { get; set; } = "PLN";

    [JsonPropertyName("lat")]
    public double Lat { get; set; }

    [JsonPropertyName("lng")]
    public double Lng { get; set; }

    [JsonPropertyName("days")]
    public List<AssistantDayDto> Days { get; set; } = new();
}

public class AssistantDayDto
{
    [JsonPropertyName("id")]
    public string Id { get; set; } = string.Empty;

    [JsonPropertyName("date")]
    public string Date { get; set; } = string.Empty;

    [JsonPropertyName("dayNumber")]
    public int DayNumber { get; set; }

    [JsonPropertyName("customTitle")]
    public string CustomTitle { get; set; } = string.Empty;

    [JsonPropertyName("items")]
    public List<AssistantScheduleItemDto> Items { get; set; } = new();
}

public class AssistantScheduleItemDto
{
    [JsonPropertyName("id")]
    public string? Id { get; set; }

    [JsonPropertyName("title")]
    public string Title { get; set; } = string.Empty;

    [JsonPropertyName("time")]
    public string Time { get; set; } = "12:00";

    [JsonPropertyName("type")]
    public string Type { get; set; } = "activity";

    [JsonPropertyName("lat")]
    public double Lat { get; set; }

    [JsonPropertyName("lng")]
    public double Lng { get; set; }

    [JsonPropertyName("cost")]
    public decimal Cost { get; set; }
}

public class AskAssistantResponseDto
{
    [JsonPropertyName("message")]
    public string Message { get; set; } = string.Empty;

    [JsonPropertyName("suggestedItems")]
    public List<AssistantScheduleItemDto>? SuggestedItems { get; set; }

    [JsonPropertyName("reorderedDayItems")]
    public List<AssistantScheduleItemDto>? ReorderedDayItems { get; set; }
}