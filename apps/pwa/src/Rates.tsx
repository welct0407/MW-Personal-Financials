import {type ReactNode, useContext, useEffect, useRef, useState} from 'react';
import {flushSync} from 'react-dom';
import type {Change, Rate} from './api.ts';
import {type Amount, BAHT, GOLD, NO_AMOUNT, SATANG} from './amount.ts';
import {leaveControl, Sheet} from './dialogs.tsx';
import {AmountField, DayField, dayFits, Group, SelectField, Still, Trouble} from './fields.tsx';
import {isGold} from './gold.ts';
import {Icon} from './Icon.tsx';
import {useLanguage} from './language.tsx';
import {dayText, Spoken, useLedger} from './money.tsx';
import {localDay} from './months.ts';
import {OfflineContext, OfflineHere, useAway} from './offline.tsx';
import {byCurrency, daysBetween, farFrom, isOld, ONLINE, rateOfDay, usualAmount} from './rates.ts';
import {isDeleted, type Saving, useSaving, useSession} from './session.tsx';
import {Undo} from './Undo.tsx';
import {useSay, useSayParts} from './wording.ts';

type Amounts = Pick<Rate, 'currency' | 'currencyAmount' | 'bahtAmount'>;
/** "1,000 JPY = 235 THB". It breaks between the two amounts, never inside one. */
export function RateText({rate: {currency, currencyAmount, bahtAmount}}: {rate: Amounts}) {
  const {rateSide} = useLedger(), say = useSay(), foreign = rateSide(currencyAmount, currency), baht = rateSide(bahtAmount, BAHT);
  const [front, back] = say('rateText', {foreign: foreign.text, baht: '\n'}).split('\n');
  return <><span className="rate" aria-hidden="true"><span>{front.trim()}</span> <span>{baht.text}{back}</span></span><span className="visually-hidden">{say('rateSpoken', {foreign: foreign.spoken, baht: baht.spoken})}</span></>;
}

/** The day of a rate, and where it comes from when nobody typed it. */
export function useRateDay(): (rate: Rate) => string {
  const {language} = useLanguage(), say = useSay();
  return ({rateOn, source}) => source === 'bot' ? `${dayText(rateOn, language)} (${say('bankRate')})` : dayText(rateOn, language);
}
const PUBLISHED = {bot: 'bankRate', gta: 'goldTraders'} as const;

const SHOWN = 3;
/** Those that this device kept have no id of their own, so they are only looked at until the others are there. */
const isKnown = ({version}: Rate) => version > 0;
/** Everybody's rates by currency. The trip's currency is on top, because it has the newest rate. */
export function Rates({adding, setAdding}: {adding: boolean; setAdding: (adding: boolean) => void}) {
  const {language, t} = useLanguage(), say = useSay(), sayParts = useSayParts(), {send, copied, rates: {list: there, failures, load}} = useSession(), {currencyName, accounts} = useLedger(), /** That the device has none says nothing about now. */ list = copied && !there?.length ? null : there;
  const [editing, setEditing] = useState<Rate | null>(null), [pricing, setPricing] = useState(false), [all, setAll] = useState<string[]>([]), [removed, setRemoved] = useState<Rate | null>(null), [text, setText] = useState<ReactNode>(null);
  const known = byCurrency(list ?? []), gold = known.find(([{currency}]) => currency === GOLD), money = known.filter(rates => rates !== gold), groups = list && (gold || accounts.some(isGold)) ? [...money, gold ?? []] : money, today = localDay(), offline = useContext(OfflineContext), failed = failures > 0, away = useAway(failures);
  const open = (rate: Rate) => flushSync(() => {setRemoved(null); setText(null); setEditing(rate)});
  // The "+" is in the top bar, outside this screen. What was just done is over then, too.
  useEffect(() => {if (adding) {setRemoved(null); setText(null)}}, [adding]);
  return <>
    <div role="status">
      {removed && <Removed key={removed.rateId} rate={removed} restored={() => {setRemoved(null); setText(say(removed.currency === GOLD ? 'priceRestored' : 'rateRestored'))}}/>}
      {text && <div className="card notice"><p>{text}</p></div>}
    </div>
    <p className="note note-above">{say(send ? 'ratesShared' : 'sharedOnly')}</p>
    {(offline || away) && !list && <OfflineHere/>}
    {failed && !away && <div className="card notice" role="alert"><p>{say('ratesFailed')}</p><button className="secondary-button" type="button" onClick={() => void load()}>{t('Try Again', 'ลองอีกครั้ง')}</button></div>}
    {!list && !failed && !offline && <p className="card connecting" role="status"><span className="spinner" aria-hidden="true"/>{say('loading')}</p>}
    {list && !groups.length && <div className="card empty-state"><h2>{say('noRates')}</h2>{send && <><p>{say('noRatesNote')}</p><button className="primary-button" type="button" disabled={copied !== null} onClick={() => flushSync(() => setAdding(true))}>{say('addRate')}</button></>}</div>}
    {groups.map(rates => {
      const currency = rates[0]?.currency ?? GOLD, shown = all.includes(currency) ? rates : rates.slice(0, SHOWN), count = String(rates.length);
      return <Group key={currency} title={currency === GOLD ? currencyName(currency) : `${currency} · ${currencyName(currency)}`} list>
        {shown.map((rate, index) => {
          const text = <span className="row-text"><span><RateText rate={rate}/></span><small>{!index && isOld(rate.rateOn, today) ? say('dateOld', {date: dayText(rate.rateOn, language), days: String(daysBetween(rate.rateOn, today))}) : dayText(rate.rateOn, language)}{rate.source && ` · ${say(PUBLISHED[rate.source])}`}</small></span>;
          return <li key={rate.rateId}>{send && !isKnown(rate) ? <Still>{text}</Still> : send ? <button className="row" type="button" onClick={() => open(rate)}>{text}<Icon name="next"/></button> : <div className="row">{text}</div>}</li>;
        })}
        {shown.length < rates.length && <li><button className="row row-action" type="button" onClick={() => setAll([...all, currency])}><Spoken text={say('showAllRates', {count})} spoken={say('showAllSpoken', {count, currency: currencyName(currency)})}/></button></li>}
        {currency === GOLD && send && <li><button className="row row-action" type="button" disabled={copied !== null} onClick={() => flushSync(() => {setRemoved(null); setText(null); setPricing(true)})}>{say('addPrice')}</button></li>}
      </Group>;
    })}
    {list && <p className="note">{say('ratesOnline', {currencies: ONLINE.join(', ')})}</p>}
    {(adding || editing || pricing) && <RateSheet rate={editing} currency={pricing ? GOLD : undefined} close={() => {setAdding(false); setEditing(null); setPricing(false)}} saved={rate => setText(sayParts('rateSaved', {rate: <RateText rate={rate}/>}))} deleted={setRemoved}/>}
  </>;
}
/** Says that a rate was deleted and offers to undo it. Meanwhile someone may have saved another for that day; then that one stays. */
function Removed({rate, restored}: {rate: Rate; restored: () => void}) {
  const say = useSay(), saving = useSaving();
  return <div className="card notice">
    <p>{say(rate.currency === GOLD ? 'priceDeleted' : 'rateDeleted')}</p>
    {!saving.problem && <Undo busy={saving.busy} act={() => void saving.save({operation: 'rate.restore', data: {rateId: rate.rateId}, expectedVersion: rate.version}, () => leaveControl(restored))}/>}
    <Trouble saving={saving}/>
  </div>;
}

/** The baht side as typed: usable when it is whole baht and more than none. */
const wholeBaht = ({units}: Amount): number | null => units && units % SATANG === 0 ? units : null;
type Draft = {currency: string; rateOn: string; foreign: number | null; baht: Amount};
/** The one thing to say about a rate that is being typed: what is wrong with it, what it replaces, or that it looks odd. */
function useDraftNote(rates: readonly Rate[]): (draft: Draft, editing?: Rate) => ReactNode {
  const {language} = useLanguage(), say = useSay(), sayParts = useSayParts();
  return ({currency, rateOn, foreign, baht}, editing) => {
    if (baht.units !== null && baht.units % SATANG) return currency === GOLD ? say('priceWhole') : say('rateWhole', {code: currency});
    const about = (word: 'rateReplaces' | 'rateOdd', rate: Rate) => sayParts(word, {rate: <RateText rate={rate}/>, date: dayText(rate.rateOn, language)});
    const existing = editing ? undefined : rateOfDay(rates, currency, rateOn);
    if (existing) return about('rateReplaces', existing);
    const bahtAmount = wholeBaht(baht), far = foreign && bahtAmount && dayFits(rateOn) ? farFrom(rates, {currency, rateOn, currencyAmount: foreign, bahtAmount}, editing?.rateId) : null;
    return far && about('rateOdd', far);
  };
}
/** Saves a rate for a day. A day has one, so a rate that is there already is changed instead. */
function savingRate(rates: readonly Rate[], {currency, rateOn, foreign, baht}: Draft, newId: string): Change | null {
  const bahtAmount = wholeBaht(baht), existing = rateOfDay(rates, currency, rateOn);
  if (!foreign || !bahtAmount) return null;
  return existing ? {operation: 'rate.update', data: {rateId: existing.rateId, currencyAmount: foreign, bahtAmount}, expectedVersion: existing.version}
    : {operation: 'rate.create', data: {rateId: newId, currency, rateOn, currencyAmount: foreign, bahtAmount}};
}
/** Someone else saved one for the same day: it is loaded, so that it can be seen and used. */
function useTaken(saving: Saving) {
  const {rates: {load}} = useSession(), taken = saving.problem?.code === 'rate_exists', latest = useRef(load);
  latest.current = load;
  useEffect(() => {if (taken) void latest.current()}, [taken]);
}

type RateSheetProps = {rate: Rate | null; currency?: string; close: () => void; saved: (rate: Rate) => void; deleted?: (rate: Rate) => void};
export function RateSheet({rate, currency: asked, close, saved, deleted}: RateSheetProps) {
  const {language, t} = useLanguage(), say = useSay(), {currencies, user, rates: {list}} = useSession(), rates = list ?? [], {exponent, toField, rateSide} = useLedger();
  const [base, setBase] = useState(rate), [newId] = useState(() => crypto.randomUUID());
  const foreignField = (units: number, code: string): Amount => ({...toField(units, code), text: rateSide(units, code).text.replace(` ${code}`, '')});
  const start = (from: Rate | null) => {
    const currency = from?.currency ?? asked ?? (user.defaultCurrency !== BAHT ? user.defaultCurrency : byCurrency(rates).find(([{currency}]) => currency !== GOLD)?.[0].currency ?? 'USD');
    return {currency, foreign: foreignField(from?.currencyAmount ?? usualAmount(rates, currency, exponent(currency)), currency), baht: from ? toField(from.bahtAmount, BAHT) : NO_AMOUNT, date: from?.rateOn ?? localDay()};
  };
  const [first, setFirst] = useState(() => start(base)), [values, setValues] = useState(first), [typedForeign, setTypedForeign] = useState(false);
  const saving = useSaving(), {problem} = saving, note = useDraftNote(rates);
  useTaken(saving);
  // A new rate is never in the way of a change made elsewhere: what it would replace is shown, and Save goes by that.
  const settled = !saving.pending && !(base && problem?.code === 'version_conflict'), changed = JSON.stringify(values) !== JSON.stringify(first);
  const change = (part: Partial<typeof values>) => {if (!saving.pending) {setValues(known => ({...known, ...part})); if (settled) saving.clear()}};
  const {currency, foreign, baht, date} = values, bahtAmount = wholeBaht(baht), draft: Draft = {currency, rateOn: date, foreign: foreign.units, baht};
  const chooseCurrency = (code: string) => change({currency: code, ...(!typedForeign && {foreign: foreignField(usualAmount(rates, code, exponent(code)), code)})});
  const submit = () => {
    if (base && !changed) return close();
    const save = base ? foreign.units && bahtAmount ? {operation: 'rate.update', data: {rateId: base.rateId, currencyAmount: foreign.units, bahtAmount}, expectedVersion: base.version} : null : savingRate(rates, draft, newId);
    if (save) void saving.save(save, record => {close(); saved(record as Rate)});
  };
  const latest = () => {const now = problem?.current as Rate | undefined; if (now) {const next = start(now); setBase(now); setFirst(next); setValues(next)}};
  const gone = base !== null && problem !== null && isDeleted(problem), gold = currency === GOLD, ready = Boolean(foreign.units && bahtAmount && dayFits(date)), open = ready && settled || saving.busy, explained = note(draft, base ?? undefined);
  return <Sheet shared title={say(gold ? base ? 'editPrice' : 'addPrice' : base ? 'editRate' : 'addRate')} action={gone ? null : t('Save', 'บันทึก')} ready={open} busy={saving.busy} changed={changed && !saving.pending} close={close} submit={submit}>
    <Trouble saving={saving} loadLatest={base ? latest : undefined}/>
    <Group note={<>{gold ? <span>{say('goldPer')}</span> : base && <span>{say('rateFixed')}</span>}<span role="status">{explained}</span></>}>
      {gold ? null : base ? <div className="row"><span className="row-text">{say('rateCurrency')}</span><span className="row-value">{currency}</span></div>
        : <SelectField label={say('rateCurrency')} value={currency} options={currencies.filter(item => item.code !== BAHT).map(item => [item.code, `${item.code} · ${language === 'th' ? item.nameTh : item.nameEn}`])} change={chooseCurrency}/>}
      {!gold && <AmountField label={say('rateForeign', {code: currency})} value={foreign} currency={currency} exponent={exponent(currency)} change={value => {setTypedForeign(true); change({foreign: value})}}/>}
      <AmountField label={say(gold ? 'pricePerBaht' : 'rateBaht')} value={baht} currency={BAHT} exponent={exponent(BAHT)} whole first={!base} change={value => change({baht: value})}/>
      {base ? <div className="row"><span className="row-text">{say('date')}</span><span className="row-value">{dayText(date, language)}</span></div> : <DayField label={say('date')} value={date} change={value => change({date: value})}/>}
    </Group>
    {base && !gone && deleted && <Group><button className="row row-action row-destructive" type="button" disabled={!settled || saving.busy} onClick={() => void saving.save({operation: 'rate.remove', data: {rateId: base.rateId}, expectedVersion: base.version}, record => {close(); deleted(record as Rate)})}>{say(gold ? 'deletePrice' : 'deleteRate')}</button></Group>}
  </Sheet>;
}

/** `rateId` is the one this rate will have, by which it is known again whatever became of the answer. */
type InlineRateProps = {currency: string; day: string; rateId: string; value: Amount; change: (value: Amount) => void};
/**
 * One field to add a rate from within another sheet. It saves by itself; that sheet's Save has nothing to do with it. The
 * sheet takes it away once there is a rate for the day, saved here or by someone else, and says which.
 */
export function InlineRate({currency, day, rateId, value, change}: InlineRateProps) {
  const say = useSay(), {rates: {list}} = useSession(), rates = list ?? [], {exponent, rateSide} = useLedger(), saving = useSaving(), note = useDraftNote(rates), input = useRef<HTMLDivElement>(null);
  const foreign = usualAmount(rates, currency, exponent(currency)), draft: Draft = {currency, rateOn: day, foreign, baht: value};
  useTaken(saving);
  useEffect(() => {input.current?.querySelector('input')?.focus()}, []);
  const save = () => {
    const change = savingRate(rates, draft, rateId);
    if (change && !saving.pending) void saving.save(change);
  };
  return <div className="rate-inline" ref={input}>
    <AmountField label={say('rateEquals', {foreign: rateSide(foreign, currency).text})} value={value} currency={BAHT} exponent={exponent(BAHT)} whole enter={save} change={next => {if (!saving.pending) {change(next); saving.clear()}}}/>
    <p className="note"><span>{say('rateForAll')}</span><span role="status">{note(draft)}</span></p>
    <Trouble saving={saving}/>
    <button className="secondary-button" type="button" disabled={!wholeBaht(value) || Boolean(saving.pending && !saving.busy)} aria-busy={saving.busy} onClick={save}>{say('saveRate')}</button>
  </div>;
}
