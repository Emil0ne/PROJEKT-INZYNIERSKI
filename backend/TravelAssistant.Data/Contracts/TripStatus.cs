namespace TravelAssistant.Data.Contracts;

/// <summary>Status podróży liczony z dat (nie jest przechowywany w bazie – nie może się rozsynchronizować).</summary>
public static class TripStatus
{
    public const string Upcoming = "upcoming";
    public const string Ongoing = "ongoing";
    public const string Past = "past";

    public static string From(DateOnly? start, DateOnly? end, DateOnly today)
    {
        if (start is null || today < start) return Upcoming;
        if (end is not null && today > end) return Past;
        return Ongoing;
    }

    /// <summary>Kolejność na liście: trwające, nadchodzące, zakończone (jak w Dashboardzie).</summary>
    public static int SortOrder(string status) => status switch
    {
        Ongoing => 0,
        Upcoming => 1,
        _ => 2,
    };
}

/// <summary>Błędne dane wejściowe (API powinno zwrócić 400 Bad Request z komunikatem).</summary>
public class DataValidationException : Exception
{
    public DataValidationException(string message) : base(message) { }
}

/// <summary>Konflikt z istniejącymi danymi, np. zajęty e-mail (API powinno zwrócić 409 Conflict).</summary>
public class DataConflictException : Exception
{
    public DataConflictException(string message) : base(message) { }
}
