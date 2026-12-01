interface ProgressBarProps {
  value: number;
  /**
   * limit    – zużycie limitu (np. budżetu): powyżej 90% pasek robi się czerwony,
   * progress – postęp zadania (np. pakowania): zawsze zielony, 100% to sukces.
   */
  variant?: 'limit' | 'progress';
}

/** Pasek postępu 0–100. */
export function ProgressBar({ value, variant = 'limit' }: ProgressBarProps) {
  const isAlert = variant === 'limit' && value > 90;
  return (
    <div
      className="w-full h-2 bg-stone-100 rounded-full overflow-hidden"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
    >
      <div
        className={`h-full transition-all duration-500 ${isAlert ? 'bg-red-500' : 'bg-emerald-600'}`}
        style={{ width: `${Math.min(100, Math.max(0, value))}%` }}
      ></div>
    </div>
  );
}
