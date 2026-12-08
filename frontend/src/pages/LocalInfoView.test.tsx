import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { saveTripAiInfo } from '../services/tripAiInfo';
import { LocalInfoView } from './LocalInfoView';

/**
 * Kod kraju `null` = nie udało się go ustalić: widok nie pobiera wtedy karty kraju ani kursów walut,
 * więc test nie potrzebuje sieci. Kraj rozpoznawany jest po nazwie celu.
 */
describe('LocalInfoView', () => {
  it('do czasu ustalenia kraju pokazuje wczytywanie', () => {
    render(<LocalInfoView destination="Rzym, Włochy" countryCode={undefined} />);
    expect(screen.getByText('Rozpoznaję kraj i wczytuję informacje…')).toBeInTheDocument();
  });

  it('dla podróży z planem od AI pokazuje treść od modelu i oznaczenie źródła', async () => {
    saveTripAiInfo('trip-ai', {
      localInfo: {
        culture: ['Kolację jada się po 21:00.', 'Sjesta trwa od 14:00 do 17:00.'],
        law: ['Zakaz picia alkoholu na ulicy.'],
        costsNote: 'Obiad 15–20 EUR, kawa 1,50 EUR.',
      },
    });
    render(<LocalInfoView destination="Barcelona, Hiszpania" tripId="trip-ai" countryCode={null} />);

    expect(await screen.findByText('Wygenerowane przez AI')).toBeInTheDocument();
    expect(screen.getByText('Kolację jada się po 21:00.')).toBeInTheDocument();
    expect(screen.getByText('Sjesta trwa od 14:00 do 17:00.')).toBeInTheDocument();
    expect(screen.getByText('Zakaz picia alkoholu na ulicy.')).toBeInTheDocument();
    expect(screen.getByText('Obiad 15–20 EUR, kawa 1,50 EUR.')).toBeInTheDocument();
    expect(screen.queryByText('Ceny pojawią się po wygenerowaniu planu przez asystenta AI.')).not.toBeInTheDocument();
  });

  it('bez treści AI pokazuje dane demo kraju rozpoznanego po nazwie celu', async () => {
    render(<LocalInfoView destination="Rzym, Włochy" tripId="bez-ai" countryCode={null} />);

    expect(await screen.findByText('Dane demo')).toBeInTheDocument();
    expect(screen.getByText('Espresso przy barze')).toBeInTheDocument();
    expect(screen.queryByText('Wygenerowane przez AI')).not.toBeInTheDocument();
  });

  it('dla nieznanego kraju pokazuje ogólne wskazówki i informację o braku cen', async () => {
    render(<LocalInfoView destination="Tokio, Japonia" countryCode={null} />);

    expect(await screen.findByText('Ogólne wskazówki')).toBeInTheDocument();
    expect(screen.getByText('Ceny pojawią się po wygenerowaniu planu przez asystenta AI.')).toBeInTheDocument();
  });

  it('zawsze odsyła do oficjalnych komunikatów MSZ', async () => {
    render(<LocalInfoView destination="Tokio, Japonia" countryCode={null} />);
    expect(await screen.findByRole('link', { name: /gov\.pl\/web\/dyplomacja/ })).toHaveAttribute('href', 'https://www.gov.pl/web/dyplomacja');
  });
});
