import { describe, expect, it } from 'vitest';
import { saveTripAiInfo } from './tripAiInfo';
import { getLocalInfo, suggestPackingItems } from './tripInfoApi';

const AI_INFO = {
  culture: ['Kolację jada się po 21:00.'],
  law: ['Zakaz picia alkoholu na ulicy.'],
  costsNote: 'Obiad 15–20 EUR, kawa 1,50 EUR.',
};

describe('getLocalInfo', () => {
  it('dla kraju z danymi demo zwraca dane demo', async () => {
    const info = await getLocalInfo('IT', 'Rzym, Włochy');
    expect(info.source).toBe('demo');
    expect(info.culture.length).toBeGreaterThan(0);
    expect(info.averageCosts.length).toBeGreaterThan(0);
    expect(info.costsNote).toBeUndefined();
  });

  it('bez kodu kraju rozpoznaje kraj po nazwie celu', async () => {
    expect((await getLocalInfo(null, 'Londyn, UK')).source).toBe('demo');
  });

  it('dla nieznanego kraju zwraca ogólne wskazówki', async () => {
    const info = await getLocalInfo('JP', 'Tokio, Japonia');
    expect(info.source).toBe('generic');
    expect(info.averageCosts).toEqual([]);
  });

  it('gdy plan podróży wygenerowało AI, pierwszeństwo ma treść od modelu', async () => {
    saveTripAiInfo('trip-ai', { localInfo: AI_INFO });
    const info = await getLocalInfo('IT', 'Rzym, Włochy', 'trip-ai');
    expect(info).toEqual({
      source: 'ai',
      culture: ['Kolację jada się po 21:00.'],
      law: ['Zakaz picia alkoholu na ulicy.'],
      averageCosts: [],
      costsNote: 'Obiad 15–20 EUR, kawa 1,50 EUR.',
    });
  });

  it('brakujące części treści AI uzupełnia danymi demo', async () => {
    saveTripAiInfo('trip-ai', { localInfo: { culture: [], law: ['Wymagany paszport.'], costsNote: '' } });
    const demo = await getLocalInfo('IT', 'Rzym, Włochy');
    const info = await getLocalInfo('IT', 'Rzym, Włochy', 'trip-ai');
    expect(info.source).toBe('ai');
    expect(info.law).toEqual(['Wymagany paszport.']);
    expect(info.culture).toEqual(demo.culture);
    expect(info.averageCosts).toEqual(demo.averageCosts);
    expect(info.costsNote).toBeUndefined();
  });

  it('treść AI jednej podróży nie trafia do innej', async () => {
    saveTripAiInfo('trip-ai', { localInfo: AI_INFO });
    expect((await getLocalInfo('IT', 'Rzym, Włochy', 'inna-podroz')).source).toBe('demo');
    expect((await getLocalInfo('IT', 'Rzym, Włochy')).source).toBe('demo');
  });

  it('podróż z samym opisem od AI (bez informacji lokalnych) zostaje przy danych demo', async () => {
    saveTripAiInfo('trip-ai', { summary: 'Rzym w trzy dni.' });
    expect((await getLocalInfo('IT', 'Rzym, Włochy', 'trip-ai')).source).toBe('demo');
  });
});

describe('suggestPackingItems', () => {
  const base = { destination: 'Tokio, Japonia', countryCode: 'JP', weather: null };
  const texts = async (params: Parameters<typeof suggestPackingItems>[0]) => (await suggestPackingItems(params)).map((s) => s.text);

  it('zawsze proponuje ubrania na liczbę dni i dokument', async () => {
    const list = await texts({ ...base, daysCount: 5 });
    expect(list).toContain('Ubrania na 5 dni');
    expect(list).toContain('Dowód osobisty lub paszport');
    expect(await texts({ ...base, daysCount: 1 })).toContain('Ubrania na 1 dzień');
  });

  it('bez danych o pogodzie proponuje ubrania na warstwy', async () => {
    expect(await texts({ ...base, daysCount: 3 })).toContain('Ubrania na warstwy');
  });

  it('dobiera rzeczy do prognozy: upał i deszcz', async () => {
    const list = await texts({
      ...base,
      daysCount: 2,
      weather: {
        source: 'forecast',
        byDate: {
          '2026-07-01': { date: '2026-07-01', kind: 'clear', label: 'Słonecznie', tempMax: 31, tempMin: 20, precipitationMm: 0 },
          '2026-07-02': { date: '2026-07-02', kind: 'rain', label: 'Deszcz', tempMax: 26, tempMin: 19, precipitationMm: 6 },
        },
      },
    });
    expect(list).toContain('Krem z filtrem SPF 30+');
    expect(list).toContain('Parasol lub kurtka przeciwdeszczowa');
    expect(list).not.toContain('Ciepła kurtka');
    expect(list).not.toContain('Ubrania na warstwy');
  });

  it('dobiera rzeczy do prognozy: mróz i śnieg', async () => {
    const list = await texts({
      ...base,
      daysCount: 1,
      weather: {
        source: 'typical',
        byDate: { '2027-01-10': { date: '2027-01-10', kind: 'snow', label: 'Śnieg', tempMax: 1, tempMin: -6, precipitationMm: 3 } },
      },
    });
    expect(list).toEqual(expect.arrayContaining(['Ciepła kurtka', 'Czapka i rękawiczki', 'Nieprzemakalne buty']));
  });

  it('dodaje rzeczy wynikające z przepisów kraju i nie dubluje paszportu', async () => {
    const list = await texts({ destination: 'Londyn, UK', countryCode: 'GB', daysCount: 3, weather: null });
    expect(list).toContain('Paszport');
    expect(list).toContain('Adapter do gniazdek typu G');
    expect(list).not.toContain('Dowód osobisty lub paszport');
  });

  it('uwzględnia zainteresowania i podróż z dziećmi, bez powtórzeń', async () => {
    const suggestions = await suggestPackingItems({ ...base, daysCount: 3, interests: ['nature', 'museums', 'nightlife'], companion: 'Rodzinnie z dziećmi' });
    const list = suggestions.map((s) => s.text);
    expect(list).toEqual(expect.arrayContaining(['Wygodne buty do chodzenia', 'Butelka na wodę', 'Strój na wieczorne wyjścia', 'Przekąski i zajęcia dla dzieci']));
    expect(new Set(list.map((t) => t.toLowerCase())).size).toBe(list.length);
    expect(suggestions.every((s) => s.reason.length > 0)).toBe(true);
  });
});
