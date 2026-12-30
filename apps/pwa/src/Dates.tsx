import {type KeyboardEvent, useLayoutEffect, useRef, useState} from 'react';
import {before, byKey, type Draft, inMonth, longDay, type Period, periodText, tapped, weekdays, weeksOf, within} from './calendar.ts';
import {Sheet} from './dialogs.tsx';
import {Group} from './fields.tsx';
import {Icon} from './Icon.tsx';
import {useLanguage} from './language.tsx';
import {Months} from './Month.tsx';
import {dayText, Spoken} from './money.tsx';
import {lastWorkDay, localDay, monthOf, monthText} from './months.ts';
import {useSay} from './wording.ts';

/* The period of a list: its row, and the window with a calendar behind it. */

/** The row, for when what was tapped to clear the period goes with it. */
export const DATES = 'dates';
type DatesProps = {period: Period | null; change: (period: Period | null) => void};
export function DatesRow({period, disabled, change}: DatesProps & {disabled?: boolean}) {
  const {language} = useLanguage(), say = useSay(), spoken = useSpoken(), [open, setOpen] = useState(false);
  return <>
    <button className={period ? 'row fact dates narrowed' : 'row fact dates'} type="button" id={DATES} aria-haspopup="dialog" disabled={disabled} onClick={() => setOpen(true)}><span className="row-text">{say('dates')}</span>
      <span className="row-value">{period ? <Spoken text={periodText(period, language)} spoken={spoken(period)}/> : say('allDates')}</span><Icon name="next"/></button>
    {open && <DatesSheet period={period} change={change} close={() => setOpen(false)}/>}
  </>;
}
function useSpoken(): (period: Period) => string {
  const {language} = useLanguage(), say = useSay();
  return ({from, to}) => from === to ? dayText(from, language) : say('datesSpoken', {from: dayText(from, language), to: dayText(to, language)});
}

function DatesSheet({period, change, close}: DatesProps & {close: () => void}) {
  const {language} = useLanguage(), say = useSay(), spoken = useSpoken(), last = lastWorkDay(), [draft, setDraft] = useState<Draft>({period, open: false}), [chose, setChose] = useState(false);
  /** The day that the keyboard is at. The month on the screen is its month. */
  const [day, setDay] = useState(within(period?.to ?? localDay(), last)), month = monthOf(day), grid = useRef<HTMLTableElement>(null), follow = useRef(false);
  const done = (next: Period | null) => {change(next); close()};
  useLayoutEffect(() => {
    if (!follow.current) return;
    follow.current = false;
    grid.current?.querySelector<HTMLElement>(`[data-day="${day}"]`)?.focus();
  }, [day]);
  const press = (event: KeyboardEvent) => {
    const to = event.altKey || event.ctrlKey || event.metaKey ? null : byKey(event.key, day, language);
    if (!to) return;
    event.preventDefault();
    follow.current = true;
    setDay(within(to, last));
  };
  const choose = (chosen: string) => {setDay(chosen); setDraft(tapped(draft, chosen)); setChose(true)}, chosen = draft.period;
  return <Sheet title={say('dates')} action={say('doneDates')} ready={chosen !== null} busy={false} changed={false} local close={close} submit={() => done(chosen)}>
    <Group>{(['from', 'to'] as const).map(end => <div className="row fact" key={end}><span className="row-text">{say(end === 'from' ? 'firstDay' : 'lastDay')}</span><span className={chosen && !(end === 'to' && draft.open) ? 'row-value chosen-day' : 'row-value'}>{chosen ? dayText(chosen[end], language) : say('anyDay')}</span></div>)}
      {period && <button className="row row-action" type="button" onClick={() => done(null)}>{say('allDates')}</button>}</Group>
    <Months month={month} now={monthOf(last)} ahead={0} choose={next => setDay(within(inMonth(day, next), last))} announced={monthText(month, language)}/>
    <div className="calendar">
      {/* biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: the arrow keys move in it, and only in a grid does a screen reader leave them to the page */}
      <table role="grid" aria-label={monthText(month, language)} ref={grid} onKeyDown={press}>
        <thead><tr>{weekdays(language).map(name => <th key={name} scope="col">{name}</th>)}</tr></thead>
        <tbody>{weeksOf(month, language).map(week => {const space = before(week[0], language); return <tr key={week[0]}>{space > 0 && <td colSpan={space}/>}{week.map(one => <td key={one}><Day day={one} period={chosen} here={one === day} last={last} choose={choose}/></td>)}</tr>})}</tbody>
      </table>
    </div>
    <span className="visually-hidden" role="status">{chose && chosen && spoken(chosen)}</span>
  </Sheet>;
}
function Day({day, period, here, last, choose}: {day: string; period: Period | null; /** The one day that Tab leads to. */ here: boolean; last: string; choose: (day: string) => void}) {
  const {language} = useLanguage(), say = useSay(), name = {day: longDay(day, language)}, start = day === period?.from, end = day === period?.to, inside = period !== null && day > period.from && day < period.to;
  const spoken = start && end ? say('dayOnly', name) : start ? say('dayStart', name) : end ? say('dayEnd', name) : inside ? say('dayInside', name) : name.day;
  return <button className={start && end ? 'only' : start ? 'start' : end ? 'end' : inside ? 'inside' : undefined} type="button" data-day={day} tabIndex={here ? 0 : -1} disabled={day > last} aria-label={spoken} aria-current={day === localDay() ? 'date' : undefined} onClick={() => choose(day)}><span>{Number(day.slice(8))}</span></button>;
}
