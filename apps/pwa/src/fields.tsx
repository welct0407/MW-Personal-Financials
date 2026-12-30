import {type ChangeEvent, type CSSProperties, type ReactNode, useEffect, useId, useLayoutEffect, useRef} from 'react';
import {type Amount, latinDigits, readAmount, settleAmount} from './amount.ts';
import {FIRST_DAY} from './calendar.ts';
import {Icon} from './Icon.tsx';
import {returnFocus} from './dialogs.tsx';
import {useLanguage} from './language.tsx';
import {marks} from './money.tsx';
import {localDay} from './months.ts';
import {Problem} from './problem.ts';
import {isDeleted, problemText, type Saving, useSession} from './session.tsx';
import {fitted, lengthOf} from './typed.ts';
import {useSay} from './wording.ts';

/** Rows on one card, with an optional heading above and note below. */
export function Group({title, day, total, under, note, noteId, list, children}: {title?: string; /** The title is a day, by which a long list is read. */ day?: boolean; /** What it all comes to, on the line of the title. */ total?: ReactNode; /** There is a title above it for all of them. */ under?: boolean; note?: ReactNode; noteId?: string; list?: boolean; children: ReactNode}) {
  const Rows = list ? 'ul' : 'div', Title = under ? 'h3' : 'h2';
  return <section className={day ? 'group day' : 'group'}>{title && (total ? <div className="day-line"><Title>{title}</Title><p>{total}</p></div> : <Title>{title}</Title>)}<Rows className="rows">{children}</Rows>{note && <p className="note" id={noteId}>{note}</p>}</section>;
}

type TextFieldProps = {label: string; value: string; maxLength: number; error?: string | null; first?: boolean; lang?: string; change: (value: string) => void};
/** A labelled row with a text field, a Clear button and, under it, what is wrong and how to fix it. */
export function TextField({label, value, maxLength, error, first, lang, change}: TextFieldProps) {
  const {t} = useLanguage();
  const id = useId(), input = useRef<HTMLInputElement>(null);
  // After a refused save, the person continues in the field that needs fixing.
  useEffect(() => {if (error) input.current?.focus()}, [error]);
  return <div className="row field">
    <label htmlFor={id}>{label}</label>
    <input id={id} ref={input} type="text" value={value} autoComplete="off" lang={lang} data-first={first ? '' : undefined}
      aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : undefined} onChange={event => change(fitted(value, event.target.value, maxLength))}/>
    {value && <button className="clear-button" type="button" aria-label={t(`Clear ${label}`, `ล้าง${label}`)} onClick={() => {change(''); input.current?.focus()}}><Icon name="clear"/></button>}
    {error && <p className="row-error" id={`${id}-error`}>{error}</p>}
  </div>;
}

const NOTE_LENGTH = 200, NOTE_LEFT = 20;
/** The note: a line break is a line break, and Command or Control with Return saves. It grows with its text (style.css). */
export function NoteField({value, error, change}: {value: string; error?: string | null; change: (value: string) => void}) {
  const say = useSay(), id = useId(), area = useRef<HTMLTextAreaElement>(null), left = NOTE_LENGTH - lengthOf(value);
  useEffect(() => {if (error) area.current?.focus()}, [error]);
  return <div className="note-field">
    <div className="note-label"><label htmlFor={id}>{say('note')}</label>{left <= NOTE_LEFT && <span id={`${id}-left`}>{left}</span>}</div>
    <div className="note-text">
      <textarea id={id} ref={area} rows={3} value={value} autoComplete="off" aria-invalid={error ? true : undefined} aria-describedby={[error && `${id}-error`, left <= NOTE_LEFT && `${id}-left`].filter(Boolean).join(' ') || undefined}
        onChange={event => change(fitted(value, event.target.value, NOTE_LENGTH))} onKeyDown={event => {if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {event.preventDefault(); event.currentTarget.form?.requestSubmit()}}}/>
      <div className="note-copy" aria-hidden="true">{`${value}\u200b`}</div>
    </div>
    {error && <p className="row-error" id={`${id}-error`}>{error}</p>}
  </div>;
}

/** A row that opens something, before it can: as it will be, but without the arrow. */
export function Still({money, children}: {/** With an amount. */ money?: boolean; children: ReactNode}) {
  return <div className={money ? 'row money still' : 'row still'}>{children}<Icon name="next"/></div>;
}
/** Something to know that cannot be changed now, or not here: nothing to tap. */
export function Shut({label, value}: {label: string; value?: string}) {
  return <div className="row"><span className="row-text">{label}</span>{value && <span className="row-value">{value}</span>}</div>;
}

type SelectFieldProps = {label: string; value: string; placeholder?: string; options: readonly (readonly [value: string, text: string])[]; disabled?: boolean; error?: ReactNode; /** Something other than everything is chosen. */ narrowed?: boolean; change: (value: string) => void};
/** A labelled row that opens the device's own list of choices. */
export function SelectField({label, value, placeholder, options, disabled, error, narrowed, change}: SelectFieldProps) {
  const id = useId();
  return <div className={narrowed ? 'row field narrowed' : 'row field'}>
    <label htmlFor={id}>{label}</label>
    <select id={id} value={value} disabled={disabled} aria-describedby={error ? `${id}-error` : undefined} onChange={event => change(event.target.value)}>{placeholder && !value && <option value="" disabled>{placeholder}</option>}{options.map(([option, text]) => <option key={option} value={option}>{text}</option>)}</select>
    <Icon name="choose"/>
    {error && <div className="row-error" id={`${id}-error`}>{error}</div>}
  </div>;
}

type SegmentsProps<T extends string> = {label: string; value: T; options: readonly (readonly [value: T, text: string, lang?: string])[]; disabled?: boolean; className?: string; change: (value: T) => void};
/** A few closely related choices, all in view. */
export function Segments<T extends string>({label, value, options, disabled, className = '', change}: SegmentsProps<T>) {
  const name = useId();
  return <fieldset className={`segments ${className}`} disabled={disabled}>
    <legend className="visually-hidden">{label}</legend>
    {options.map(([option, text, lang]) => <label key={option} lang={lang}><input type="radio" name={name} checked={option === value} onChange={() => change(option)}/><span>{text}</span></label>)}
  </fieldset>;
}

export function SwitchRow({label, detail, on, disabled, describedBy, change}: {label: string; detail?: string; on: boolean; disabled?: boolean; describedBy?: string; change: (on: boolean) => void}) {
  return <label className="row"><span className="row-text"><span>{label}</span>{detail && <small>{detail}</small>}</span><input className="switch" type="checkbox" role="switch" checked={on} aria-checked={on} disabled={disabled} aria-describedby={describedBy} onChange={event => change(event.target.checked)}/></label>;
}

type AmountInputProps = {id: string; value: Amount; exponent: number; /** Gets the focus when the sheet opens; `all` selects the text too, so the first digit replaces it. */ first?: boolean | 'all'; /** Asks for whole numbers only. Decimals are still read, so that they can be explained. */ whole?: boolean; /** What Return does here, instead of saving the sheet. */ enter?: () => void; placeholder?: string; describedBy?: string; /** The field was left with nothing in it. */ emptied?: () => void; change: (value: Amount) => void};
/**
 * A field for an amount. While the person types at its end, the digits are grouped at once; within it they wait until the
 * field is left, so the cursor keeps its place.
 */
export function AmountInput({id, value, exponent, first, whole: wholeOnly, enter, placeholder, describedBy, emptied, change}: AmountInputProps) {
  const input = useRef<HTMLInputElement>(null), caret = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (caret.current !== null && input.current === document.activeElement) input.current?.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  });
  const typed = ({target: {value: text, selectionStart}, nativeEvent}: ChangeEvent<HTMLInputElement>) => {
    const {inputType = '', data} = nativeEvent as InputEvent, at = selectionStart ?? text.length;
    // More than one character at once was pasted, dictated or filled in, and may be written for another number format.
    const whole = value.problem === 'unclear' || !(inputType.startsWith('delete') || data?.length === 1);
    const next = readAmount(text, exponent, marks, whole);
    if (at === text.length || next.problem === 'unclear') return change(next);
    const keep = (part: string) => [...latinDigits(part)].filter(character => /\d/.test(character) || character === marks.decimal || character === marks.group).join('');
    caret.current = keep(text.slice(0, at)).length;
    change({...next, text: keep(text)});
  };
  return <input id={id} ref={input} type="text" inputMode={exponent && !wholeOnly ? 'decimal' : 'numeric'} enterKeyHint="done" autoComplete="off" value={value.text} placeholder={placeholder} data-first={first ? first === 'all' ? 'all' : '' : undefined}
    aria-invalid={value.problem ? true : undefined} aria-describedby={describedBy} onChange={typed} onKeyDown={enter && (event => {if (event.key === 'Enter') {event.preventDefault(); enter()}})} onBlur={() => {const left = settleAmount(value, exponent, marks); if (left.text !== value.text) change(left); if (!left.text) emptied?.()}}/>;
}
/** What is wrong with an amount, or nothing. */
export function useAmountProblem(): (value: Amount) => string | null {
  const say = useSay();
  return ({problem}) => problem && say(problem === 'too_big' ? 'tooBig' : 'unclear');
}
/** A labelled row with an amount and the code of its currency. */
export function AmountField({id: given, label, value, currency, exponent, first, whole, placeholder, enter, describedBy, emptied, change}: {id?: string; label: string; value: Amount; currency: string; exponent: number; first?: boolean | 'all'; whole?: boolean; placeholder?: string; /** What Return does here, instead of saving the sheet. */ enter?: () => void; describedBy?: string; /** It was left with nothing in it. */ emptied?: () => void; change: (value: Amount) => void}) {
  const made = useId(), id = given ?? made, problem = useAmountProblem()(value);
  return <div className="row field amount-field">
    <label htmlFor={id}>{label}</label>
    <span className="amount-value" style={{'--chars': value.text.length} as CSSProperties}><AmountInput id={id} value={value} exponent={exponent} first={first} whole={whole} enter={enter} placeholder={placeholder} describedBy={[problem && `${id}-error`, describedBy].filter(Boolean).join(' ') || undefined} emptied={emptied} change={change}/><span className="row-value">{currency}</span></span>
    {problem && <p className="row-error" id={`${id}-error`} role="alert">{problem}</p>}
  </div>;
}

/** `last`: the latest one that can be chosen. */
export const dayFits = (day: string, last = localDay()): boolean => day >= FIRST_DAY && day <= last;
/** A day, today at the latest unless `last` says otherwise. Some devices let a later one through all the same, so that is explained here. */
export function DayField({label, value, last = localDay(), change}: {label: string; value: string; last?: string; change: (value: string) => void}) {
  const say = useSay(), id = useId(), error = value !== '' && !dayFits(value, last);
  return <div className="row field">
    <label htmlFor={id}>{label}</label>
    <input id={id} type="date" value={value} min={FIRST_DAY} max={last} required aria-invalid={error || undefined} aria-describedby={error ? `${id}-error` : undefined} onChange={event => change(event.target.value)}/>
    {error && <p className="row-error" id={`${id}-error`} role="alert">{say('future')}</p>}
  </div>;
}

/** What was to be changed is not as it was here. */
const OUTDATED: readonly string[] = ['version_conflict', 'budget_exists', 'already_paid', 'not_paid'];
/** Why a change was not saved, beside the control it belongs to, with the one way on. */
export function Trouble({saving, loadLatest, many = false}: {saving: Saving; loadLatest?: () => void; /** It was about several at once, so what became of one of them does not say it. */ many?: boolean}) {
  const {t} = useLanguage(), {other} = useSession();
  const button = useRef<HTMLButtonElement>(null);
  const {problem, retry} = saving;
  const message = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!problem) return;
    // Saving that is no longer offered took its button away, perhaps with the focus.
    if (button.current) button.current.focus({preventScroll: true}); else returnFocus();
    message.current?.scrollIntoView({block: 'nearest'});
  }, [problem]);
  // That the other person's app has ended is said by the form itself.
  if (!problem || other?.over) return null;
  const outdated = OUTDATED.includes(problem.code) || isDeleted(problem), text = many && outdated ? problemText(new Problem(409, 'version_conflict'), t) : problemText(problem, t);
  return <div className="trouble" role="alert" ref={message}>
    <p>{text}</p>
    {problem.unknown && <button ref={button} className="secondary-button" type="button" onClick={() => void retry().then(() => returnFocus())}>{t('Try Again', 'ลองอีกครั้ง')}</button>}
    {outdated && (many || !isDeleted(problem)) && loadLatest && <button ref={button} className="secondary-button" type="button" onClick={() => {saving.clear(); loadLatest(); returnFocus()}}>{t('Load Latest', 'โหลดข้อมูลล่าสุด')}</button>}
  </div>;
}
