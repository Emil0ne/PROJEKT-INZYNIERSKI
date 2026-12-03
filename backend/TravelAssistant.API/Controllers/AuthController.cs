using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using TravelAssistant.Data;
using TravelAssistant.Data.Entities;

namespace TravelAssistant.API.Controllers;

[ApiController]
[Route("api/[controller]")]
public class AuthController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly IConfiguration _configuration;
    private readonly PasswordHasher<User> _passwordHasher = new();

    public AuthController(AppDbContext db, IConfiguration configuration)
    {
        _db = db;
        _configuration = configuration;
    }

    [HttpPost("register")]
    [ProducesResponseType(typeof(AuthResponseDto), StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<AuthResponseDto>> Register([FromBody] RegisterRequestDto request, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(request.Email) || string.IsNullOrWhiteSpace(request.Password))
            return BadRequest(new { message = "E-mail i hasło są wymagane." });

        if (request.Password.Length < 6)
            return BadRequest(new { message = "Hasło musi mieć co najmniej 6 znaków." });

        var normalizedEmail = request.Email.Trim().ToLowerInvariant();
        var exists = await _db.Users.AnyAsync(u => u.Email.ToLower() == normalizedEmail, ct);
        if (exists)
            return Conflict(new { message = "Użytkownik o podanym adresie e-mail już istnieje." });

        var user = new User
        {
            Id = Guid.NewGuid(),
            Email = normalizedEmail,
            DisplayName = string.IsNullOrWhiteSpace(request.DisplayName)
                ? normalizedEmail.Split('@')[0]
                : request.DisplayName.Trim()
        };
        user.PasswordHash = _passwordHasher.HashPassword(user, request.Password);

        _db.Users.Add(user);
        await _db.SaveChangesAsync(ct);

        var tokenResult = GenerateJwtToken(user);
        return CreatedAtAction(nameof(Me), new AuthResponseDto(
            Token: tokenResult.Token,
            ExpiresAt: tokenResult.ExpiresAt,
            User: ToUserDto(user)
        ));
    }

    [HttpPost("login")]
    [ProducesResponseType(typeof(AuthResponseDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<ActionResult<AuthResponseDto>> Login([FromBody] LoginRequestDto request, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(request.Email) || string.IsNullOrWhiteSpace(request.Password))
            return Unauthorized(new { message = "Nieprawidłowy e-mail lub hasło." });

        var normalizedEmail = request.Email.Trim().ToLowerInvariant();
        var user = await _db.Users.FirstOrDefaultAsync(u => u.Email.ToLower() == normalizedEmail, ct);
        if (user is null)
            return Unauthorized(new { message = "Nieprawidłowy e-mail lub hasło." });

        var verifyResult = _passwordHasher.VerifyHashedPassword(user, user.PasswordHash, request.Password);
        if (verifyResult == PasswordVerificationResult.Failed)
            return Unauthorized(new { message = "Nieprawidłowy e-mail lub hasło." });

        var tokenResult = GenerateJwtToken(user);
        return Ok(new AuthResponseDto(
            Token: tokenResult.Token,
            ExpiresAt: tokenResult.ExpiresAt,
            User: ToUserDto(user)
        ));
    }

    [Authorize]
    [HttpGet("me")]
    [ProducesResponseType(typeof(UserDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<ActionResult<UserDto>> Me(CancellationToken ct)
    {
        var rawId = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("sub");
        if (!Guid.TryParse(rawId, out var userId))
            return Unauthorized();

        var user = await _db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user is null)
            return NotFound();

        return Ok(ToUserDto(user));
    }

    private (string Token, DateTimeOffset ExpiresAt) GenerateJwtToken(User user)
    {
        var jwtSection = _configuration.GetSection("Jwt");
        var key = jwtSection["Key"]
            ?? throw new InvalidOperationException("Brak klucza podpisywania JWT w konfiguracji (Jwt:Key).");
        var issuer = jwtSection["Issuer"] ?? "TravelAssistant.API";
        var audience = jwtSection["Audience"] ?? "TravelAssistant.Client";
        var expireMinutes = int.TryParse(jwtSection["ExpireMinutes"], out var mins) && mins > 0 ? mins : 10080;

        var expiresAt = DateTimeOffset.UtcNow.AddMinutes(expireMinutes);
        var claims = new[]
        {
            new Claim(JwtRegisteredClaimNames.Sub, user.Id.ToString()),
            new Claim(ClaimTypes.NameIdentifier, user.Id.ToString()),
            new Claim(JwtRegisteredClaimNames.Email, user.Email),
            new Claim(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString())
        };

        var signingKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(key));
        var credentials = new SigningCredentials(signingKey, SecurityAlgorithms.HmacSha256);

        var tokenDescriptor = new JwtSecurityToken(
            issuer: issuer,
            audience: audience,
            claims: claims,
            notBefore: DateTime.UtcNow,
            expires: expiresAt.UtcDateTime,
            signingCredentials: credentials
        );

        var tokenString = new JwtSecurityTokenHandler().WriteToken(tokenDescriptor);
        return (tokenString, expiresAt);
    }

    private static UserDto ToUserDto(User user) => new(
        Id: user.Id,
        Email: user.Email,
        DisplayName: user.DisplayName ?? user.Email
    );
}

public record RegisterRequestDto(string Email, string Password, string? DisplayName);
public record LoginRequestDto(string Email, string Password);
public record UserDto(Guid Id, string Email, string DisplayName);
public record AuthResponseDto(string Token, DateTimeOffset ExpiresAt, UserDto User);