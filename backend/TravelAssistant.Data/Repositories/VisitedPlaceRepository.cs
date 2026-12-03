using Microsoft.EntityFrameworkCore;
using TravelAssistant.Data.Contracts;
using TravelAssistant.Data.Entities;

namespace TravelAssistant.Data.Repositories;

public class VisitedPlaceRepository : IVisitedPlaceRepository
{
    private readonly AppDbContext _db;

    public VisitedPlaceRepository(AppDbContext db) => _db = db;

    public async Task<IReadOnlyList<PlaceDto>> GetAllAsync(Guid userId, CancellationToken ct = default)
    {
        var places = await _db.VisitedPlaces
            .AsNoTracking()
            .Where(v => v.UserId == userId)
            .OrderBy(v => v.VisitedAt)
            .ThenBy(v => v.Name)
            .ToListAsync(ct);
        return places.Select(Map.ToPlace).ToList();
    }

    public async Task<PlaceDto> AddAsync(Guid userId, PlaceDto place, CancellationToken ct = default)
    {
        Validate.Coordinates(place.Lat, place.Lng, "Miejsce");
        var name = Validate.Title(place.Name, "Miejsce");

        // Współrzędne jak w kolumnie (6 miejsc po przecinku ≈ 10 cm) – to samo miejsce nie dubluje się
        var lat = Math.Round(place.Lat, 6);
        var lng = Math.Round(place.Lng, 6);

        var existing = await _db.VisitedPlaces
            .AsNoTracking()
            .FirstOrDefaultAsync(v => v.UserId == userId && v.Lat == lat && v.Lng == lng, ct);
        if (existing is not null) return Map.ToPlace(existing);

        var entity = new VisitedPlace
        {
            Id = Guid.NewGuid(),
            UserId = userId,
            Name = name,
            DisplayName = place.DisplayName,
            Lat = lat,
            Lng = lng,
            Color = Validate.Color(place.Color),
            Kind = "city",
            VisitedAt = DateTimeOffset.UtcNow,
        };
        _db.VisitedPlaces.Add(entity);
        await _db.SaveChangesAsync(ct);
        return Map.ToPlace(entity);
    }

    public async Task<bool> DeleteAsync(Guid userId, Guid placeId, CancellationToken ct = default)
    {
        var deleted = await _db.VisitedPlaces
            .Where(v => v.Id == placeId && v.UserId == userId)
            .ExecuteDeleteAsync(ct);
        return deleted > 0;
    }
}
