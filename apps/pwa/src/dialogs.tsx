import {type FormEvent, type ReactNode, type RefObject, useContext, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore} from 'react';
import {flushSync} from 'react-dom';
import {hold} from './holds.ts';
import {Icon} from './Icon.tsx';
import {useLanguage} from './language.tsx';
import {pictureOf} from './leave.ts';
import {OfflineContext} from './offline.tsx';
import {SessionContext} from './session.tsx';
import {useSay} from './wording.ts';

// Safari does not focus a tapped button, so the control that opened a dialog is remembered here, and where and when it was tapped.
let tapped: HTMLElement | null = null, tap = {x: 0, y: 0, at: Number.NEGATIVE_INFINITY};
addEventListener('click', event => {
  tapped = event.target instanceof Element ? event.target.closest<HTMLElement>('button, a') : null;
  // From the keyboard it has no place.
  if (event.detail) tap = {x: event.clientX, y: event.clientY, at: event.timeStamp};
}, true);
/** A second tap this soon after the first, and this close to it, is the same double tap. */
const TWICE_MS = 500, TWICE_PX = 24;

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
    // The second half of a double tap was meant for the button, not for what has just opened over it: it would take the focus
    // away from the first field, or choose something there.
    const opening = tap, again = (event: MouseEvent | TouchEvent) => {
      const place = 'touches' in event ? event.touches[0] : event;
      if (!place || (event.type === 'click' && !event.detail) || event.timeStamp - opening.at > TWICE_MS || Math.hypot(place.clientX - opening.x, place.clientY - opening.y) > TWICE_PX) return;
      event.preventDefault();
      event.stopPropagation();
    };
    for (const type of ['touchstart', 'mousedown', 'click'] as const) node.addEventListener(type, again, {capture: true, passive: false});
    // A file that was not chosen after all says the same, from within.
    const cancel = (event: Event) => {if (event.target !== node) return; event.preventDefault(); latest.current()};
    // Browsers let a second Escape close a dialog whatever the page says. Then it opens again, and the choice is asked for.
    const closed = () => {show(); latest.current()};
    show();
    cover(1);
    const release = hold();
    node.addEventListener('cancel', cancel);
    node.addEventListener('close', closed);
    return () => {
      for (const type of ['touchstart', 'mousedown', 'click'] as const) node.removeEventListener(type, again, {capture: true});
      node.removeEventListener('cancel', cancel);
      node.removeEventListener('close', closed);
      node.close();
      cover(-1);
      release();
      returnFocus(opener);
    };
  }, [first]);
  // While it is still there. Whether it really goes is known once the page has changed, and that is before anything is drawn.
  useLayoutEffect(() => {
    const {current: node} = dialog;
    return () => {if (node) queueMicrotask(pictureOf(node))};
  }, []);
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
      // Where it closes, it goes on from here.
      requestAnimationFrame(() => {node.style.translate = ''});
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

/** The forms that are open, and the windows over them, the one in front last. `stays`: it would lose something, or uncover the form behind it, by going away. */
let fronts: {leave: () => void; stays: boolean}[] = [];
/** From now until it closes this is what Back is about. */
function useFront(leave: () => void, stays: boolean) {
  const own = useRef({leave, stays: false});
  own.current.leave = leave;
  own.current.stays = stays;
  // With the drawing, not after it: a form that is no longer to be seen must not hold up the next step.
  useLayoutEffect(() => {
    const {current} = own;
    fronts.push(current);
    return () => {fronts = fronts.filter(item => item !== current)};
  }, []);
}
/**
 * Back while a form with changes is open: the address goes back to what it was, and the form asks, as Cancel does. A window
 * over a form closes, and the form stays. True when the screen stays. An unchanged form goes with it.
 */
export function staysInForm({oldURL}: HashChangeEvent): boolean {
  const front = fronts.at(-1);
  if (!front?.stays) return false;
  history.pushState(null, '', oldURL);
  front.leave();
  return true;
}
/** Goes somewhere because the app has to, not because the person went Back: a form that is still in front does not hold it up. */
export function mustGo(address: string, {replace = true} = {}) {
  fronts = [];
  if (replace) location.replace(address); else location.hash = address;
}

type SheetProps = {title: string; action: string | null; /** What the saving button is called when that says more than it shows. */ spoken?: string; describedBy?: string; ready: boolean; busy: boolean; changed: boolean; /** It can also save on this device. */ keeps?: boolean; /** What it changes belongs to everybody, not to the person whose app this is. */ shared?: boolean; /** It changes nothing but what is on the screen, so it needs no connection and is about nobody's records. */ local?: boolean; close: () => void; submit: () => void; children: ReactNode};
/**
 * A form over the screen: Cancel on the left, the saving button on the right. `[data-first]` inside gets the focus, or
 * else the title. Without an `action` there is only Cancel. Leaving with changes asks first. While a change is being sent the
 * sheet stays. In the other person's app it says whose records it is about, and when that has ended only Cancel is left.
 */
export function Sheet({title, action, spoken, describedBy, ready: complete, busy, changed: typed, keeps, shared, local, close, submit, children}: SheetProps) {
  const {t} = useLanguage(), say = useSay(), offline = useContext(OfflineContext), other = useContext(SessionContext)?.other, over = other?.over, name = {name: other?.person.displayName ?? ''};
  const theirs = Boolean(other?.control) && !shared && !local, ready = complete && !(theirs && offline && !busy), changed = typed && !over, saves = spoken ?? action ?? '';
  const [asking, setAsking] = useState(false);
  const titleId = useId(), offlineId = useId();
  const leave = () => {if (!busy) {if (changed) setAsking(true); else close()}};
  const dialog = useModal(leave, '[data-first]');
  useSwipeDown(dialog, leave);
  useFront(leave, changed || busy);
  const send = (event: FormEvent) => {event.preventDefault(); if (ready && !busy) submit()};
  return <>
    <dialog className="sheet" ref={dialog} aria-labelledby={titleId}>
      <form noValidate onSubmit={send}>
        <div className="sheet-bar">
          <button className="sheet-cancel" type="button" disabled={busy} onClick={leave}>{t('Cancel', 'ยกเลิก')}</button>
          <h2 id={titleId} tabIndex={-1}>{title}</h2>
          {action && !over && <button className="primary-button" type="submit" disabled={!ready} aria-label={theirs ? say('saveFor', {action: saves, ...name}) : spoken} aria-busy={busy} aria-describedby={[describedBy, offline && (keeps || theirs) && offlineId].filter(Boolean).join(' ') || undefined}>{busy && <span className="spinner" aria-hidden="true"/>}{action}</button>}
        </div>
        {theirs && <p className="for-person"><Icon name="edit"/><span>{say('controlForm', name)}</span></p>}
        <div className="sheet-body">
          {over && <div className="trouble" role="alert"><p>{say(over, name)}</p></div>}
          <div role="status">{offline && !over && !local && <p className="note note-above" id={offlineId}>{theirs ? say('controlOffline', name) : say(keeps ? 'savesHere' : 'formOffline')}</p>}</div>
          <div inert={Boolean(over)}>{children}</div>
        </div>
      </form>
    </dialog>
    {asking && <ActionSheet title={t('Your changes are not saved.', 'การแก้ไขยังไม่ได้บันทึก')} action={t('Discard Changes', 'ละทิ้งการแก้ไข')} cancel={t('Keep Editing', 'แก้ไขต่อ')} close={() => setAsking(false)} choose={close}/>}
  </>;
}

/** Something to choose from over a form, which stays as it is behind it. A tap chooses and closes; every way out closes only this. */
export function ChoiceWindow({title, close, children}: {title: string; close: () => void; children: ReactNode}) {
  const {t} = useLanguage(), titleId = useId(), dialog = useModal(close, '[data-first]');
  useSwipeDown(dialog, close);
  useFront(close, true);
  return <dialog className="sheet" ref={dialog} aria-labelledby={titleId}>
    <div className="sheet-bar"><button className="sheet-cancel" type="button" onClick={close}>{t('Cancel', 'ยกเลิก')}</button><h2 id={titleId} tabIndex={-1}>{title}</h2></div>
    <div className="sheet-body">{children}</div>
  </dialog>;
}

/** Something to read over the screen, with nothing to save. Where the other person's app is only looked at, it can be left from here. */
export function InfoSheet({title, close, children}: {title: string; close: () => void; children: ReactNode}) {
  const say = useSay(), other = useContext(SessionContext)?.other, titleId = useId(), dialog = useModal(close, 'h2');
  useSwipeDown(dialog, close);
  return <dialog className="sheet" ref={dialog} aria-labelledby={titleId}>
    <div className="sheet-bar"><button className="sheet-cancel" type="button" onClick={close}>{say('close')}</button><h2 id={titleId} tabIndex={-1}>{title}</h2>{other && !other.control && <button className="adder view-exit" type="button" aria-label={say('exitView', {name: other.person.displayName})} onClick={other.exit}>{say('exit')}</button>}</div>
    <div className="sheet-body">{children}</div>
  </dialog>;
}

type ActionSheetProps = {title: string; action: string; cancel: string; close: () => void; choose: () => void};
/** Confirms one choice that loses something. */
export const ActionSheet = ({action, choose, ...rest}: ActionSheetProps) => <ChoiceSheet {...rest} choices={[{text: action, loses: true, choose}]}/>;

export type Choice = {text: string; /** What it means, under it. */ note?: string; /** Something is lost by it. */ loses?: boolean; choose: () => void};
/** A few choices about what was tapped. Cancel has the focus, so Return never chooses by accident. */
export function ChoiceSheet({title, choices, cancel, close}: {title: string; choices: readonly Choice[]; cancel: string; close: () => void}) {
  const dialog = useModal(close, '.action-sheet-cancel'), titleId = useId();
  // biome-ignore lint/a11y/useKeyWithClickEvents: a tap outside the buttons cancels; with the keyboard, Escape and Cancel do
  return <dialog className="action-sheet" ref={dialog} aria-labelledby={titleId} onClick={event => {if (event.target === event.currentTarget) close()}}>
    <div className="action-sheet-group">
      <p id={titleId}>{title}</p>
      {choices.map(({text, note, loses, choose}) => <button key={text} className={loses ? 'action-sheet-destructive' : undefined} type="button" onClick={() => {close(); choose()}}>{text}{note && <small>{note}</small>}</button>)}
    </div>
    <div className="action-sheet-group"><button className="action-sheet-cancel" type="button" onClick={close}>{cancel}</button></div>
  </dialog>;
}
