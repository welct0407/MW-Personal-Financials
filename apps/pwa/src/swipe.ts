import {type PointerEvent, useEffect, useRef, useState} from 'react';
import {ACTION_WIDTH, isFar, type Kind, kindOf, letGo, movedBy} from './swipe-rules.ts';

/* A row that is moved to the left with a finger. A little shows what can be done with it, and far does it. */

type Finger = {id: number; x: number; y: number; width: number; scrolled: string; open: boolean; kind: Kind; by: number};
/** Where the page and everything around the row are scrolled to. */
const scrollOf = (row: Element | null): string => {
  const places = [scrollY];
  for (let node = row; node; node = node.parentElement) places.push(node.scrollTop);
  return places.join(' ');
};
/** `act` is only called when the finger went far, was let go there, and nothing was scrolled meanwhile. With a mouse there is no swipe. */
export function useSwipe({open, setOpen, act}: {open: boolean; setOpen: (open: boolean) => void; /** Null while nothing can be done. */ act: (() => void) | null}) {
  const finger = useRef<Finger | null>(null), swiped = useRef(false), [by, setBy] = useState<number | null>(null), width = finger.current?.width ?? 0;
  const drop = () => {finger.current = null; setBy(null)};
  // What was begun ends when it can no longer be done.
  const can = act !== null, dropped = useRef(drop);
  dropped.current = drop;
  useEffect(() => {if (!can) dropped.current()}, [can]);
  return {
    /** How far the row is to the left. */
    by: by ?? (open ? ACTION_WIDTH : 0), moving: by !== null, far: by !== null && isFar(by, width),
    /** The click that ends a swipe is no tap. */
    wasSwipe: () => {const was = swiped.current; swiped.current = false; return was},
    handlers: {
      onPointerDown: ({pointerId, pointerType, isPrimary, clientX, clientY, currentTarget}: PointerEvent<HTMLElement>) => {
        swiped.current = false;
        // A second finger is no swipe. A first one is new, whatever became of the last one.
        drop();
        if (!isPrimary) return;
        if (pointerType !== 'mouse' && act) finger.current = {id: pointerId, x: clientX, y: clientY, width: currentTarget.offsetWidth, scrolled: scrollOf(currentTarget), open, kind: 'undecided', by: 0};
      },
      onPointerMove: ({pointerId, clientX, clientY, currentTarget}: PointerEvent<HTMLElement>) => {
        const now = finger.current;
        if (!now || now.id !== pointerId || now.kind === 'none') return;
        const right = clientX - now.x;
        if (now.kind === 'undecided') {
          now.kind = scrollOf(currentTarget) === now.scrolled ? kindOf(right, clientY - now.y, now.open) : 'none';
          if (now.kind !== 'swipe') return;
          swiped.current = true;
          try { currentTarget.setPointerCapture(pointerId); } catch {/* The finger is already up. */}
        }
        now.by = movedBy(right, now.open, now.width);
        setBy(now.by);
      },
      onPointerUp: ({pointerId, currentTarget}: PointerEvent<HTMLElement>) => {
        const now = finger.current;
        if (!now || now.id !== pointerId) return;
        const still = scrollOf(currentTarget) === now.scrolled;
        drop();
        if (now.kind !== 'swipe') return;
        const end = letGo(now.by, now.width);
        setOpen(still && end === 'open');
        if (still && end === 'act') act?.();
      },
      // The browser took the finger for a scroll.
      onPointerCancel: ({pointerId}: PointerEvent<HTMLElement>) => {if (finger.current?.id === pointerId) {drop(); setOpen(false)}},
    },
  };
}
