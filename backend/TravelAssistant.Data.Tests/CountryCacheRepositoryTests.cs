using TravelAssistant.Data.Contracts;

namespace TravelAssistant.Data.Tests;

[Collection("db")]
public class CountryCacheRepositoryTests
{
    private readonly DatabaseFixture _fx;

    public CountryCacheRepositoryTests(DatabaseFixture fx) => _fx = fx;

    private static CountryInfoDto Japan(string name = "Japonia") => new()
    {
        Code = "jp",
        Name = name,
        FlagUrl = "https://flagcdn.com/w80/jp.png",
        Capital = "Tokio",
        Languages = new[] { "japoński" },
        Currencies = new[] { new CurrencyDto { Code = "JPY", Name = "jen japoński" } },
        DrivingSide = "Left",
        Timezones = new[] { "UTC+09:00" },
    };

    [Fact]
    public async Task Kraj_zapisany_raz_jest_czytany_z_bazy()
    {
        await using var db = _fx.CreateContext();
        var repo = _fx.Countries(db);

        var saved = await repo.SaveAsync(Japan());
        var read = await _fx.Countries(_fx.CreateContext()).GetAsync("JP");

        Assert.Equal("JP", saved.Code);                              // kod znormalizowany
        Assert.NotNull(read);
        Assert.Equal("Japonia", read!.Name);
        Assert.Equal("left", read.DrivingSide);
        Assert.Equal("JPY", read.Currencies.Single().Code);
        Assert.Equal(new[] { "japoński" }, read.Languages);
    }

    [Fact]
    public async Task Nadpisanie_kraju_i_wygasanie_bufora()
    {
        await using var db = _fx.CreateContext();
        var repo = _fx.Countries(db);
        await repo.SaveAsync(Japan() with { Code = "KR", Name = "Korea" });
        await repo.SaveAsync(Japan() with { Code = "KR", Name = "Korea Południowa" });   // upsert, bez duplikatu

        // 10 dni później: z domyślnym limitem (30 dni) nadal w buforze, z limitem 7 dni – do odświeżenia
        var later = _fx.Countries(_fx.CreateContext(), DatabaseFixture.Today.AddDays(10));
        Assert.Equal("Korea Południowa", (await later.GetAsync("kr"))!.Name);
        Assert.Null(await later.GetAsync("KR", maxAge: TimeSpan.FromDays(7)));
    }

    [Fact]
    public async Task Bledny_kod_kraju_i_brak_kraju()
    {
        await using var db = _fx.CreateContext();
        var repo = _fx.Countries(db);

        Assert.Null(await repo.GetAsync("XQ"));                      // poprawny format, ale nie ma w buforze
        await Assert.ThrowsAsync<DataValidationException>(() => repo.GetAsync("POL"));
        await Assert.ThrowsAsync<DataValidationException>(() => repo.GetAsync("1A"));
        await Assert.ThrowsAsync<DataValidationException>(() => repo.SaveAsync(Japan() with { DrivingSide = "middle" }));
    }
}
