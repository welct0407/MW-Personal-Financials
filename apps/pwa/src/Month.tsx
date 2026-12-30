import {type CSSProperties, type RefObject, useEffect, useRef, useState} from 'react';
import {type Changed, worksOf} from './api.ts';
import {returnFocus} from './dialogs.tsx';
import {Icon} from './Icon.tsx';
import {useLanguage} from './language.tsx';
import {Spoken, useCategories, useLedger} from './money.tsx';
import {AHEAD, FIRST_MONTH, monthChoices, monthLater, monthText} from './months.ts';
import {OfflineHere, useAway, useNotYet} from './offline.tsx';
import type {Watch} from './TransactionList.tsx';
import {useSay, type Word} from './wording.ts';

/* What the screens about a month have in common: its figures, the way from month to month, and a large amount. */

type OfMonth = {month: string};
export type Reading<T extends OfMonth> = {
  ask: (month: string) => Promise<T>; watch: Watch;
  /** Nothing is asked for yet. Until there is an answer `first` stands there, if it is of that month. */ wait: boolean; first?: T | null;
};
/** `figures` are of the month before while the next ones load, and are gone when that fails. `away`: it failed for want of a connection. */
export type Figures<T extends OfMonth> = {figures: T | null; failed: boolean; away: boolean; busy: boolean; retry: () => void};
export function useMonth<T extends OfMonth>(month: string, reading: Reading<T>): Figures<T> {
  const {wait, first} = reading, known = first?.month === month ? first : null;
  const [state, setState] = useState<{figures: T | null; failures: number; busy: boolean}>({figures: known, failures: 0, busy: true}), failedAway = useAway(state.failures), notYet = useNotYet(wait);
  // Try Again goes away with the notice, once there are figures again. Then the focus moves on.
  const again = useRef(false), {figures} = state;
  useEffect(() => {if (figures && again.current) {again.current = false; returnFocus()}}, [figures]);
  // Only the answer to the latest question counts.
  const turn = useRef(0), load = async () => {
    const mine = ++turn.current;
    setState(known => ({...known, busy: true}));
    try {
      const figures = await reading.ask(month);
      if (mine === turn.current) setState({figures, failures: 0, busy: false});
    } catch { if (mine === turn.current) setState(({failures}) => ({figures: null, failures: failures + 1, busy: false})); }
  };
  const latest = useRef({load, watch: reading.watch});
  latest.current = {load, watch: reading.watch};
  // biome-ignore lint/correctness/useExhaustiveDependencies: asks again for another month
  useEffect(() => {
    if (wait) return setState({figures: known, failures: 0, busy: true});
    void latest.current.load();
    const stop = latest.current.watch((record: Changed | null) => {if (!record || worksOf(record).length || 'transactionId' in record || 'budgetId' in record) void latest.current.load()});
    return () => {turn.current++; stop()};
  }, [month, wait]);
  return {figures, failed: state.failures > 0, away: failedAway || (notYet && !figures), busy: state.busy && !notYet, retry: () => {again.current = true; void load()}};
}
/** The row that was opened last, with its month, until the person is back at it. */
export type LastOpen = RefObject<{row: string; month: string} | null>;
/** Budgets and Overview each have a row for a category, and can stand on one screen. */
export const rowId = (screen: 'budget' | 'category', categoryId: string) => `${screen}-${categoryId}`;
/** Back from a category the person is at its row again. The rows come with the figures, so it waits for the first ones. */
export function useBackAtRow(figures: OfMonth | null, last: LastOpen, screen: 'budget' | 'category') {
  useEffect(() => {
    if (!figures || !last.current?.row.startsWith(screen)) return;
    const {row: id, month} = last.current, row = month === figures.month ? document.getElementById(id) : null, {activeElement} = document;
    last.current = null;
    // Unless the person has gone on to something else meanwhile.
    if (!row || (activeElement && activeElement !== document.body && !activeElement.matches('h1'))) return;
    row.scrollIntoView({block: 'center'});
    row.focus({preventScroll: true});
  }, [figures, last, screen]);
}
/** What stands where the figures would be. `text` is for a screen that has something else as well. */
export function NoFigures({figures, failed, away, busy, retry, text, problem}: Figures<OfMonth> & {text?: Word; /** Said when they could not be loaded. */ problem: Word}) {
  const {t} = useLanguage(), say = useSay();
  if (away) return <OfflineHere text={text}/>;
  if (failed) return <div className="card notice" role="alert"><p>{say(problem)}</p><button className="secondary-button" type="button" aria-busy={busy} onClick={() => {if (!busy) retry()}}>{t('Try Again', 'ลองอีกครั้ง')}</button></div>;
  return figures ? null : <p className="card connecting" role="status"><span className="spinner" aria-hidden="true"/>{say('loading')}</p>;
}

type MonthsProps = {month: string; now: string; /** How many months after this one there are. */ ahead?: number; /** The month heads what is below it. */ large?: boolean; /** It stays at this one for now. */ fixed?: boolean; choose: (month: string) => void; /** Read out once the figures of a chosen month are there. */ announced: string};
/** One month back or on, or the device's own list behind the name. */
export function Months({month, now, ahead = AHEAD, large, fixed = false, choose, announced}: MonthsProps) {
  const {language} = useLanguage(), say = useSay(), [moved, setMoved] = useState(false);
  const go = (next: string) => {setMoved(true); choose(next)};
  // One that cannot go any further keeps the focus, so it is not really disabled.
  const step = (by: 1 | -1, off: boolean) => <button className="round-button" type="button" aria-label={say(by < 0 ? 'previousMonth' : 'nextMonth')} aria-disabled={off || undefined} onClick={() => {if (!off) go(monthLater(month, by))}}><Icon name={by < 0 ? 'back' : 'next'}/></button>;
  return <div className={large ? 'months months-large' : 'months'}>
    {step(-1, fixed || month <= FIRST_MONTH)}
    <span className="chooses"><span aria-hidden="true">{monthText(month, language)}</span><Icon name="choose"/>
      <select aria-label={say('chooseMonth')} value={month} disabled={fixed} onChange={event => go(event.target.value)}>{monthChoices(month, now, ahead).map(item => <option key={item} value={item}>{monthText(item, language)}</option>)}</select></span>
    {step(1, fixed || month >= monthLater(now, ahead))}
    <span className="visually-hidden" role="status">{moved && announced}</span>
  </div>;
}

/** The amount that a card is about, with a small word after it. */
export function Main({units, ...rest}: {units: number; word?: string; over?: boolean; quiet?: boolean}) {
  return <Figure {...useLedger().baht(units)} {...rest}/>;
}
/** The same for an amount in any currency, as `useLedger` writes it. */
export function Figure({text, spoken, word, over, good, quiet}: {text: string; spoken: string; word?: string | null; over?: boolean; /** In green; `over` is red. */ good?: boolean; /** Something that belongs to it is still on its way. */ quiet?: boolean}) {
  return <p className={over ? 'main over' : good ? 'main good' : quiet ? 'main quiet' : 'main'} style={{'--chars': text.length + (word ? word.length + 1 : 0)} as CSSProperties}><span className="whole"><Spoken text={text} spoken={spoken}/></span>{word && <> <small className={over ? 'over' : undefined}>{word}</small></>}</p>;
}
/** Categories in the person's own order, so that each keeps its place whatever is spent. */
export function useInOrder(): <T extends {categoryId: string}>(items: readonly T[]) => T[] {
  const places = new Map(useCategories().map(({categoryId}, index) => [categoryId, index]));
  return items => [...items].sort((a, b) => (places.get(a.categoryId) ?? places.size) - (places.get(b.categoryId) ?? places.size));
}
