import {type ChangeEvent, useState} from 'react';
import type {Account, Rate, Work, Works} from './api.ts';
import {BAHT} from './amount.ts';
import {startAccount} from './choices.ts';
import {Sheet} from './dialogs.tsx';
import {DayField, dayFits, Group, SelectField, Trouble} from './fields.tsx';
import {useFinding} from './finding.ts';
import {forMoney} from './gold.ts';
import {Icon} from './Icon.tsx';
import {type AllTicks, MOST, paidTogether, paymentFor, ratesFor, type Sum, unpaidSum} from './income.ts';
import {useLanguage} from './language.tsx';
import {Figure} from './Month.tsx';
import {categoryName, dayText, Spoken, useLedger} from './money.tsx';
import {lastWorkDay, workDay} from './months.ts';
import {isOnline, rateOfDay} from './rates.ts';
import {useSaving, useSession} from './session.tsx';
import {useSay} from './wording.ts';

/* Money for work can come in one sum for several entries. They are ticked in the list, and marked as paid together. */

/** Which entries are ticked. One that is not unpaid any more is not ticked either, and is not again when it comes back. */
export function useTicks(unpaid: readonly Work[] | undefined): {ticked: Work[]; full: boolean; tick: (workId: string, on: boolean) => void; /** These and no others. */ set: (workIds: string[]) => void; clear: () => void} {
  const [ids, setIds] = useState<readonly string[]>([]), left = unpaid ? ids.filter(id => unpaid.some(({workId}) => workId === id)) : ids;
  if (left.length < ids.length) setIds(left);
  return {
    ticked: unpaid?.filter(({workId}) => left.includes(workId)) ?? [], full: left.length >= MOST,
    tick: (workId, on) => setIds(known => on ? [...known, workId] : known.filter(id => id !== workId)), set: setIds, clear: () => setIds([]),
  };
}
export function Tick({work, on, disabled, change}: {work: Work; on: boolean; disabled: boolean; change: (on: boolean, row: Element | null) => void}) {
  const {language} = useLanguage(), {categories, spoken} = useLedger(), category = categories.find(item => item.categoryId === work.categoryId);
  return <label className="tick"><input type="checkbox" checked={on} disabled={disabled} aria-label={[category && categoryName(category, language), dayText(work.workedOn, language), spoken(work.originalAmount, work.originalCurrency)].filter(Boolean).join(', ')} onChange={(event: ChangeEvent<HTMLInputElement>) => change(event.target.checked, event.target.closest('li'))}/><Icon name="check"/></label>;
}
/** One box for all of them, above those of the rows. */
export function TickAll({all: {state, next}, disabled, set}: {all: AllTicks; disabled: boolean; set: (workIds: string[]) => void}) {
  const say = useSay(), some = state === 'some';
  // The browser says itself that it is mixed, and forgets that with each tap.
  return <label className="tick-all"><span className="tick"><input type="checkbox" checked={state === 'all'} disabled={disabled} ref={node => {if (node) node.indeterminate = some}} onChange={() => set(next)}/><Icon name={some ? 'minus' : 'check'}/></span><span>{say('selectAll')}</span></label>;
}
/**
 * What is ticked comes to, beside the sum of everything. The place for it is always there (`data-` in style.css), as large as
 * for all of them, so the rows stay where they are when the first one is ticked.
 */
export function Subtotal({sum: {baht: units, unknown}, count, all}: {sum: Sum; count: number; all: {sum: Sum; count: number}}) {
  const say = useSay(), {baht} = useLedger(), most = all.sum.unknown < all.count ? baht(all.sum.baht).text : '';
  const lines = (count: number, unknown: number) => [say('ticked', {count: String(count)}), ...(unknown ? [say('tickedUnknown', {count: String(unknown)})] : [])], kept = lines(all.count, all.sum.unknown);
  return <div className="subtotal" role="status" data-sum={most} data-lines={kept.join('\n')} data-line={kept.join(' · ')}>
    {count > 0 && <>{unknown < count && <Figure {...baht(units)}/>}<small>{lines(count, unknown).map(line => <span key={line}>{line}</span>)}</small></>}
  </div>;
}

const ROW_GAP = 8;
/**
 * The row that was just ticked, where the button came to lie over it: the page scrolls just so far that all of the row is above
 * the button. Any other row stays where it is.
 */
export function uncover(row: Element | null) {
  const button = document.querySelector('.pay-ticked button'), main = document.querySelector('main');
  if (!row || !button || !main) return;
  const hidden = row.getBoundingClientRect().bottom - button.getBoundingClientRect().top;
  if (hidden <= 0) return;
  (getComputedStyle(main).overflowY === 'auto' ? main : document.documentElement).scrollBy({top: Math.ceil(hidden + ROW_GAP), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'});
}

/** The accounts that money can come into, the one used last first, and the one to start with: without a default, the one that all are for. */
const openOf = (accounts: readonly Account[]) => forMoney(accounts).filter(item => !item.archivedAt).sort((a, b) => (b.lastUsedAt ?? '').localeCompare(a.lastUsedAt ?? '') || a.name.localeCompare(b.name));
function firstOf(works: readonly Work[], open: readonly Account[], defaultAccountId: string | null): string {
  const [one, ...more] = new Set(works.map(item => item.accountId));
  return startAccount(open, defaultAccountId ?? undefined, more.length ? null : one);
}
/** Whether this one has to say itself what arrived, because no rate that is here does. */
export function isAlone(work: Work, accounts: readonly Account[], defaultAccountId: string | null, rates: readonly Rate[]): boolean {
  const open = openOf(accounts), account = open.find(item => item.accountId === firstOf([work], open, defaultAccountId));
  return account !== undefined && paymentFor(work, account.currency, rates, workDay()) === null;
}

type PaySheetProps = {/** As they were when it opened. */ works: Work[]; /** Those that are still ticked, as they are now. */ latest: Work[]; close: () => void; paid: (works: Work[]) => void};
/** One day and one account for all of them. What arrives for each is what its own form would suggest. */
export function PaySheet({works: opened, latest, close, paid}: PaySheetProps) {
  const {t} = useLanguage(), say = useSay(), {rates: {list}} = useSession(), {accounts, accountOf, baht, exact, defaultAccountId} = useLedger(), [works, setWorks] = useState(opened), saving = useSaving(), {problem} = saving;
  // In the order they had when this opened.
  const [open] = useState(() => openOf(accounts)), [first] = useState(() => ({paidOn: workDay(), accountId: firstOf(opened, open, defaultAccountId)})), [values, setValues] = useState(first);
  const conflict = problem?.current !== undefined, settled = !saving.pending && !conflict, change = (part: Partial<typeof first>) => {if (!saving.pending) {setValues(known => ({...known, ...part})); if (settled) saving.clear()}};
  const {paidOn, accountId} = values, last = lastWorkDay(), fits = dayFits(paidOn, last), own = accountOf(accountId)?.currency, rates = list ?? [];
  const finding = useFinding(paidOn, fits && own ? [...new Set(works.flatMap(work => ratesFor(work, own)))].filter(code => isOnline(code) && !rateOfDay(rates, code, paidOn)) : []);
  // What cannot be worked out is said the same way as in the list.
  const known = own && fits && !finding ? paidTogether(works, own, rates, paidOn) : null, payments = known?.payments ?? null, about = unpaidSum(works, rates), sum = payments ? payments.reduce((all, {bahtAmount}) => all + bahtAmount, 0) : about.unknown < works.length ? about.baht : null;
  const title = works.length > 1 ? say('payMany', {count: String(works.length)}) : say('markPaid');
  const submit = () => {if (payments) void saving.save({operation: 'work.pay_all', data: {paidOn, accountId, works: payments}}, record => paid((record as Works).works))};
  /** Those that are still to be paid. The rest was paid or deleted meanwhile. */
  const load = () => {if (latest.length) setWorks(latest); else close()};
  return <Sheet title={title} action={t('Save', 'บันทึก')} ready={(payments !== null && settled) || saving.busy} busy={saving.busy} changed={JSON.stringify(values) !== JSON.stringify(first) && !saving.pending} close={close} submit={submit}>
    <Trouble saving={saving} many={works.length > 1} loadLatest={load}/>
    <Group note={finding ? say('gettingRate') : undefined}>
      <div className="row fact"><span className="row-text">{say('amount')}</span><span className="row-value figure">{sum !== null && <Spoken {...baht(sum)}/>}</span></div>
      {payments && own && own !== BAHT && <div className="row fact"><span className="row-text">{say('paidInto', {account: accountOf(accountId)?.name ?? ''})}</span><span className="row-value figure">{exact(payments.reduce((all, {accountAmount}) => all + accountAmount, 0), own)}</span></div>}
      {known && known.without > 0 && <p className="row row-error" role="alert">{say(works.length === 1 ? 'noRateHere' : known.without > 1 ? 'noRateMany' : 'noRateOne', {currency: known.lacking.join(', ')})}</p>}
    </Group>
    <Group>
      <SelectField label={say('account')} value={accountId} placeholder={say('choose')} options={open.map(item => [item.accountId, `${item.name} · ${item.currency}`])} change={id => change({accountId: id})}/>
      <DayField label={say('paidOn')} value={paidOn} last={last} change={day => change({paidOn: day})}/>
    </Group>
  </Sheet>;
}
