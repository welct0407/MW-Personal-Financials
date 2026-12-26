import {type ReactNode, useEffect, useId, useRef} from 'react';
import {Icon} from './Icon.tsx';
import {returnFocus} from './dialogs.tsx';
import {useLanguage} from './language.tsx';
import {problemText, type Saving} from './session.tsx';

/** Rows on one card, with an optional heading above and note below. */
export function Group({title, note, list, children}: {title?: string; note?: ReactNode; list?: boolean; children: ReactNode}) {
  const Rows = list ? 'ul' : 'div';
  return <section className="group">{title && <h2>{title}</h2>}<Rows className="rows">{children}</Rows>{note && <p className="note">{note}</p>}</section>;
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
    <input id={id} ref={input} type="text" value={value} maxLength={maxLength} autoComplete="off" lang={lang} data-first={first ? '' : undefined}
      aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : undefined} onChange={event => change(event.target.value)}/>
    {value && <button className="clear-button" type="button" aria-label={t(`Clear ${label}`, `ล้าง${label}`)} onClick={() => {change(''); input.current?.focus()}}><Icon name="clear"/></button>}
    {error && <p className="row-error" id={`${id}-error`}>{error}</p>}
  </div>;
}

type SelectFieldProps = {label: string; value: string; options: readonly (readonly [value: string, text: string])[]; disabled?: boolean; error?: ReactNode; change: (value: string) => void};
/** A labelled row that opens the device's own list of choices. */
export function SelectField({label, value, options, disabled, error, change}: SelectFieldProps) {
  const id = useId();
  return <div className="row field">
    <label htmlFor={id}>{label}</label>
    <select id={id} value={value} disabled={disabled} aria-describedby={error ? `${id}-error` : undefined} onChange={event => change(event.target.value)}>{options.map(([option, text]) => <option key={option} value={option}>{text}</option>)}</select>
    <Icon name="choose"/>
    {error && <div className="row-error" id={`${id}-error`}>{error}</div>}
  </div>;
}

type SegmentsProps<T extends string> = {label: string; value: T; options: readonly (readonly [value: T, text: string, lang?: string])[]; disabled?: boolean; describedBy?: string; change: (value: T) => void};
/** Two closely related choices, both in view. */
export function Segments<T extends string>({label, value, options, disabled, describedBy, change}: SegmentsProps<T>) {
  const name = useId();
  return <fieldset className="segments" disabled={disabled} aria-describedby={describedBy}>
    <legend className="visually-hidden">{label}</legend>
    {options.map(([option, text, lang]) => <label key={option} lang={lang}><input type="radio" name={name} checked={option === value} onChange={() => change(option)}/><span>{text}</span></label>)}
  </fieldset>;
}

export function SwitchRow({label, on, change}: {label: string; on: boolean; change: (on: boolean) => void}) {
  return <label className="row"><span className="row-text">{label}</span><input className="switch" type="checkbox" role="switch" checked={on} aria-checked={on} onChange={event => change(event.target.checked)}/></label>;
}

/** Why a change was not saved, beside the control it belongs to, with the one way on. */
export function Trouble({saving, loadLatest}: {saving: Saving; loadLatest?: () => void}) {
  const {t} = useLanguage();
  const button = useRef<HTMLButtonElement>(null);
  const {problem, retry} = saving;
  useEffect(() => {if (problem) button.current?.focus({preventScroll: true})}, [problem]);
  if (!problem) return null;
  return <div className="trouble" role="alert">
    <p>{problemText(problem, t)}</p>
    {problem.unknown && <button ref={button} className="secondary-button" type="button" onClick={() => void retry().then(() => returnFocus())}>{t('Try Again', 'ลองอีกครั้ง')}</button>}
    {problem.code === 'version_conflict' && loadLatest && <button ref={button} className="secondary-button" type="button" onClick={() => {saving.clear(); loadLatest(); returnFocus()}}>{t('Load Latest', 'โหลดข้อมูลล่าสุด')}</button>}
  </div>;
}

/**
 * Characters nobody can see come along with copied text. The API refuses them, so they are left out here. Those that also
 * build emoji stay, and the API judges them: telling the two apart needs a regular expression that older Safari cannot read.
 */
export const cleanName = (value: string): string => value.replace(/(?![\u200D\uFE0F\u{E0020}-\u{E007F}])[\p{Cc}\p{Default_Ignorable_Code_Point}\u2028\u2029\u2800]/gu, '').trim();
