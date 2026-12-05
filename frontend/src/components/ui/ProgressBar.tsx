interface ProgressBarProps {
  value: number;
  /**
   * limit    – zużycie limitu (np. budżetu): od 75% bursztynowy, powyżej 90% czerwony,
   * progress – postęp zadania (np. pakowania): zawsze turkusowy, 100% to sukces.
   */
  variant?: 'limit' | 'progress';
}

const fillColor = (value: number, variant: 'limit' | 'progress') => {
  if (variant === 'progress') return 'bg-emerald-600';
  if (value > 90) return 'bg-red-500';
  if (value >= 75) return 'bg-amber-500';
  return 'bg-emerald-600';
};

/** Pasek postępu 0–100. */
export function ProgressBar({ value, variant = 'limit' }: ProgressBarProps) {
  return (
    <div
      className="w-full h-2.5 bg-stone-100 rounded-full overflow-hidden"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
    >
      <div
        className={`h-full rounded-full transition-all duration-500 ${fillColor(value, variant)}`}
        style={{ width: `${Math.min(100, Math.max(0, value))}%` }}
      ></div>
    </div>
  );
}
