using System.Security.Claims;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using TravelAssistant.Data;
using TravelAssistant.Data.Entities;

namespace TravelAssistant.API.Controllers;

[ApiController]
[Route("api/visited-places")]
public class VisitedPlacesController : ControllerBase
{
    // Domyślny użytkownik demo (zgodny z SeedData.DemoUserId), gdy brak tokenu JWT
    private static readonly Guid FallbackUserId = Guid.Parse("11111111-1111-1111-1111-111111111111");

    private readonly AppDbContext _db;

    public VisitedPlacesController(AppDbContext db)
    {
        _db = db;
    }

    private Guid GetUserId()
    {
        var raw = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("sub");
        return Guid.TryParse(raw, out var id) ? id : FallbackUserId;
    }

    private static VisitedPlaceDto ToDto(VisitedPlace p) => new(
        Id: p.Id.ToString(),
        Name: p.Name,
        DisplayName: p.DisplayName,
        Lat: p.Lat,
        Lng: p.Lng,
        Color: p.Color
    );

    // GET /api/visited-places
    [HttpGet]
    public async Task<ActionResult<List<VisitedPlaceDto>>> GetVisitedPlaces(CancellationToken ct)
    {
        var userId = GetUserId();
        var places = await _db.VisitedPlaces
            .AsNoTracking()
            .Where(p => p.UserId == userId)
            .OrderByDescending(p => p.CreatedAt)
            .ToListAsync(ct);

        return Ok(places.Select(ToDto).ToList());
    }

    // POST /api/visited-places
    [HttpPost]
    public async Task<ActionResult<VisitedPlaceDto>> AddVisitedPlace([FromBody] CreateVisitedPlaceRequest body, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(body.Name))
            return BadRequest(new { message = "Nazwa miejsca jest wymagana." });

        if (body.Lat < -90 || body.Lat > 90 || body.Lng < -180 || body.Lng > 180)
            return BadRequest(new { message = "Nieprawidłowe współrzędne geograficzne." });

        var userId = GetUserId();
        var entity = new VisitedPlace
        {
            Id = Guid.NewGuid(),
            UserId = userId,
            Name = body.Name.Trim(),
            DisplayName = string.IsNullOrWhiteSpace(body.DisplayName) ? body.Name.Trim() : body.DisplayName.Trim(),
            Lat = body.Lat,
            Lng = body.Lng,
            Color = string.IsNullOrWhiteSpace(body.Color) ? "#10b981" : body.Color.Trim()
        };

        _db.VisitedPlaces.Add(entity);
        await _db.SaveChangesAsync(ct);

        var dto = ToDto(entity);
        return Created($"/api/visited-places/{entity.Id}", dto);
    }

    // DELETE /api/visited-places/{id}
    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> DeleteVisitedPlace(Guid id, CancellationToken ct)
    {
        var userId = GetUserId();
        var entity = await _db.VisitedPlaces.FirstOrDefaultAsync(p => p.Id == id && p.UserId == userId, ct);
        if (entity is null) return NotFound();

        _db.VisitedPlaces.Remove(entity);
        await _db.SaveChangesAsync(ct);
        return NoContent();
    }
}

public record VisitedPlaceDto(
    string Id,
    string Name,
    string? DisplayName,
    double Lat,
    double Lng,
    string? Color
);

public record CreateVisitedPlaceRequest(
    string Name,
    string? DisplayName,
    double Lat,
    double Lng,
    string? Color
);