using Microsoft.EntityFrameworkCore;
using Npgsql;
using TravelAssistant.Data.Contracts;
using TravelAssistant.Data.Entities;

namespace TravelAssistant.Data.Repositories;

public class UserRepository : IUserRepository
{
    private readonly AppDbContext _db;

    public UserRepository(AppDbContext db) => _db = db;

    private static string Normalize(string email) => email.Trim().ToLowerInvariant();

    public async Task<UserCredentials?> GetCredentialsByEmailAsync(string email, CancellationToken ct = default)
    {
        var normalized = Normalize(email);
        var user = await _db.Users
            .AsNoTracking()
            .FirstOrDefaultAsync(u => u.Email.ToLower() == normalized, ct);

        return user is null
            ? null
            : new UserCredentials { Id = user.Id, Email = user.Email, PasswordHash = user.PasswordHash, DisplayName = user.DisplayName };
    }

    public async Task<UserDto?> GetByIdAsync(Guid userId, CancellationToken ct = default)
    {
        var user = await _db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == userId, ct);
        return user is null ? null : Map.ToUser(user);
    }

    public async Task<UserDto> CreateAsync(string email, string passwordHash, string? displayName, CancellationToken ct = default)
    {
        var normalized = Normalize(email);
        if (normalized.Length is 0 or > 255 || !normalized.Contains('@'))
            throw new DataValidationException("Nieprawidłowy adres e-mail.");
        if (string.IsNullOrWhiteSpace(passwordHash))
            throw new DataValidationException("Brak hasha hasła.");

        if (await _db.Users.AnyAsync(u => u.Email.ToLower() == normalized, ct))
            throw new DataConflictException("Konto z tym adresem e-mail już istnieje.");

        var user = new User
        {
            Id = Guid.NewGuid(),
            Email = normalized,
            PasswordHash = passwordHash,
            DisplayName = string.IsNullOrWhiteSpace(displayName) ? null : displayName.Trim(),
        };
        _db.Users.Add(user);

        try
        {
            await _db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            // Dwie rejestracje tego samego e-maila w tej samej chwili
            throw new DataConflictException("Konto z tym adresem e-mail już istnieje.");
        }

        return Map.ToUser(user);
    }
}
