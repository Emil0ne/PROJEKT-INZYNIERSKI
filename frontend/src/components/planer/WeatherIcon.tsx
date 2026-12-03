import { useId } from 'react';
import type { WeatherKind } from '../../lib/weather';

/** Kształt chmury w układzie 64×64 (bazowa pozycja, przesuwana transformacjami). */
const CLOUD_PATH = 'M18 50h28a11 11 0 0 0 1.6-21.9A14 14 0 0 0 21.3 31.6 9.5 9.5 0 0 0 18 50z';
const RAY_ANGLES = [0, 45, 90, 135, 180, 225, 270, 315];

interface WeatherIconProps {
  kind: WeatherKind;
  /** Rozmiar w px (szerokość = wysokość). */
  size?: number;
  className?: string;
  title?: string;
}

/** Kolorowa, wypełniona ikona pogody (własne SVG, bez zewnętrznych zasobów). */
export function WeatherIcon({ kind, size = 40, className, title }: WeatherIconProps) {
  // Unikalne id gradientów dla każdej instancji (useId zawiera znaki niedozwolone w url(#…)).
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const sunId = `sun${uid}`;
  const cloudId = `cloud${uid}`;
  const darkId = `dark${uid}`;

  const sun = (transform?: string) => (
    <g transform={transform}>
      {RAY_ANGLES.map((a) => (
        <line key={a} x1="32" y1="13" x2="32" y2="8" stroke="#F59E0B" strokeWidth="3.5" strokeLinecap="round" transform={`rotate(${a} 32 32)`} />
      ))}
      <circle cx="32" cy="32" r="13" fill={`url(#${sunId})`} />
    </g>
  );

  const cloud = (transform?: string, fill = `url(#${cloudId})`) => (
    <path d={CLOUD_PATH} transform={transform} fill={fill} stroke="#64748b" strokeOpacity="0.25" strokeWidth="1" />
  );

  const raised = 'translate(2 -5) scale(0.95)';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className={className}
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      <defs>
        <radialGradient id={sunId} cx="40%" cy="35%" r="70%">
          <stop offset="0%" stopColor="#FDE68A" />
          <stop offset="55%" stopColor="#FBBF24" />
          <stop offset="100%" stopColor="#F59E0B" />
        </radialGradient>
        <linearGradient id={cloudId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#F8FAFC" />
          <stop offset="100%" stopColor="#CBD5E1" />
        </linearGradient>
        <linearGradient id={darkId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#CBD5E1" />
          <stop offset="100%" stopColor="#64748B" />
        </linearGradient>
      </defs>

      {kind === 'clear' && sun()}

      {kind === 'partly' && (
        <>
          {sun('translate(-1.6 -3.6) scale(0.8)')}
          {cloud('translate(6 8) scale(0.9)')}
        </>
      )}

      {kind === 'cloudy' && (
        <>
          {cloud('translate(-2 -6) scale(0.8)', `url(#${darkId})`)}
          {cloud('translate(6 7) scale(0.9)')}
        </>
      )}

      {kind === 'fog' && (
        <>
          {cloud('translate(2 -8) scale(0.95)')}
          <g stroke="#94A3B8" strokeWidth="3.5" strokeLinecap="round">
            <line x1="14" y1="49" x2="46" y2="49" />
            <line x1="20" y1="56" x2="52" y2="56" />
          </g>
        </>
      )}

      {kind === 'drizzle' && (
        <>
          {cloud(raised)}
          <g stroke="#38BDF8" strokeWidth="3.5" strokeLinecap="round">
            <line x1="24" y1="49" x2="23" y2="52" />
            <line x1="33" y1="53" x2="32" y2="56" />
            <line x1="42" y1="49" x2="41" y2="52" />
          </g>
        </>
      )}

      {kind === 'rain' && (
        <>
          {cloud(raised)}
          <g stroke="#3B82F6" strokeWidth="3.5" strokeLinecap="round">
            <line x1="24" y1="48" x2="20" y2="58" />
            <line x1="34" y1="48" x2="30" y2="58" />
            <line x1="44" y1="48" x2="40" y2="58" />
          </g>
        </>
      )}

      {kind === 'snow' && (
        <>
          {cloud(raised)}
          <g fill="#93C5FD">
            <circle cx="23" cy="51" r="3" />
            <circle cx="33" cy="57" r="3" />
            <circle cx="43" cy="51" r="3" />
          </g>
        </>
      )}

      {kind === 'storm' && (
        <>
          {cloud(raised, `url(#${darkId})`)}
          <path d="M35 40 27 53h6l-4 10 12-15h-6l4-8z" fill="#FACC15" stroke="#CA8A04" strokeWidth="1" strokeLinejoin="round" />
        </>
      )}
    </svg>
  );
}
