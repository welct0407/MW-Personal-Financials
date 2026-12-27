import {type FormEvent, type ReactNode, type RefObject, useContext, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore} from 'react';
import {flushSync} from 'react-dom';
import {useLanguage} from './language.tsx';
import {OfflineContext} from './offline.tsx';
import {useSay} from './wording.ts';

// Safari does not focus a tapped button, so the control that opened a dialog is remembered here.
let tapped: HTMLElement | null = null;
addEventListener('click', event => {tapped = event.target instanceof Element ? event.target.closest<HTMLElement>('button, a') : null}, true);

/** Focus goes back to the control that opened a dialog or, when that has gone, to the title of what is now in front. */
export function returnFocus(opener: HTMLElement | null = null) {
  requestAnimationFrame(() => {
    if (document.activeElement && document.activeElement !== document.body) return;
    const target = opener?.isConnected && opener.getClientRects().length ? opener : document.querySelector<HTMLElement>('dialog:modal h2') ?? document.querySelector('h1');
    target?.focus({preventScroll: true});
  });
}

/**
 * For a control that goes away with what it did, such as Undo. The change is drawn at once: drawn after the next frame, the
 * focus would still be on the control then, and go with it.
 */
export function leaveControl(change: () => void) {
  flushSync(change);
  returnFocus();
}

// How many dialogs are open, and who wants to know.
let covers = 0;
const watching = new Set<() => void>();
const cover = (by: 1 | -1) => {covers += by; for (const changed of watching) changed()};
const watchCovers = (changed: () => void) => {watching.add(changed); return () => {watching.delete(changed)}};
/** Whether a dialog is open anywhere. What is said on the page behind it is neither seen nor heard. */
export const useCovered = (): boolean => useSyncExternalStore(watchCovers, () => covers > 0);

/** A native modal dialog: the page behind is inert, and Escape asks to close through `dismiss`, never by itself. */
function useModal(dismiss: () => void, first: string): RefObject<HTMLDialogElement | null> {
  const dialog = useRef<HTMLDialogElement>(null), latest = useRef(dismiss);
  latest.current = dismiss;
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    const active = document.activeElement, opener = active instanceof HTMLElement && active !== document.body ? active : tapped;
    const show = () => {
      node.showModal();
      const target = node.querySelector<HTMLElement>(first) ?? node.querySelector('h2');
      target?.focus({preventScroll: true});
      if (target instanceof HTMLInputElement && target.dataset.first === 'all') target.select();
    };
    const cancel = (event: Event) => {event.preventDefault(); latest.current()};
    // Browsers let a second Escape close a dialog whatever the page says. Then it opens again, and the choice is asked for.
    const closed = () => {show(); latest.current()};
    show();
    cover(1);
    node.addEventListener('cancel', cancel);
    node.addEventListener('close', closed);
    return () => {
      node.removeEventListener('cancel', cancel);
      node.removeEventListener('close', closed);
      node.close();
      cover(-1);
      returnFocus(opener);
    };
  }, [first]);
  return dialog;
}

const DRAG_START = 10;
/** Swiping down asks to close, as Cancel does. If the sheet stays open, it goes back to its place. */
function useSwipeDown(dialog: RefObject<HTMLDialogElement | null>, dismiss: () => void) {
  const latest = useRef(dismiss);
  latest.current = dismiss;
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    let start: {x: number; y: number; at: number} | null = null, moved = 0;
    const begin = ({target, touches: [touch, second], timeStamp}: TouchEvent) => {
      moved = 0;
      start = second || !(target instanceof Element) || target.closest('input, select') || node.scrollTop > 0 ? null : {x: touch.clientX, y: touch.clientY, at: timeStamp};
    };
    const move = (event: TouchEvent) => {
      if (!start) return;
      const [touch, second] = event.touches, down = touch.clientY - start.y;
      if (!moved && (second || Math.abs(touch.clientX - start.x) > Math.abs(down) || down < -DRAG_START)) {start = null; return;}
      if (!moved && down < DRAG_START) return;
      event.preventDefault();
      moved = Math.max(1, down);
      node.style.translate = `0 ${moved}px`;
    };
    const end = (event: TouchEvent) => {
      const far = moved > node.offsetHeight / 3, fast = start !== null && moved > 60 && moved / (event.timeStamp - start.at) > .5;
      if (start && event.type === 'touchend' && (far || fast)) latest.current();
      start = null;
      node.style.translate = '';
    };
    node.addEventListener('touchstart', begin, {passive: true});
    node.addEventListener('touchmove', move, {passive: false});
    node.addEventListener('touchend', end);
    node.addEventListener('touchcancel', end);
    return () => {
      node.removeEventListener('touchstart', begin);
      node.removeEventListener('touchmove', move);
      node.removeEventListener('touchend', end);
      node.removeEventListener('touchcancel', end);
    };
  }, [dialog]);
}

/** The form in front, if there is one, and whether it would lose something by going away. */
let front: {leave: () => void; stays: boolean} | null = null;
/**
 * Back while a form with changes is open: the address goes back to what it was, and the form asks, as Cancel does. True
 * when it stays. An unchanged form goes with its screen.
 */
export function staysInForm({oldURL}: HashChangeEvent): boolean {
  if (!front?.stays) return false;
  history.pushState(null, '', oldURL);
  front.leave();
  return true;
}
/** Goes somewhere because the app has to, not because the person went Back: a form that is still in front does not hold it up. */
export function mustGo(address: string, {replace = true} = {}) {
  front = null;
  if (replace) location.replace(address); else location.hash = address;
}

type SheetProps = {title: string; action: string | null; describedBy?: string; ready: boolean; busy: boolean; changed: boolean; /** It can also save on this device. */ keeps?: boolean; close: () => void; submit: () => void; children: ReactNode};
/**
 * A form over the screen: Cancel on the left, the saving button on the right. `[data-first]` inside gets the focus, or
 * else the title. Without an `action` there is only Cancel. Leaving with changes asks first. While a change is being sent the sheet stays.
 */
export function Sheet({title, action, describedBy, ready, busy, changed, keeps, close, submit, children}: SheetProps) {
  const {t} = useLanguage(), say = useSay(), offline = useContext(OfflineContext);
  const [asking, setAsking] = useState(false);
  const titleId = useId();
  const leave = () => {if (!busy) {if (changed) setAsking(true); else close()}};
  const dialog = useModal(leave, '[data-first]');
  useSwipeDown(dialog, leave);
  const own = useRef({leave, stays: false});
  own.current.leave = leave;
  own.current.stays = changed || busy;
  // With the drawing, not after it: a form that is no longer to be seen must not hold up the next step.
  useLayoutEffect(() => {
    const {current} = own;
    front = current;
    return () => {if (front === current) front = null};
  }, []);
  const send = (event: FormEvent) => {event.preventDefault(); if (ready && !busy) submit()};
  return <>
    <dialog className="sheet" ref={dialog} aria-labelledby={titleId}>
      <form noValidate onSubmit={send}>
        <div className="sheet-bar">
          <button className="sheet-cancel" type="button" disabled={busy} onClick={leave}>{t('Cancel', 'ยกเลิก')}</button>
          <h2 id={titleId} tabIndex={-1}>{title}</h2>
          {action && <button className="primary-button" type="submit" disabled={!ready} aria-busy={busy} aria-describedby={describedBy}>{busy && <span className="spinner" aria-hidden="true"/>}{action}</button>}
        </div>
        <div className="sheet-body"><div role="status">{offline && !keeps && <p className="note note-above">{say('formOffline')}</p>}</div>{children}</div>
      </form>
    </dialog>
    {asking && <ActionSheet title={t('Your changes are not saved.', 'การแก้ไขยังไม่ได้บันทึก')} action={t('Discard Changes', 'ละทิ้งการแก้ไข')} cancel={t('Keep Editing', 'แก้ไขต่อ')} close={() => setAsking(false)} choose={close}/>}
  </>;
}

/** Something to read over the screen, with nothing to save. */
export function InfoSheet({title, closeLabel, close, children}: {title: string; closeLabel: string; close: () => void; children: ReactNode}) {
  const titleId = useId(), dialog = useModal(close, 'h2');
  useSwipeDown(dialog, close);
  return <dialog className="sheet" ref={dialog} aria-labelledby={titleId}>
    <div className="sheet-bar"><button className="sheet-cancel" type="button" onClick={close}>{closeLabel}</button><h2 id={titleId} tabIndex={-1}>{title}</h2></div>
    <div className="sheet-body">{children}</div>
  </dialog>;
}

type ActionSheetProps = {title: string; action: string; cancel: string; close: () => void; choose: () => void};
/** Confirms one choice that loses something. Cancel has the focus, so Return never does harm by accident. */
export function ActionSheet({title, action, cancel, close, choose}: ActionSheetProps) {
  const dialog = useModal(close, '.action-sheet-cancel'), titleId = useId();
  // biome-ignore lint/a11y/useKeyWithClickEvents: a tap outside the buttons cancels; with the keyboard, Escape and Cancel do
  return <dialog className="action-sheet" ref={dialog} aria-labelledby={titleId} onClick={event => {if (event.target === event.currentTarget) close()}}>
    <div className="action-sheet-group">
      <p id={titleId}>{title}</p>
      <button className="action-sheet-destructive" type="button" onClick={() => {close(); choose()}}>{action}</button>
    </div>
    <div className="action-sheet-group"><button className="action-sheet-cancel" type="button" onClick={close}>{cancel}</button></div>
  </dialog>;
}
