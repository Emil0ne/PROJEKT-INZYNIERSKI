import { describe, expect, it } from 'vitest';
import { getTripAiInfo, parseAiLocalInfo, removeTripAiInfo, saveTripAiInfo, toBullets } from './tripAiInfo';

describe('toBullets', () => {
  it('dzieli tekst na zdania', () => {
    expect(toBullets('Napiwki nie są obowiązkowe. Kolację jada się późno, po 21:00! Sklepy mają sjestę.')).toEqual([
      'Napiwki nie są obowiązkowe.',
      'Kolację jada się późno, po 21:00!',
      'Sklepy mają sjestę.',
    ]);
  });

  it('dzieli po liniach i usuwa znaczniki list', () => {
    expect(toBullets('- Pierwszy punkt\n• Drugi punkt\n3. Trzeci punkt\n\n* Czwarty')).toEqual([
      'Pierwszy punkt',
      'Drugi punkt',
      'Trzeci punkt',
      'Czwarty',
    ]);
  });

  it('nie dzieli na skrótach i liczbach w środku zdania', () => {
    expect(toBullets('Kawa kosztuje ok. 1,50 EUR przy barze.')).toEqual(['Kawa kosztuje ok. 1,50 EUR przy barze.']);
  });

  it('dzieli zdania zaczynające się od polskiej litery', () => {
    expect(toBullets('Jest ciepło. Świątynie wymagają zakrytych ramion.')).toEqual(['Jest ciepło.', 'Świątynie wymagają zakrytych ramion.']);
  });

  it('dla pustego tekstu i wartości nietekstowych zwraca pustą listę', () => {
    expect(toBullets('')).toEqual([]);
    expect(toBullets('   \n  ')).toEqual([]);
    expect(toBullets(undefined)).toEqual([]);
    expect(toBullets(['a', 'b'])).toEqual([]);
  });
});

describe('parseAiLocalInfo', () => {
  it('mapuje trzy pola tekstowe z odpowiedzi backendu', () => {
    const info = parseAiLocalInfo({
      culture: 'Napiwki 5–10%. Kolacja po 21:00.',
      law: 'Zakaz picia alkoholu na ulicy.',
      averageCosts: ' Obiad 15–20 EUR, kawa 1,50 EUR. ',
    });
    expect(info).toEqual({
      culture: ['Napiwki 5–10%.', 'Kolacja po 21:00.'],
      law: ['Zakaz picia alkoholu na ulicy.'],
      costsNote: 'Obiad 15–20 EUR, kawa 1,50 EUR.',
    });
  });

  it('przyjmuje odpowiedź z częścią pól', () => {
    expect(parseAiLocalInfo({ law: 'Wymagany paszport.' })).toEqual({ culture: [], law: ['Wymagany paszport.'], costsNote: '' });
  });

  it('zwraca null dla pustych pól (domyślny LocalInfoDto) i błędnego typu', () => {
    expect(parseAiLocalInfo({ culture: '', law: '', averageCosts: '' })).toBeNull();
    expect(parseAiLocalInfo(null)).toBeNull();
    expect(parseAiLocalInfo('tekst')).toBeNull();
    expect(parseAiLocalInfo({ culture: 12, law: null })).toBeNull();
  });
});

describe('zapis treści AI po id podróży', () => {
  const info = { summary: 'Barcelona – miasto Gaudíego.', estimatedCost: 2800, localInfo: { culture: ['A'], law: ['B'], costsNote: 'C' } };

  it('zapisuje i odczytuje dane dla podróży', () => {
    saveTripAiInfo('trip-1', info);
    expect(getTripAiInfo('trip-1')).toEqual(info);
  });

  it('trzyma dane kilku podróży niezależnie', () => {
    saveTripAiInfo('trip-1', info);
    saveTripAiInfo('trip-2', { summary: 'Rzym' });
    expect(getTripAiInfo('trip-1')?.summary).toBe('Barcelona – miasto Gaudíego.');
    expect(getTripAiInfo('trip-2')).toEqual({ summary: 'Rzym' });
  });

  it('dla nieznanej podróży zwraca null', () => {
    expect(getTripAiInfo('brak')).toBeNull();
  });

  it('nie zapisuje pustych danych', () => {
    saveTripAiInfo('trip-1', {});
    saveTripAiInfo('trip-2', { summary: '' });
    expect(localStorage.getItem('ta.tripAiInfo.v1')).toBeNull();
  });

  it('zapisuje koszt równy 0', () => {
    saveTripAiInfo('trip-1', { estimatedCost: 0 });
    expect(getTripAiInfo('trip-1')).toEqual({ estimatedCost: 0 });
  });

  it('usuwa dane wybranej podróży i zostawia pozostałe', () => {
    saveTripAiInfo('trip-1', info);
    saveTripAiInfo('trip-2', { summary: 'Rzym' });
    removeTripAiInfo('trip-1');
    removeTripAiInfo('brak');
    expect(getTripAiInfo('trip-1')).toBeNull();
    expect(getTripAiInfo('trip-2')).toEqual({ summary: 'Rzym' });
  });

  it('uszkodzone dane w localStorage traktuje jak brak danych', () => {
    localStorage.setItem('ta.tripAiInfo.v1', '{nie-json');
    expect(getTripAiInfo('trip-1')).toBeNull();
    localStorage.setItem('ta.tripAiInfo.v1', '[1,2]');
    expect(getTripAiInfo('trip-1')).toBeNull();
    saveTripAiInfo('trip-1', { summary: 'Nowe' });
    expect(getTripAiInfo('trip-1')).toEqual({ summary: 'Nowe' });
  });
});
