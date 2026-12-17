using Microsoft.EntityFrameworkCore;
using TravelAssistant.Data.Entities;

namespace TravelAssistant.Data;

/// <summary>
/// Dane w migracji: tylko konto demo (login: demo@travel.local / haslo123, hash bcrypt zgodny z BCrypt.Net).
/// Podróże demo wstawia DemoDataSeeder przy uruchomieniu – ich daty zależą od dnia startu
/// (trwająca podróż zawsze "w trakcie"), czego nie da się zapisać na sztywno w migracji.
/// </summary>
internal static class SeedData
{
    public static readonly Guid DemoUserId = Guid.Parse("11111111-1111-1111-1111-111111111111");

    // Stała data, żeby migracja nie zmieniała się przy każdym `migrations add`
    private static readonly DateTimeOffset SeededAt = new(2026, 11, 18, 0, 0, 0, TimeSpan.Zero);

    public static void Apply(ModelBuilder b)
    {
        b.Entity<User>().HasData(new User
        {
            Id = DemoUserId,
            Email = "demo@travel.local",
            PasswordHash = "$2a$11$kYKl/oiJXXfx1Smier4R8OapmX3wACa7GILLJeMVOufdwHW3kqhDG", // haslo123
            DisplayName = "Demo User",
            CreatedAt = SeededAt,
            UpdatedAt = SeededAt,
        });
    }
}
