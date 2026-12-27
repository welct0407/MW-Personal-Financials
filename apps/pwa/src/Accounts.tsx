import {type ReactNode, useContext, useState} from 'react';
import {ACCOUNT_TYPES, type Account, type Command, type OtherAccount, type Person, Problem} from './api.ts';
import {AccountLinks, BalanceCard, TYPES} from './AccountList.tsx';
import {type Amount, BAHT, NO_AMOUNT, settleAmount, shownUnits} from './amount.ts';
import {ArchivedGroup, archiving} from './archive.tsx';
import {type Sign, SignChoice, signOf, withSign} from './BalanceSheet.tsx';
import {ActionSheet, Sheet} from './dialogs.tsx';
import {AmountField, DayField, dayFits, Group, SelectField, Shut, SwitchRow, TextField, Trouble} from './fields.tsx';
import {type Open, OwnTransactions} from './Transactions.tsx';
import {useLanguage} from './language.tsx';
import {isDebt, marks, useLedger} from './money.tsx';
import {OfflineContext} from './offline.tsx';
import {localDay} from './months.ts';
import {isOld} from './rates.ts';
import {problemText, useSaving, useSession, useTo} from './session.tsx';
import {cleanName} from './typed.ts';
import {useSay} from './wording.ts';

/** The person's own accounts. A row opens the account. */
export function Accounts({open, tell}: {open: Open; tell: (text: string) => void}) {
  const {t} = useLanguage(), say = useSay(), to = useTo(), {balance, defaultAccountId} = useLedger();
  const {accounts, send, other} = useSession();
  const [showArchived, setShowArchived] = useState(false);
  const live = accounts.filter(account => !account.archivedAt), old = accounts.filter(account => account.archivedAt);
  return <>
    {!live.length && <div className="card empty-state">
      <h2>{t('No Accounts', 'ยังไม่มีบัญชี')}</h2>
      <p>{other ? say('viewNoAccounts', {name: other.person.displayName}) : t('Add your bank accounts, cash and cards.', 'เพิ่มบัญชีธนาคาร เงินสด และบัตรของคุณ')}</p>
      {send && <button className="primary-button" type="button" onClick={() => open({sheet: 'account'})}>{t('Add Account', 'เพิ่มบัญชี')}</button>}
    </div>}
    {live.length > 1 && <DefaultAccount accounts={live} tell={tell}/>}
    <AccountLinks accounts={live} address={to('account')} marked={live.length > 1 ? defaultAccountId : null}/>
    {old.length > 0 && <Group><SwitchRow label={t('Show Archived', 'แสดงบัญชีที่เก็บถาวร')} on={showArchived} change={setShowArchived}/></Group>}
    {showArchived && old.length > 0 && <ArchivedGroup items={old} text={account => ({name: account.name, detail: <span className="figure">{[balance(account).text, balance(account).word].filter(Boolean).join(' · ')}</span>})}/>}
  </>;
}

/** Where new entries start. It is saved at once, and what is saved shows again when that fails. Without a connection, or for reading, it is a plain fact. */
function DefaultAccount({accounts, tell}: {accounts: Account[]; tell: (text: string) => void}) {
  const say = useSay(), {user, send} = useSession(), {defaultAccountId} = useLedger(), offline = useContext(OfflineContext), saving = useSaving(), {pending, busy, problem} = saving, saved = defaultAccountId ?? '';
  const nameOf = (id: string) => accounts.find(item => item.accountId === id)?.name ?? say('noDefault'), value = busy && pending ? String(pending.data.defaultAccountId ?? '') : saved;
  const choose = (id: string) => void saving.save({operation: 'settings.update', data: {defaultAccountId: id || null}, expectedVersion: user.version}, () => tell(id ? say('defaultSaved', {account: nameOf(id)}) : say('defaultRemoved')));
  if (!send || (offline && !pending && !problem)) return <Group><Shut label={say('defaultAccount')} value={nameOf(saved)}/></Group>;
  return <>
    {problem && <div className="card"><Trouble saving={saving} loadLatest={() => {}}/></div>}
    <Group note={say(value ? 'defaultNote' : 'noDefaultNote')}>
      <SelectField label={say('defaultAccount')} value={value} disabled={Boolean(pending) && !busy} options={[['', say('noDefault')], ...[...accounts].sort((a, b) => a.name.localeCompare(b.name)).map(item => [item.accountId, item.name] as const)]} change={id => {if (!pending && id !== saved) choose(id)}}/>
    </Group>
  </>;
}
/** One account: its balance, what can be done about that, and what went in and out. */
export function AccountDetail({account, open}: {account: Account; open: Open}) {
  const say = useSay(), {send} = useSession(), {currency, rateOn} = account, needsRate = rateOn === null ? currency !== BAHT : rateOn !== undefined && isOld(rateOn, localDay());
  return <>
    <BalanceCard account={account}/>
    {send && <Group>
      {!account.hasOpening && <button className="row row-action" type="button" onClick={() => open({sheet: 'balance', mode: 'opening', account})}>{say('setOpening')}</button>}
      <button className="row row-action" type="button" onClick={() => open({sheet: 'balance', mode: 'correction', account})}>{say('correctBalance')}</button>
      {needsRate && <button className="row row-action" type="button" onClick={() => open({sheet: 'rate', currency})}>{say('addRateToday')}</button>}
    </Group>}
    <OwnTransactions key={account.accountId} filter={{accountId: account.accountId}} inAccount={account.accountId} open={open} empty={<div className="card empty-state"><h2>{say('none')}</h2></div>}/>
  </>;
}

/** What became of the opening balance of a new account. A command that got no answer can be sent once more. */
export type Opened = {accountId: string; amount: number; currency: string; saved: boolean; command: Command | null};
type AccountSheetProps = {
  account: OtherAccount | null;
  /** The person whose accounts a super user manages. Nothing about balances then: only the person sees those. */
  owner?: Person; hint?: ReactNode; close: () => void; archived: (account: Account) => void; opened?: (opening: Opened) => void;
};
export function AccountSheet({account, owner, hint, close, archived, opened}: AccountSheetProps) {
  const {language, t} = useLanguage(), say = useSay(), {balance, exponent, accountOf} = useLedger();
  const {currencies, user, send} = useSession();
  const [asking, setAsking] = useState(false), [opening, setOpening] = useState<{amount: Amount; sign: Sign | null; date: string}>({amount: NO_AMOUNT, sign: null, date: localDay()}), [sendingOpening, setSendingOpening] = useState(false);
  // `base` is what the person is changing. It moves to a later version only when they ask for it, so nothing typed is lost.
  const [base, setBase] = useState(account), [newId] = useState(() => crypto.randomUUID());
  const start = (from: OtherAccount | null) => ({name: from?.name ?? '', accountType: from?.accountType ?? 'bank' as Account['accountType'], currency: from?.currency ?? user.defaultCurrency});
  const [values, setValues] = useState(() => start(base));
  const saving = useSaving(), {problem} = saving;
  const settled = !saving.pending && problem?.code !== 'version_conflict', busy = saving.busy || sendingOpening;
  const change = (part: Partial<typeof values>) => {if (!saving.pending) {setValues({...values, ...part}); if (settled) saving.clear()}};
  const changeOpening = (part: Partial<typeof opening>) => {if (!saving.pending) {setOpening({...opening, ...part}); if (settled) saving.clear()}};
  const openingUnits = opening.amount.units ?? 0, openingFits = !opening.amount.problem && (!openingUnits || dayFits(opening.date));
  const name = cleanName(values.name), changed = opening.amount.text !== '' || JSON.stringify({...values, name}) !== JSON.stringify(start(base));
  const nameProblem = problem?.field === 'name' ? problem : null;
  const submit = () => {
    if (base && !changed) return close();
    const {accountType, currency} = values;
    void saving.save(base ? {operation: 'account.update', data: {accountId: base.accountId, name, accountType}, expectedVersion: base.version}
      : {operation: 'account.create', data: {accountId: newId, name, accountType, currency, ...(owner && {ownerUserId: owner.userId})}}, () => {if (openingUnits && opened) void saveOpening(opened); else close()});
  };
  /** The account is there. Whatever happens to its opening balance, that stays, so the sheet closes. */
  const saveOpening = async (tell: (opening: Opened) => void) => {
    const amount = withSign(openingUnits, signOf(opening.sign, values)), command = {requestId: crypto.randomUUID(), operation: 'transaction.create', data: {transactionId: crypto.randomUUID(), kind: 'opening', occurredOn: opening.date, accountId: newId, note: null, accountAmount: amount}};
    const result = {accountId: newId, amount: openingUnits, currency: values.currency};
    setSendingOpening(true);
    const failed = await send?.(command).then(() => null, error => error instanceof Problem ? error : new Problem(0, 'no_answer'));
    close();
    tell({...result, saved: !failed, command: failed?.unknown ? command : null});
  };
  const latest = () => {
    const now = problem?.current as Account | undefined;
    if (!now) return;
    if (now.archivedAt) {archived(now); close(); return;}
    setBase(now);
    setValues(start(now));
  };
  const archive = () => {if (base) void saving.save(archiving(base), record => {close(); archived(record as Account)})};
  // An account that shows 0 is not asked about. Someone else's is asked about whatever its balance is, because the balance is not for a super user to know here.
  const own = base && !owner ? accountOf(base.accountId) : undefined, held = own ? shownUnits(own.balance ?? 0, own.currency) : 0;
  const question = base && (owner ? say('archiveTheirs', {name: owner.displayName, account: base.name}) : own && held ? say(isDebt(own) && held < 0 ? 'archiveWithDebt' : 'archiveWithBalance', {account: own.name, amount: balance(own).text}) : null);
  return <><Sheet title={base ? t('Edit Account', 'แก้ไขบัญชี') : owner ? say('addAccountFor', {name: owner.displayName}) : t('Add Account', 'เพิ่มบัญชี')} action={t('Save', 'บันทึก')} ready={name !== '' && openingFits && settled || busy} busy={busy} changed={changed && !saving.pending} close={close} submit={submit}>
    {!nameProblem && <Trouble saving={saving} loadLatest={latest}/>}
    {hint && <p className="note note-above">{hint}</p>}
    <Group note={base && say('currencyFixed')}>
      <TextField label={t('Name', 'ชื่อ')} value={values.name} maxLength={60} first={!base} error={nameProblem && problemText(nameProblem, t)} change={value => change({name: value})}/>
      <SelectField label={t('Type', 'ประเภท')} value={values.accountType} options={ACCOUNT_TYPES.map(type => [type, t(...TYPES[type])])} change={value => change({accountType: value as Account['accountType']})}/>
      {base ? <div className="row"><span className="row-text">{t('Currency', 'สกุลเงิน')}</span><span className="row-value">{base.currency}</span></div>
        : <SelectField label={t('Currency', 'สกุลเงิน')} value={values.currency} options={currencies.map(item => [item.code, `${item.code} · ${language === 'th' ? item.nameTh : item.nameEn}`])} change={value => {change({currency: value}); if (!saving.pending) setOpening({...opening, amount: settleAmount(opening.amount, exponent(value), marks)})}}/>}
    </Group>
    {!base && opened && <Group note={openingUnits ? say('openingNote') : undefined}>
      <AmountField label={say('opening')} value={opening.amount} currency={values.currency} exponent={exponent(values.currency)} placeholder={say('optional')} change={value => changeOpening({amount: value})}/>
      {openingUnits > 0 && <DayField label={say('asOf')} value={opening.date} change={value => changeOpening({date: value})}/>}
    </Group>}
    {!base && opened && openingUnits > 0 && <SignChoice accountType={values.accountType} sign={opening.sign} change={value => changeOpening({sign: value})}/>}
    {base && <Group><button className="row row-action" type="button" disabled={!settled || busy} onClick={() => question ? setAsking(true) : archive()}>{t('Archive Account', 'เก็บบัญชีถาวร')}</button></Group>}
  </Sheet>
  {asking && question && <ActionSheet title={question} action={say('archive')} cancel={say('cancel')} close={() => setAsking(false)} choose={archive}/>}</>;
}
