/* What a finger on a row means. Without the page, so that it can be tried without one. */

/** How far a finger goes before it is a swipe, how wide the action is, and from which part of the row on letting go does it. */
export const SWIPE_FROM = 10, ACTION_WIDTH = 88, FAR = .6;
/** `undecided` may still become a scroll, and `none` is one, or anything else that is no swipe: it stays so until the finger is up. */
export type Kind = 'undecided' | 'swipe' | 'none';
/** What a movement is, from where the finger came down. An open row can also be moved back. */
export function kindOf(right: number, down: number, open: boolean): Kind {
  if (Math.max(Math.abs(right), Math.abs(down)) < SWIPE_FROM) return 'undecided';
  return Math.abs(right) > Math.abs(down) && (right < 0 || open) ? 'swipe' : 'none';
}
/** How far the row is to the left, for a finger that went so far to the right. */
export const movedBy = (right: number, open: boolean, width: number): number => Math.max(0, Math.min(width, (open ? ACTION_WIDTH : 0) - right));
export const isFar = (by: number, width: number): boolean => width > 0 && by > width * FAR;
/** What letting go does. */
export const letGo = (by: number, width: number): 'act' | 'open' | 'close' => isFar(by, width) ? 'act' : by >= ACTION_WIDTH / 2 ? 'open' : 'close';
