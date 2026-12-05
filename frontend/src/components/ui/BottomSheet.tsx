import { cx } from './cx';
import type { SheetHandleProps, SheetSnap } from '../../hooks/useBottomSheet';

interface SheetHandleComponentProps {
  snap: SheetSnap;
  handleProps: SheetHandleProps;
  label: string;
}

/** Uchwyt dolnego arkusza – widoczny tylko na telefonie (przeciągnij lub stuknij). */
export function SheetHandle({ snap, handleProps, label }: SheetHandleComponentProps) {
  return (
    <button
      type="button"
      {...handleProps}
      aria-label={`${label}: ${snap === 'full' ? 'zmniejsz' : 'powiększ'} panel`}
      className={cx(
        'lg:hidden w-full flex justify-center pt-2.5 pb-1.5 shrink-0 cursor-grab active:cursor-grabbing touch-none',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/40 rounded-t-3xl',
      )}
    >
      <span className="w-10 h-1.5 rounded-full bg-stone-300" />
    </button>
  );
}
