import {type ReactNode, useEffect, useId, useRef, useState} from 'react';
import type {Category, Kind} from './api.ts';
import {CHIPS, matching, oftenUsed, sameName, splits} from './choices.ts';
import {ChoiceWindow} from './dialogs.tsx';
import {Group} from './fields.tsx';
import {Drawing, Icon} from './Icon.tsx';
import {useLanguage} from './language.tsx';
import {categoryName, useCategories} from './money.tsx';
import {useSession} from './session.tsx';
import {cleanMerchant, fitted} from './typed.ts';
import {useSay} from './wording.ts';

/* What the form for an expense or for income offers to choose from. */

type Offered = {/** On the form itself. */ chips: Category[]; /** Behind "More". Without any there is no "More". */ others: Category[]; chosen: Category | undefined};
/** The categories for a form. They keep their places while it is open. One that was archived, or is for work where work is not offered, stays on the entry that has it, but is not offered. */
export function useOffered(kind: Kind, value: string, /** Only those for work. */ work = false): Offered {
  const all = useCategories().filter(item => item.kind === kind), [ranked] = useState(() => all.filter(item => item.work === work).map(item => item.categoryId)), chosen = all.find(item => item.categoryId === value);
  const live = ranked.map(id => all.find(item => item.categoryId === id && !item.archivedAt)).filter(item => item !== undefined), more = splits(live.length);
  return {chips: more ? live.slice(0, CHIPS) : chosen && !live.includes(chosen) ? [...live, chosen] : live, others: more ? live.slice(CHIPS) : [], chosen};
}
/** The first categories, one tap away, and "More", which shows the chosen one when it is not among them. */
export function CategoryChips({chips, others, chosen, change, more}: Offered & {change: (id: string) => void; more: () => void}) {
  const {language} = useLanguage(), say = useSay(), name = useId(), beyond = chosen && !chips.includes(chosen) ? chosen : undefined, text = beyond && categoryName(beyond, language);
  return <fieldset className="choices">
    <legend className="visually-hidden">{say('category')}</legend>
    {chips.map(item => <label key={item.categoryId}><input type="radio" name={name} checked={item === chosen} onChange={() => change(item.categoryId)}/><Drawing category={item.icon}/><span>{categoryName(item, language)}</span></label>)}
    {others.length > 0 && <button className={text ? 'more-chip chosen' : 'more-chip'} type="button" aria-haspopup="dialog" aria-label={text ? say('moreChosen', {category: text}) : say('moreCategories')} onClick={more}><Drawing category={beyond?.icon} row={beyond ? 'none' : 'more'}/><span>{text ?? say('more')}</span></button>}
  </fieldset>;
}
export function CategoryWindow({others, chosen, change, close}: Pick<Offered, 'others' | 'chosen'> & {change: (id: string) => void; close: () => void}) {
  const {language} = useLanguage(), say = useSay();
  return <ChoiceWindow title={say('chooseCategory')} close={close}>
    <div className="choices">{others.map(item => <button key={item.categoryId} type="button" aria-pressed={item === chosen} onClick={() => {change(item.categoryId); close()}}><Drawing category={item.icon}/><span>{categoryName(item, language)}</span></button>)}</div>
  </ChoiceWindow>;
}

const SAID_AFTER_MS = 600, MERCHANT_LENGTH = 60;
/** Merchants the person wrote before, or a new one. `category` is the one chosen on the form. */
export function MerchantWindow({value, category, change, close}: {value: string; category: Category | undefined; change: (name: string) => void; close: () => void}) {
  const {language, t} = useLanguage(), say = useSay(), {merchants} = useSession(), [text, setText] = useState(''), input = useRef<HTMLInputElement>(null);
  // On a phone the keypad would cover the list, so there it comes with a tap.
  const [mouse] = useState(() => matchMedia('(pointer: fine)').matches);
  const typed = cleanMerchant(text), here = category ? oftenUsed(merchants, category.categoryId) : [], often = here.length ? here : oftenUsed(merchants), found = typed ? matching(merchants, typed) : [];
  const exact = found.find(name => sameName(name, typed)), listed = typed ? found : value && !often.some(name => sameName(name, value)) ? [value, ...often] : often;
  const choose = (name: string) => {change(name); close()};
  const Choice = ({name}: {name: string}) => <button className="row" type="button" aria-pressed={sameName(name, value)} onClick={() => choose(name)}><span className="row-text">{name}</span>{sameName(name, value) && <Icon name="check"/>}</button>;
  return <ChoiceWindow title={say('merchantTitle')} close={close}>
    <form noValidate onSubmit={event => {event.preventDefault(); if (typed) choose(exact ?? typed)}}>
      <div className="group"><div className="rows"><div className="row field merchant-field">
        <input ref={input} type="text" value={text} autoComplete="off" autoCapitalize="words" enterKeyHint="done" aria-label={say('merchant')} placeholder={say('merchantField')} data-first={mouse ? '' : undefined} onChange={event => setText(fitted(text, event.target.value, MERCHANT_LENGTH))}/>
        {text && <button className="clear-button" type="button" aria-label={t(`Clear ${say('merchant')}`, `ล้าง${say('merchant')}`)} onClick={() => {setText(''); input.current?.focus()}}><Icon name="clear"/></button>}
      </div></div></div>
      {!typed && value && <Group><button className="row row-action" type="button" onClick={() => choose('')}>{say('merchantNone')}</button></Group>}
      {(listed.length > 0 || typed) && <Group list title={typed ? undefined : here.length && category ? say('merchantsFor', {category: categoryName(category, language)}) : say('merchantsOften')}>
        {listed.map(name => <li key={name}><Choice name={name}/></li>)}
        {typed && !exact && <li><button className="row row-action" type="button" onClick={() => choose(typed)}><span className="row-text">{say('merchantAdd', {name: typed})}</span></button></li>}
      </Group>}
      {!typed && !listed.length && <p className="note note-above">{say('merchantEmpty')}</p>}
      <Said>{typed && (found.length === 1 ? say('merchantFoundOne') : found.length ? say('merchantFound', {count: String(found.length)}) : say('merchantFoundNone'))}</Said>
    </form>
  </ChoiceWindow>;
}
/** Says what it was given last, once nothing new has come for a while. */
export function Said({children}: {children: string}) {
  const [said, setSaid] = useState<ReactNode>('');
  useEffect(() => {const timer = setTimeout(() => setSaid(children), SAID_AFTER_MS); return () => clearTimeout(timer)}, [children]);
  return <p className="visually-hidden" role="status">{said}</p>;
}
