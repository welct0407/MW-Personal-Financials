import {useLayoutEffect} from 'react';

/* What a new version of the app waits for. Whatever would be lost or torn by loading the page again says so here, and
   nothing else decides it. update.ts asks. */

/** `seen`: only while the person is there to miss it, such as a list that is narrowed down. Otherwise it holds behind another app or tab as well. */
type Weight = 'always' | 'seen';
/** `until`: up to then it holds always, whatever its weight. */
const holds = new Map<symbol, {weight: Weight; until: number}>();
/** The person is still busy this long after the last touch, or after something here has ended: what it came to is to be read. */
const BUSY_MS = 5_000;
let fingers = 0, touchedAt = 0, /** Since the app was opened, or come back to. What was left there then is no reason to wait. */ untouched = true;

/** By the clock: an iPhone stops the page behind another app, and its timers with it. */
const firm = () => [...holds.values()].some(({weight, until}) => weight === 'always' || Date.now() < until);

/** Holds from now on until what this returns is called. For the first `firmly` milliseconds it holds always. */
export function hold(weight: Weight = 'always', firmly = 0): () => void {
  const key = Symbol();
  holds.set(key, {weight, until: Date.now() + firmly});
  return () => {if (holds.delete(key)) touchedAt = Date.now()};
}
export async function holdWhile<T>(work: Promise<T>): Promise<T> {
  const release = hold();
  try { return await work; } finally { release(); }
}
export function useHold(on: boolean, weight: Weight = 'always', firmly = 0) {
  useLayoutEffect(() => on ? hold(weight, firmly) : undefined, [on, weight, firmly]);
}
/** `down`: how many fingers are on the screen now, where that has changed. */
export function touched(down = fingers) {
  fingers = down;
  touchedAt = Date.now();
  untouched = false;
}
export function cameBack() {
  fingers = 0;
  // What still holds always was not given up, so it stays until they have left once more.
  untouched = !firm();
}
/** Whether the page can be loaded again now. */
export function isFree(hidden: boolean): boolean {
  if (firm()) return false;
  if (hidden) return true;
  return Date.now() - touchedAt >= BUSY_MS && (untouched || (!holds.size && !fingers));
}
