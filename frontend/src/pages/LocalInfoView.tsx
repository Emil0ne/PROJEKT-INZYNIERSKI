import { useEffect, useState } from 'react';
import { Banknote, Car, Clock, Coins, ExternalLink, Landmark, Languages, Loader2, MapPin, Scale } from 'lucide-react';
import { cx } from '../components/ui';
import { fetchPlnRate, formatTimeDifference, hoursAheadOfPoland, type PlnRate } from '../lib/countries';
import { getCountryFacts, type CountryFactsResult } from '../services/countryApi';
import { getLocalInfo } from '../services/tripInfoApi';
import type { AverageCost, LocalInfo, LocalInfoSource } from '../types/localInfo';

interface LocalInfoViewProps {
  destination: string;
  /** Id podróży – gdy jej plan wygenerowało AI, panel pokazuje informacje od modelu. */
  tripId?: string;
  /** Kod kraju celu: string – znany, null – nie udało się ustalić, undefined – jeszcze ustalamy. */
  countryCode: string | null | undefined;
  /** Strefa czasowa celu (IANA) – do różnicy czasu względem Polski. */
  timeZone?: string;
  /** Pierwszy dzień wyjazdu 'YYYY-MM-DD' – różnica czasu liczona na ten dzień (czas letni/zimowy). */
  travelDate?: string | null;
}

const SOURCE_BADGES: Record<LocalInfoSource, { label: string; title: string; className: string }> = {
  ai: { label: 'Wygenerowane przez AI', title: 'Treść wygenerował asystent AI – sprawdź ją przed wyjazdem.', className: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
  demo: { label: 'Dane demo', title: 'Przykładowe dane – dla planów wygenerowanych przez AI pokazujemy treść od asystenta.', className: 'text-amber-700 bg-amber-50 border-amber-200' },
  generic: { label: 'Ogólne wskazówki', title: 'Brak szczegółowych danych dla tego kraju – pojawią się, gdy plan wygeneruje asystent AI.', className: 'text-stone-600 bg-stone-100 border-stone-200' },
};

const formatMoneyRange = (min: number, max: number, currency: string): string => {
  const fractions = Number.isInteger(min) && Number.isInteger(max) ? 0 : 2;
  const fmt = new Intl.NumberFormat('pl-PL', { style: 'currency', currency, minimumFractionDigits: fractions, maximumFractionDigits: fractions });
  return min === max ? fmt.format(min) : fmt.formatRange(min, max);
};

/** Zaokrąglenie przeliczonych cen: drobne kwoty do 0,50 zł, pozostałe do pełnych złotych (oba końce tak samo). */
const roundPlnRange = (min: number, max: number): [number, number] =>
  max < 10 ? [Math.round(min * 2) / 2, Math.round(max * 2) / 2] : [Math.round(min), Math.round(max)];

/** Kurs w czytelnej formie: „1 EUR = 4,45 zł”, a dla „tanich” walut np. „100 JPY = 2,55 zł”. */
const formatRate = (code: string, rate: number): string => {
  let units = 1;
  while (rate * units < 1 && units < 1_000_000) units *= 10;
  const pln = (rate * units).toLocaleString('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${units.toLocaleString('pl-PL')} ${code} = ${pln} zł (NBP)`;
};

const Fact = ({ icon, label, children, hint }: { icon: React.ReactNode; label: string; children: React.ReactNode; hint?: React.ReactNode }) => (
  <div className="px-4 py-3 min-w-0">
    <div className="flex items-center gap-1.5 text-xs font-medium text-stone-500 [&>svg]:w-3.5 [&>svg]:h-3.5">{icon} {label}</div>
    <div className="mt-1 text-sm font-semibold text-zinc-900 first-letter:uppercase truncate">{children}</div>
    {hint && <div className="text-xs text-stone-500 mt-0.5 tabular-nums">{hint}</div>}
  </div>
);

const InfoCard = ({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) => (
  <section className="bg-white border border-stone-200 rounded-xl p-4">
    <h3 className="flex items-center gap-2 text-sm font-semibold text-zinc-900 mb-3">
      <span className="w-7 h-7 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center [&>svg]:w-4 [&>svg]:h-4">{icon}</span>
      {title}
    </h3>
    {children}
  </section>
);

const Bullets = ({ items }: { items: string[] }) => (
  <ul className="space-y-2">
    {items.map((text) => (
      <li key={text} className="flex gap-2 text-sm text-stone-700 leading-relaxed">
        <span className="mt-2 w-1.5 h-1.5 rounded-full bg-stone-300 shrink-0" />
        <span>{text}</span>
      </li>
    ))}
  </ul>
);

/** Panel informacji lokalnych: karta kraju (waluta, język, ruch, czas) + kultura, przepisy i orientacyjne ceny. */
export function LocalInfoView({ destination, tripId, countryCode, timeZone, travelDate }: LocalInfoViewProps) {
  const key = `${tripId ?? ''}|${countryCode ?? ''}|${destination}`;
  const [loaded, setLoaded] = useState<{ key: string; info: LocalInfo; country: CountryFactsResult | null } | null>(null);
  const [rates, setRates] = useState<Record<string, PlnRate | null>>({});

  useEffect(() => {
    if (countryCode === undefined) return;
    let cancelled = false;
    Promise.all([getLocalInfo(countryCode, destination, tripId), countryCode ? getCountryFacts(countryCode) : Promise.resolve(null)])
      .then(([info, country]) => {
        if (!cancelled) setLoaded({ key, info, country });
      });
    return () => {
      cancelled = true;
    };
  }, [key, countryCode, destination, tripId]);

  const data = loaded?.key === key ? loaded : null;
  const facts = data?.country?.facts ?? null;

  // Kursy NBP dla waluty kraju i walut z cennika (przeliczenie na złotówki).
  const currencies = [...new Set([...(facts?.currencies.map((c) => c.code) ?? []), ...(data?.info.averageCosts.map((c) => c.currency) ?? [])])]
    .filter((c) => c !== 'PLN');
  const missingRates = currencies.filter((c) => !(c in rates)).join(',');

  useEffect(() => {
    if (!missingRates) return;
    let cancelled = false;
    Promise.all(missingRates.split(',').map((c) => fetchPlnRate(c).then((r) => [c, r] as const).catch(() => [c, null] as const)))
      .then((entries) => {
        if (!cancelled) setRates((prev) => ({ ...prev, ...Object.fromEntries(entries) }));
      });
    return () => {
      cancelled = true;
    };
  }, [missingRates]);

  const timeDiff = timeZone ? hoursAheadOfPoland(timeZone, travelDate ? new Date(`${travelDate}T12:00:00Z`) : new Date()) : null;
  const mainCurrency = facts?.currencies[0];
  const mainRate = mainCurrency ? rates[mainCurrency.code] : null;

  const toPln = (cost: AverageCost): string | null => {
    const rate = rates[cost.currency];
    if (cost.currency === 'PLN' || !rate) return null;
    const [min, max] = roundPlnRange(cost.min * rate.rate, cost.max * rate.rate);
    return `≈ ${formatMoneyRange(min, max, 'PLN')}`;
  };

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-zinc-900">Informacje lokalne</h2>
          <p className="text-sm text-stone-500 flex items-center gap-1.5 mt-0.5"><MapPin className="w-3.5 h-3.5" /> {destination}</p>
        </div>
        {data && (
          <span title={SOURCE_BADGES[data.info.source].title} className={cx('text-xs font-medium border rounded-full px-2 py-0.5 shrink-0', SOURCE_BADGES[data.info.source].className)}>
            {SOURCE_BADGES[data.info.source].label}
          </span>
        )}
      </div>

      {!data ? (
        <div className="flex items-center gap-2 text-sm text-stone-500"><Loader2 className="w-4 h-4 animate-spin" /> Rozpoznaję kraj i wczytuję informacje…</div>
      ) : (
        <>
          {facts && (
            <section className="bg-white border border-stone-200 rounded-xl overflow-hidden">
              <div className="flex items-center gap-3 px-4 py-3 border-b border-stone-200">
                <img src={facts.flagUrl} alt={`Flaga: ${facts.name}`} className="h-8 w-auto rounded-sm ring-1 ring-black/10" loading="lazy" />
                <div className="min-w-0">
                  <div className="text-lg font-semibold tracking-tight text-zinc-900 truncate">{facts.name}</div>
                  {facts.capital && <div className="text-xs text-stone-500">Stolica: {facts.capital}</div>}
                </div>
              </div>
              <div className="grid grid-cols-2 lg:grid-cols-4 divide-x divide-stone-200 [&>*:nth-child(n+3)]:max-lg:border-t [&>*:nth-child(n+3)]:max-lg:border-stone-200">
                <Fact
                  icon={<Coins />}
                  label="Waluta"
                  hint={mainCurrency && mainCurrency.code !== 'PLN' ? (mainRate ? formatRate(mainCurrency.code, mainRate.rate) : 'kurs NBP niedostępny') : undefined}
                >
                  {mainCurrency ? `${mainCurrency.name} (${mainCurrency.code})` : 'brak danych'}
                </Fact>
                <Fact icon={<Languages />} label="Język">{facts.languages.length > 0 ? facts.languages.join(', ') : 'brak danych'}</Fact>
                <Fact icon={<Car />} label="Ruch drogowy">{facts.drivingSide === 'left' ? 'lewostronny' : facts.drivingSide === 'right' ? 'prawostronny' : 'brak danych'}</Fact>
                <Fact icon={<Clock />} label="Czas">{timeDiff != null ? formatTimeDifference(timeDiff) : 'brak danych'}</Fact>
              </div>
            </section>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <InfoCard icon={<Landmark />} title="Kultura i zwyczaje"><Bullets items={data.info.culture} /></InfoCard>
            <InfoCard icon={<Scale />} title="Przepisy"><Bullets items={data.info.law} /></InfoCard>
            <InfoCard icon={<Banknote />} title="Orientacyjne ceny">
              {data.info.costsNote && (
                <p className={cx('text-sm text-stone-700 leading-relaxed', data.info.averageCosts.length > 0 && 'mb-3')}>{data.info.costsNote}</p>
              )}
              {data.info.averageCosts.length > 0 ? (
                <dl className="space-y-2.5">
                  {data.info.averageCosts.map((cost) => (
                    <div key={cost.label} className="text-sm">
                      <dt className="text-stone-600">{cost.label}</dt>
                      <dd className="flex items-baseline justify-between gap-2 tabular-nums">
                        <span className="font-semibold text-zinc-900">{formatMoneyRange(cost.min, cost.max, cost.currency)}</span>
                        {toPln(cost) && <span className="text-xs text-stone-500">{toPln(cost)}</span>}
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : !data.info.costsNote ? (
                <p className="text-sm text-stone-500">Ceny pojawią się po wygenerowaniu planu przez asystenta AI.</p>
              ) : null}
            </InfoCard>
          </div>

          <p className="text-xs text-stone-500 flex flex-wrap items-center gap-1">
            Informacje są orientacyjne. Przed wyjazdem sprawdź aktualne komunikaty i wymagania wjazdowe:
            <a href="https://www.gov.pl/web/dyplomacja" target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 underline hover:text-stone-700">
              gov.pl/web/dyplomacja <ExternalLink className="w-3 h-3" />
            </a>
          </p>
        </>
      )}
    </div>
  );
}
