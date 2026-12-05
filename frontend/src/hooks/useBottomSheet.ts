import { useRef, useState, type PointerEvent } from 'react';

/**
 * Dolny „arkusz” na telefonie (jak w Google Maps): pływający panel przy dolnej krawędzi
 * z trzema wysokościami. Na desktopie (lg) klasy wysokości są wyłączone – panel układa się jak dotąd.
 */
export type SheetSnap = 'peek' | 'half' | 'full';

const ORDER: SheetSnap[] = ['peek', 'half', 'full'];

/** Wysokości arkusza na telefonie; `lg:h-auto` oddaje sterowanie układowi desktopowemu. */
export const SHEET_HEIGHT: Record<SheetSnap, string> = {
  peek: 'h-[150px] lg:h-auto',
  half: 'h-[55%] lg:h-auto',
  full: 'h-[calc(100%-0.75rem)] lg:h-auto',
};

/** Stan arkusza + obsługa uchwytu: przeciągnięcie w górę/dół zmienia wysokość, stuknięcie przełącza. */
export function useBottomSheet(initial: SheetSnap = 'half') {
  const [snap, setSnap] = useState<SheetSnap>(initial);
  const startY = useRef<number | null>(null);

  const step = (dir: 1 | -1) =>
    setSnap((s) => ORDER[Math.min(ORDER.length - 1, Math.max(0, ORDER.indexOf(s) + dir))]);

  const handleProps = {
    onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
      startY.current = e.clientY;
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerUp: (e: PointerEvent<HTMLButtonElement>) => {
      if (startY.current === null) return;
      const dy = e.clientY - startY.current;
      startY.current = null;
      if (dy < -30) step(1);
      else if (dy > 30) step(-1);
      else setSnap((s) => (s === 'peek' ? 'half' : s === 'half' ? 'full' : 'half'));
    },
    onPointerCancel: () => { startY.current = null; },
  };

  return { snap, setSnap, handleProps };
}

export type SheetHandleProps = ReturnType<typeof useBottomSheet>['handleProps'];
