import { useEffect } from 'react';
import {
  MapPin, ArrowRight, CalendarDays, Check, Landmark, UtensilsCrossed, Umbrella,
  Navigation, Wallet, Plane, Luggage, Sparkles, CloudSun,
} from 'lucide-react';
import { Button, Input } from '../components/ui';

interface HomeProps {
  onOpenAuth: (mode: 'login' | 'register') => void;
}

const Eyebrow = ({ children }: { children: string }) => (
  <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-700 mb-4">
    <span className="w-6 h-px bg-emerald-600" />
    {children}
  </p>
);

const FeatureList = ({ items }: { items: string[] }) => (
  <ul className="space-y-2.5">
    {items.map((item) => (
      <li key={item} className="flex items-start gap-2.5 text-stone-700 text-sm">
        <span className="w-5 h-5 rounded-full bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
          <Check className="w-3 h-3" />
        </span>
        {item}
      </li>
    ))}
  </ul>
);

const FEATURES = [
  { icon: CalendarDays, title: 'Harmonogram dzień po dniu', desc: 'Oś czasu z godzinami, czasem trwania i kolorami dni. Punkty planu od razu trafiają na mapę.' },
  { icon: Navigation, title: 'Mapa i trasa', desc: 'Wszystkie miejsca na jednej mapie, z trasą łączącą kolejne punkty dnia i długością trasy.' },
  { icon: Sparkles, title: 'Asystent AI', desc: 'Wygeneruje plan na start, podpowie kierunek, ułoży trasę dnia i zaproponuje miejsca w okolicy.' },
  { icon: Plane, title: 'Loty i noclegi', desc: 'Rezerwacje lotów i hoteli w jednym miejscu, z wyszukiwarką lotnisk.' },
  { icon: Wallet, title: 'Budżet', desc: 'Wydatki w kategoriach, koszty atrakcji z planu i pasek wykorzystania budżetu.' },
  { icon: Luggage, title: 'Lista rzeczy i pogoda', desc: 'Prognoza na dni wyjazdu i lista do spakowania dopasowana do pogody i celu.' },
];

/** Dekoracyjna pinezka w kształcie kropli (jak na mapie w aplikacji). */
const Pin = ({ x, y, n, color = '#0e7f81' }: { x: string; y: string; n: number; color?: string }) => (
  <span className="absolute -translate-x-1/2 -translate-y-full" style={{ left: x, top: y }}>
    <svg viewBox="0 0 28 36" width="28" height="36" className="drop-shadow-md">
      <path d="M14 34.5S2 23.2 2 13.8a12 12 0 0 1 24 0C26 23.2 14 34.5 14 34.5z" fill={color} stroke="white" strokeWidth="2.5" />
      <text x="14" y="18" textAnchor="middle" fontSize="11" fontWeight="700" fill="white" fontFamily="inherit">{n}</text>
    </svg>
  </span>
);

/** Podgląd aplikacji w nowym układzie: mapa na całą kartę + pływający panel planu (czysto dekoracyjny). */
function ProductPreview() {
  const items = [
    { icon: Landmark, t: '09:30', n: 'Koloseum', d: '2,5 h' },
    { icon: UtensilsCrossed, t: '12:30', n: 'Lunch na Zatybrzu', d: '1 h' },
    { icon: Umbrella, t: '15:00', n: 'Ogrody Borghese', d: '2 h' },
  ];
  return (
    <div aria-hidden="true" className="relative h-[420px] rounded-3xl overflow-hidden border border-stone-200/80 shadow-float bg-map-water">
      {/* stylizowana mapa w kolorach palety */}
      <svg className="absolute inset-0 w-full h-full" viewBox="0 0 600 420" preserveAspectRatio="xMidYMid slice">
        <path d="M0 0h600v250c-40 10-70 40-120 38s-60-40-110-30-70 60-130 62S90 300 40 320 0 360 0 360z" className="fill-map-land" />
        <path d="M600 330c-50-10-90 20-130 50s-40 40-60 40h190z" className="fill-map-land" />
        <path d="M330 70c40-20 90-10 110 20s0 60-40 64-90-10-100-40 0-34 30-44z" className="fill-map-park" />
        <path d="M150 190c25-12 60-6 70 14s-8 36-34 36-52-14-50-30 4-14 14-20z" className="fill-map-park" />
        <path d="M0 120c120 10 220 30 300 70s180 40 300 20" stroke="white" strokeWidth="7" fill="none" opacity=".9" />
        <path d="M260 0c10 80 30 150 80 210s60 120 40 210" stroke="white" strokeWidth="5" fill="none" opacity=".9" />
        <path d="M300 150 C 360 175, 400 205, 430 240 S 470 300, 500 300" stroke="#0e7f81" strokeWidth="3.5" strokeLinecap="round" strokeDasharray="2 9" fill="none" />
      </svg>
      <Pin x="50%" y="38%" n={1} />
      <Pin x="72%" y="60%" n={2} />
      <Pin x="84%" y="73%" n={3} />

      {/* chip pogody */}
      <div className="absolute top-4 right-4 flex items-center gap-1.5 rounded-full bg-white/95 shadow-float px-3 py-1.5 text-xs font-semibold text-zinc-900">
        <CloudSun className="w-4 h-4 text-amber-500" /> 24° · Rzym
      </div>

      {/* pływający panel planu */}
      <div className="absolute left-4 top-4 bottom-4 w-[250px] rounded-2xl bg-white/95 backdrop-blur shadow-float border border-stone-200/70 p-3 flex flex-col gap-2.5">
        <div className="flex gap-1.5">
          {[{ n: 'Dzień 1', c: '#0e7f81', on: true }, { n: 'Dzień 2', c: '#2563eb', on: false }, { n: 'Dzień 3', c: '#f59e0b', on: false }].map((d) => (
            <span key={d.n} className={`flex items-center gap-1.5 rounded-full border-2 px-2 py-1 text-[10px] font-bold ${d.on ? 'bg-white' : 'bg-stone-100 border-transparent text-stone-500'}`} style={d.on ? { borderColor: d.c } : undefined}>
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: d.c }} />{d.n}
            </span>
          ))}
        </div>
        <div className="px-1">
          <p className="text-sm font-bold text-zinc-900">Starożytny Rzym</p>
          <p className="text-[11px] text-stone-500">Czwartek, 14 maja</p>
        </div>
        <ol className="space-y-2">
          {items.map((s, i) => (
            <li key={s.n} className="flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-emerald-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0">{i + 1}</span>
              <div className="flex-1 flex items-center gap-2 rounded-xl border border-stone-200/80 bg-white p-1.5">
                <span className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0"><s.icon className="w-4 h-4" /></span>
                <span className="min-w-0">
                  <span className="block text-xs font-semibold text-zinc-900 truncate">{s.n}</span>
                  <span className="block text-[10px] text-stone-500">{s.t} · {s.d}</span>
                </span>
              </div>
            </li>
          ))}
        </ol>
        <div className="mt-auto rounded-xl bg-emerald-50 text-emerald-800 text-[11px] font-semibold px-3 py-2 flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5" /> Trasa skrócona o 1,8 km
        </div>
      </div>
    </div>
  );
}

export function Home({ onOpenAuth }: HomeProps) {
  useEffect(() => {
    window.history.scrollRestoration = 'manual';
    window.scrollTo(0, 0);
  }, []);

  return (
    <>
      {/* HERO */}
      <section className="relative pt-28 pb-20 lg:pt-36 lg:pb-28 overflow-hidden">
        <div aria-hidden="true" className="absolute -top-40 -right-40 w-[560px] h-[560px] rounded-full bg-emerald-100/60 blur-3xl" />
        <div className="relative max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 grid lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-5">
            <Eyebrow>Planer podróży</Eyebrow>
            <h1 className="text-4xl sm:text-5xl lg:text-[2.9rem] xl:text-[3.2rem] font-extrabold tracking-tight text-zinc-900 leading-[1.05] mb-5">
              Zaplanuj podróż.<br /><span className="text-emerald-700">Bez dziesięciu zakładek.</span>
            </h1>
            <p className="text-lg text-stone-600 mb-8 max-w-lg leading-relaxed">
              Wszystko w jednym miejscu. Układaj plan dzień po dniu i od razu śledź trasę na mapie.
            </p>

            <div className="flex flex-col sm:flex-row gap-2 max-w-lg p-1.5 bg-white rounded-3xl sm:rounded-full border border-stone-200 shadow-float">
              <div className="flex-1">
                <Input icon={<MapPin />} placeholder="Dokąd jedziesz? np. Rzym, Madera…" aria-label="Cel podróży" className="!border-0 !ring-0 rounded-full" />
              </div>
              <Button size="md" onClick={() => onOpenAuth('register')} className="group sm:px-6">
                Rozpocznij <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
              </Button>
            </div>
            <p className="text-xs text-stone-500 mt-3 pl-4">Darmowe konto. Bez karty kredytowej.</p>
          </div>

          <div className="lg:col-span-7 hidden lg:block">
            <ProductPreview />
          </div>
        </div>
      </section>

      {/* FUNKCJE */}
      <section id="how-it-works" className="py-20 bg-white border-y border-stone-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mb-12">
            <Eyebrow>Funkcje</Eyebrow>
            <h2 className="text-3xl font-extrabold tracking-tight text-zinc-900 mb-3">Wszystko, czego potrzebujesz na wyjazd</h2>
            <p className="text-stone-600">Zamiast arkuszy i przeskakiwania między aplikacjami – jedno miejsce na cały plan.</p>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {FEATURES.map((f) => (
              <div key={f.title} className="rounded-3xl border border-stone-200 bg-stone-50/60 p-6 transition-all hover:bg-white hover:shadow-float hover:border-emerald-200">
                <div className="w-11 h-11 rounded-2xl bg-emerald-600 text-white flex items-center justify-center mb-4 shadow-pin">
                  <f.icon className="w-5 h-5" />
                </div>
                <h3 className="font-bold tracking-tight text-zinc-900 mb-1.5">{f.title}</h3>
                <p className="text-sm text-stone-600 leading-relaxed">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* JAK TO DZIAŁA */}
      <section className="py-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 grid lg:grid-cols-2 gap-12 items-start">
          <div>
            <Eyebrow>Jak to działa</Eyebrow>
            <h2 className="text-3xl font-extrabold tracking-tight text-zinc-900 mb-8">Trzy kroki do gotowego planu</h2>
            <ol className="relative space-y-7 before:absolute before:left-[17px] before:top-9 before:bottom-9 before:border-l-2 before:border-dashed before:border-emerald-200">
              {[
                ['Określ cel', 'Podaj miejsce, daty, środek transportu i to, co lubisz – albo pozwól AI wybrać kierunek.'],
                ['Personalizuj', 'Dopasuj wygenerowany plan: przeciągaj atrakcje między dniami, dodawaj miejsca z mapy.'],
                ['Podróżuj', 'Zabierz gotowy plan w drogę – z pogodą, budżetem i listą rzeczy.'],
              ].map(([t, d], i) => (
                <li key={t} className="relative flex gap-4">
                  <span className="w-9 h-9 shrink-0 rounded-full bg-emerald-600 text-white text-sm font-bold flex items-center justify-center ring-4 ring-stone-50">{i + 1}</span>
                  <div className="pt-1">
                    <h3 className="font-bold tracking-tight text-zinc-900">{t}</h3>
                    <p className="text-sm text-stone-600 mt-0.5">{d}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
          <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-float">
            <Eyebrow>Budżet wyjazdu</Eyebrow>
            <div className="flex items-end justify-between mb-2">
              <span className="text-3xl font-extrabold tabular-nums text-zinc-900">3 180 <span className="text-base font-semibold text-stone-500">/ 4 500 PLN</span></span>
              <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 rounded-full px-2 py-0.5">71%</span>
            </div>
            <div className="h-2.5 rounded-full bg-stone-100 overflow-hidden mb-6">
              <div className="h-full w-[71%] rounded-full bg-emerald-600" />
            </div>
            <FeatureList items={['Wydatki w kategoriach: loty, hotel, atrakcje', 'Koszty atrakcji z planu liczone automatycznie', 'Ceny w walucie kraju, do którego jedziesz']} />
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="pb-24">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="relative overflow-hidden bg-zinc-900 rounded-3xl px-8 py-16 text-center">
            <div aria-hidden="true" className="absolute -bottom-32 left-1/2 -translate-x-1/2 w-[600px] h-[300px] rounded-full bg-emerald-600/40 blur-3xl" />
            <div className="relative">
              <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white mb-3">Gotowy na podróż bez stresu?</h2>
              <p className="text-zinc-300 mb-8 max-w-lg mx-auto">Zacznij planować swój następny wyjazd. Za darmo.</p>
              <Button variant="light" size="lg" onClick={() => onOpenAuth('register')}>
                Załóż darmowe konto <ArrowRight className="w-4 h-4" />
              </Button>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
