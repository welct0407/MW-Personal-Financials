import {type CSSProperties, Fragment, type KeyboardEvent, type PointerEvent, type ReactNode, useEffect, useLayoutEffect, useRef, useState} from 'react';
import {CHIPS, splits} from './choices.ts';
import {ChoiceSheet} from './dialogs.tsx';
import {Icon} from './Icon.tsx';
import {moved, placeAt, type Rows, scrolledTo, shifts} from './sorting.ts';
import {useSay} from './wording.ts';

/** From here on a finger on the handle drags; before that it is a tap. */
const DRAG_AFTER = 4, NEAR_EDGE = 56;
type Drag = {id: string; rows: Rows; /** How far the row is from where it stood. */ by: number; to: number};
type Held = {id: string; rows: Rows; pointer: number; start: number; y: number; scroller: Element; scrolled: number; frame: number; /** Where the list went by itself, and when. */ going: {at: number; place: number} | null; dragging: boolean};

/** What scrolls: the screen beside a sidebar, else the page. And what of it can be seen, between the bars. */
function pageOf(list: Element) {
  const main = list.closest('main'), beside = main && getComputedStyle(main).overflowY === 'auto', bars = [...document.querySelectorAll('.adders, nav')].map(bar => bar.getBoundingClientRect().top);
  return {scroller: beside ? main : document.documentElement, top: document.querySelector('.topbar')?.getBoundingClientRect().bottom ?? 0, bottom: beside ? innerHeight : Math.min(innerHeight, ...bars)};
}
type Item = {id: string; name: string; content: ReactNode};
/**
 * A list to be sorted: by dragging a row at its handle, with the arrow keys on it, or with the choices that a tap on it
 * offers. `line` stands under the fifth row, whatever that is.
 */
export function SortList({items, line, sort}: {items: readonly Item[]; line: string; sort: (ids: string[]) => void}) {
  const say = useSay(), ids = items.map(({id}) => id), list = useRef<HTMLUListElement>(null), held = useRef<Held | null>(null), focus = useRef<string | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null), [asking, setAsking] = useState<string | null>(null), [said, setSaid] = useState<{text: string; turn: number} | null>(null);
  const nameOf = (id: string) => items.find(item => item.id === id)?.name ?? '';
  const put = (id: string, to: number) => {
    const at = ids.indexOf(id), place = Math.max(0, Math.min(ids.length - 1, to));
    if (at < 0 || place === at) return;
    sort(moved(ids, id, place));
    setSaid(known => ({text: say('movedTo', {category: nameOf(id), place: String(place + 1), count: String(ids.length)}), turn: (known?.turn ?? 0) + 1}));
  };
  // The row that moved takes its handle with it, and the browser takes the focus away from what is moved.
  useLayoutEffect(() => {if (focus.current) {document.getElementById(`handle-${focus.current}`)?.focus(); focus.current = null}});
  const step = (id: string, to: number) => {focus.current = id; put(id, to)};

  const follow = () => {
    const now = held.current;
    if (!now?.dragging) return;
    const by = now.y - now.start + now.scroller.scrollTop - now.scrolled;
    setDrag({id: now.id, rows: now.rows, by, to: placeAt(now.rows, now.id, by)});
  };
  /** Near an edge the page goes on by itself, the faster the nearer. */
  const scroll = (at: number) => {
    const now = held.current;
    if (!now?.dragging || !list.current) return;
    const {top, bottom} = pageOf(list.current), over = now.y < top + NEAR_EDGE ? now.y - top - NEAR_EDGE : Math.max(0, now.y - bottom + NEAR_EDGE), before = now.scroller.scrollTop;
    now.going = over ? scrolledTo(now.going, {at, place: before}, Math.max(-1, Math.min(1, over / NEAR_EDGE))) : null;
    if (now.going) now.scroller.scrollTop = now.going.place;
    if (now.scroller.scrollTop !== before) follow();
    now.frame = requestAnimationFrame(scroll);
  };
  const begin = (id: string) => ({button, pointerId, clientY, currentTarget, isPrimary}: PointerEvent<HTMLButtonElement>) => {
    if (button || !isPrimary || held.current || !list.current) return;
    currentTarget.setPointerCapture(pointerId);
    const {scroller} = pageOf(list.current), heights = [...list.current.querySelectorAll<HTMLElement>(':scope > .sortable')].map(row => row.getBoundingClientRect().height);
    held.current = {id, rows: {ids, heights, line: list.current.querySelector(':scope > .split')?.getBoundingClientRect().height ?? 0}, pointer: pointerId, start: clientY, y: clientY, scroller, scrolled: scroller.scrollTop, frame: 0, going: null, dragging: false};
  };
  const move = ({pointerId, clientY}: PointerEvent) => {
    const now = held.current;
    if (!now || now.pointer !== pointerId) return;
    now.y = clientY;
    if (!now.dragging && Math.abs(clientY - now.start) < DRAG_AFTER) return;
    if (!now.dragging) {now.dragging = true; now.frame = requestAnimationFrame(scroll)}
    follow();
  };
  const dragged = useRef(false);
  const end = (keep: boolean) => {
    const now = held.current;
    if (!now) return;
    held.current = null;
    cancelAnimationFrame(now.frame);
    // The click that follows is the end of the drag, not a tap.
    dragged.current = now.dragging;
    setDrag(null);
    if (now.dragging && keep) step(now.id, placeAt(now.rows, now.id, now.y - now.start + now.scroller.scrollTop - now.scrolled));
  };
  const release = (keep: boolean) => {end(keep); setTimeout(() => {dragged.current = false})};
  const latestEnd = useRef(end);
  latestEnd.current = end;
  const dragging = drag !== null;
  useEffect(() => {
    if (!dragging) return;
    const cancel = (event: globalThis.KeyboardEvent) => {if (event.key === 'Escape') {event.preventDefault(); latestEnd.current(false)}};
    addEventListener('keydown', cancel);
    return () => removeEventListener('keydown', cancel);
  }, [dragging]);
  useEffect(() => () => {if (held.current) cancelAnimationFrame(held.current.frame)}, []);
  const arrow = (id: string) => (event: KeyboardEvent) => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    if (!held.current) step(id, ids.indexOf(id) + (event.key === 'ArrowUp' ? -1 : 1));
  };

  const {rows = null, line: lineBy = 0} = drag ? shifts(drag.rows, moved(drag.rows.ids, drag.id, drag.to)) : {}, at = asking === null ? -1 : ids.indexOf(asking);
  const by = (id: string): CSSProperties | undefined => {const far = drag?.id === id ? drag.by : rows?.get(id); return far ? {transform: `translateY(${far}px)`} : undefined};
  const choices = asking === null ? [] : [at > 0 && {text: say('moveTop'), choose: () => step(asking, 0)}, at > 0 && {text: say('moveUp'), choose: () => step(asking, at - 1)}, at < ids.length - 1 && {text: say('moveDown'), choose: () => step(asking, at + 1)}, at < ids.length - 1 && {text: say('moveBottom'), choose: () => step(asking, ids.length - 1)}].filter(choice => choice !== false);
  return <section className="group">
    <ul className={drag ? 'rows sorting moving' : 'rows sorting'} ref={list}>
      {items.map(({id, name, content}, index) => <Fragment key={id}>
        <li className={drag?.id === id ? 'sortable dragged' : 'sortable'} style={by(id)}><div className="row">{content}
          <button className="handle" type="button" id={`handle-${id}`} aria-label={say('moveName', {category: name})} aria-haspopup="dialog" onPointerDown={begin(id)} onPointerMove={move} onPointerUp={() => release(true)} onPointerCancel={() => release(false)}
            onKeyDown={arrow(id)} onClick={() => {if (dragged.current) dragged.current = false; else setAsking(id)}}><Icon name="handle"/></button></div></li>
        {splits(ids.length) && index === CHIPS - 1 && <li className="split" style={lineBy ? {transform: `translateY(${lineBy}px)`} : undefined}>{line}</li>}
      </Fragment>)}
    </ul>
    <p className="visually-hidden" role="status">{said && <span key={said.turn}>{said.text}</span>}</p>
    {asking !== null && <ChoiceSheet title={say('moveName', {category: nameOf(asking)})} choices={choices} cancel={say('cancel')} close={() => setAsking(null)}/>}
  </section>;
}
