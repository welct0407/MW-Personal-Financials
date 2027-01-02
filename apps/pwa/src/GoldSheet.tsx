import {type CSSProperties, useEffect, useId, useRef, useState} from 'react';
import {type Amount, BAHT, GOLD, NO_AMOUNT, shownUnits} from './amount.ts';
import type {Account, Change, Transaction} from './api.ts';
import {DeleteQuestion, DeleteRow, deleting} from './BalanceSheet.tsx';
import {startAccount} from './choices.ts';
import {Sheet} from './dialogs.tsx';
import {AmountField, AmountInput, DayField, dayFits, Group, NoteField, SelectField, Trouble, useAmountProblem} from './fields.tsx';
import {type Deal, dealOf, type Held, priceFor, shareOf, totalFor} from './gold.ts';
import {useLanguage} from './language.tsx';
import {dayText, Spoken, useLedger} from './money.tsx';
import {localDay} from './months.ts';
import {isDeleted, problemText, useSaving, useSession} from './session.tsx';
import {cleanNote} from './typed.ts';
import {useSay, type Word} from './wording.ts';

const TITLES: Record<Deal['mode'], [add: Word, edit: Word, total: Word, ask: Word]> = {
  buy: ['buyGold', 'editBuy', 'totalPaid', 'askBuy'], sell: ['sellGold', 'editSell', 'totalReceived', 'askSell'], own: ['goldOwned', 'goldOwned', 'totalPaid', 'askBuy'],
};
/** The price and the total are null while the app fills them in. */
type Values = {weight: Amount; price: Amount | null; total: Amount | null; moneyId: string; date: string; note: string};

/** How long the price is waited for before the last one that is known is filled in. */
const WAIT_MS = 5_000;
/** Asks for the latest price, once. True while that is under way. */
function useAsking(wanted: boolean): boolean {
  const {findGold} = useSession(), ask = useRef(findGold), [asking, setAsking] = useState(wanted && findGold !== null);
  useEffect(() => {
    if (!wanted || !ask.current) return;
    const done = () => setAsking(false), late = setTimeout(done, WAIT_MS);
    void ask.current().finally(done);
    return () => clearTimeout(late);
  }, [wanted]);
  return asking;
}
/** What is held just before this sale, and what that had cost. Undefined while it is asked for, and null when that failed: then only the API knows whether there is enough. */
function useHeld(accountId: string, on: string | null, except?: string): Held | null | undefined {
  const {read} = useSession(), ask = useRef(read), [known, setKnown] = useState<{key: string; held: Held | null} | null>(null), key = on && new URLSearchParams({accountId, on, ...(except && {except})}).toString();
  ask.current = read;
  useEffect(() => {
    if (!key) return;
    let over = false;
    const take = (held: Held | null) => {if (!over) setKnown({key, held})};
    ask.current<Held>(`/api/gold-cost?${key}`).then(({weight, cost}) => take({weight, cost}), () => take(null));
    return () => {over = true};
  }, [key]);
  return known?.key === key ? known?.held : undefined;
}

type GoldSheetProps = {mode: Deal['mode']; /** The one that holds the gold. */ account: Account; transaction?: Transaction; close: () => void; saved: (record: Transaction) => void; deleted: (record: Transaction) => void};
/** Gold is bought or sold, or was there already. Each is one record, as a transfer is, with the price it was bought or sold for. */
export function GoldSheet({mode, account: {accountId: goldId}, transaction, close, saved, deleted}: GoldSheetProps) {
  const {language, t} = useLanguage(), say = useSay(), {accounts, accountOf, baht, spoken, toField, history, defaultAccountId, rates} = useLedger(), [addTitle, editTitle, totalWord, askWord] = TITLES[mode];
  const weightId = useId(), unitId = useId(), amountProblem = useAmountProblem();
  const [base, setBase] = useState(transaction ?? null), [newId] = useState(() => crypto.randomUUID()), [deletes, setDeletes] = useState(false);
  // Those used last come first, in the order they had when the sheet opened.
  const [ordered] = useState(() => accounts.filter(({currency, archivedAt}) => currency === BAHT && !archivedAt).sort((a, b) => (b.lastUsedAt ?? '').localeCompare(a.lastUsedAt ?? '') || a.name.localeCompare(b.name)));
  const start = (from: Transaction | null): Values => {
    const deal = from && dealOf(from, accountOf);
    if (!from || !deal) return {weight: NO_AMOUNT, price: null, total: null, moneyId: startAccount(ordered, undefined, defaultAccountId), date: localDay(), note: ''};
    const price = from.goldPrice ?? null;
    return {weight: toField(deal.weight, GOLD), price: price === null ? null : toField(price, BAHT), total: price !== null && totalFor(deal.weight, price) === deal.money ? null : toField(deal.money, BAHT), moneyId: deal.moneyId ?? '', date: from.occurredOn, note: from.note ?? ''};
  };
  const [first, setFirst] = useState(() => start(base)), [values, setValues] = useState(first), {weight, date, moneyId} = values;
  const saving = useSaving(), {problem} = saving, conflict = problem?.current as Transaction | undefined, settled = !saving.pending && !conflict, noteProblem = problem?.field === 'note' ? problemText(problem, t) : null;
  const change = (part: Partial<Values>) => {if (!saving.pending) {setValues(known => ({...known, ...part})); if (settled) saving.clear()}};

  const today = localDay(), fits = dayFits(date), asking = useAsking(!base && mode !== 'own'), known = mode === 'own' || !fits ? null : priceFor(rates ?? [], date, mode);
  // Today's price is on its way, so the one of another day is not filled in before it.
  const found = known && !(asking && date === today && known.rate.rateOn !== today) ? known : null;
  const price = values.price ?? (found ? toField(found.amount, BAHT) : NO_AMOUNT), worked = weight.units && price.units ? totalFor(weight.units, price.units) : null;
  const total = values.total ?? (mode !== 'own' && worked !== null ? toField(worked, BAHT) : NO_AMOUNT);
  const held = useHeld(goldId, mode === 'sell' && fits ? date : null, base?.transactionId), short = Boolean(held && weight.units && weight.units > held.weight);
  const share = held && weight.units && !short ? shareOf(held, weight.units) : null, profit = share !== null && total.units !== null ? total.units - share : null;
  // All three are shown in whole baht, and still what was received less the cost is the profit.
  const cost = profit !== null && total.units !== null ? shownUnits(total.units, BAHT) - shownUnits(profit, BAHT) : share;

  const changed = JSON.stringify(values) !== JSON.stringify(first), stored = accountOf(moneyId), choices = stored && !ordered.some(item => item.accountId === moneyId) ? [...ordered, stored] : ordered;
  const ready = Boolean(weight.units && fits && !short && (mode === 'own' ? total.units !== null : price.units && total.units && moneyId));
  const submit = () => {
    if (base && !changed) return close();
    if (!weight.units || total.units === null) return;
    const shared = {transactionId: base?.transactionId ?? newId, occurredOn: date, note: cleanNote(values.note) || null};
    const details = mode === 'own' ? {...shared, accountId: goldId, accountAmount: weight.units, bahtAmount: total.units}
      : {...shared, isEstimate: false, goldPrice: price.units, ...(mode === 'buy' ? {accountId: moneyId, toAccountId: goldId, accountAmount: total.units, toAmount: weight.units} : {accountId: goldId, toAccountId: moneyId, accountAmount: weight.units, toAmount: total.units})};
    const save: Change = base ? {operation: 'transaction.update', data: details, expectedVersion: base.version} : {operation: 'transaction.create', data: {...details, kind: mode === 'own' ? 'opening' : 'transfer'}};
    void saving.save(save, record => {close(); saved(record as Transaction)});
  };
  const latest = () => {if (conflict) {const next = start(conflict); setBase(conflict); setFirst(next); setValues(next)}};
  /** Deleted on another device: nothing is left to save or delete here. */
  const gone = problem !== null && isDeleted(problem), changes = base && history(base), wrong = amountProblem(weight) ?? (short ? say('notEnoughGold') : null);
  const note = values.price || !found ? undefined : found.rate.rateOn === today && date === today ? mode === 'buy' ? say('priceToday') : undefined : say('priceOfDay', {date: dayText(found.rate.rateOn, language)});
  return <><Sheet title={say(base ? editTitle : addTitle)} action={gone ? null : t('Save', 'บันทึก')} spoken={weight.units ? say('saveAmount', {amount: spoken(weight.units, GOLD)}) : undefined} ready={ready && settled || saving.busy} busy={saving.busy} changed={changed && !saving.pending} close={close} submit={submit}>
    {!noteProblem && <Trouble saving={saving} loadLatest={latest}/>}
    <Group note={note}>
      <div className="amount" style={{'--chars': Math.max(weight.text.length, 1)} as CSSProperties}>
        <label htmlFor={weightId}>{say('weight')}</label>
        <AmountInput id={weightId} value={weight} exponent={3} first={!base} describedBy={wrong ? `${weightId}-error ${unitId}` : unitId} change={value => change({weight: value})}/>
        <span className="amount-currency" id={unitId}>{say('goldUnit')}</span>
        {wrong && <p className="row-error" id={`${weightId}-error`} role="alert">{wrong}</p>}
      </div>
      {mode !== 'own' && <AmountField label={say('pricePerBaht')} value={price} currency={BAHT} exponent={2} emptied={() => {if (values.price && !base) change({price: null})}} change={value => change({price: value})}/>}
      <AmountField label={say(totalWord)} value={total} currency={BAHT} exponent={2} emptied={() => {if (values.total && mode !== 'own') change({total: null})}} change={value => change({total: value})}/>
    </Group>
    {mode === 'sell' && <Group>
      <div className="row fact"><span className="row-text">{say('cost')}</span><span className="row-value figure">{cost !== null && <Spoken text={baht(cost).text} spoken={baht(cost).spoken}/>}</span></div>
      <div className="row fact"><span className="row-text">{say(profit !== null && profit < 0 ? 'loss' : 'profit')}</span><span className="row-value figure">{profit !== null && <b className={profit > 0 ? 'money-in' : profit < 0 ? 'money-out' : undefined}><Spoken text={`${profit > 0 ? '+' : ''}${baht(profit).text}`} spoken={baht(profit).spoken}/></b>}</span></div>
    </Group>}
    <Group>
      {mode !== 'own' && (choices.length ? <SelectField label={say(mode === 'buy' ? 'payFrom' : 'toAccount')} value={moneyId} options={choices.map(item => [item.accountId, `${item.name} · ${item.currency}`])} change={id => change({moneyId: id})}/> : <p className="row">{say('noBahtAccount')}</p>)}
      <DayField label={say('date')} value={date} change={value => change({date: value})}/>
    </Group>
    <Group><NoteField value={values.note} error={noteProblem} change={value => change({note: value})}/></Group>
    {changes && <p className="note history">{changes}</p>}
    {base && !gone && <DeleteRow disabled={!settled || saving.busy} choose={() => setDeletes(true)}/>}
  </Sheet>
  {deletes && base && <DeleteQuestion kind={base.kind} ask={askWord} close={() => setDeletes(false)} choose={() => void saving.save(deleting(base), record => {close(); deleted(record as Transaction)})}/>}</>;
}
