import {type ReactNode, useContext, useId, useRef, useState} from 'react';
import {ACCOUNT_TYPES, type Account, type Command, Problem} from './api.ts';
import {AccountLinks, BalanceCard, TYPES} from './AccountList.tsx';
import {AccountLogo} from './AccountLogo.tsx';
import {type Amount, BAHT, GOLD, NO_AMOUNT, settleAmount, shownUnits} from './amount.ts';
import {ArchivedGroup, archiving} from './archive.tsx';
import {type Sign, SignChoice, signOf, withSign} from './BalanceSheet.tsx';
import {ActionSheet, Sheet} from './dialogs.tsx';
import {AmountField, DayField, dayFits, Group, SelectField, Shut, SwitchRow, TextField, Trouble} from './fields.tsx';
import {forMoney} from './gold.ts';
import {GoldDetail} from './GoldDetail.tsx';
import {type Open, OwnTransactions} from './Transactions.tsx';
import {useLanguage} from './language.tsx';
import {isDebt, marks, useLedger} from './money.tsx';
import {OfflineContext} from './offline.tsx';
import {localDay} from './months.ts';
import {logoFrom} from './picture.ts';
import {isOld, isOnline} from './rates.ts';
import {problemText, useSaving, useSession, useTo} from './session.tsx';
import {cleanName} from './typed.ts';
import {useSay} from './wording.ts';

/** The person's own accounts. A row opens the account. */
export function Accounts({open}: {open: Open}) {
  const {t} = useLanguage(), say = useSay(), to = useTo(), {balance, defaultAccountId} = useLedger();
  const {accounts, send, other, copied} = useSession();
  const [showArchived, setShowArchived] = useState(false);
  const live = accounts.filter(account => !account.archivedAt), old = accounts.filter(account => account.archivedAt);
  return <>
    {!live.length && <div className="card empty-state">
      <h2>{t('No Accounts', 'ยังไม่มีบัญชี')}</h2>
      <p>{other ? say('viewNoAccounts', {name: other.person.displayName}) : t('Add your bank accounts, cash and cards.', 'เพิ่มบัญชีธนาคาร เงินสด และบัตรของคุณ')}</p>
      {send && <button className="primary-button" type="button" disabled={copied !== null} onClick={() => open({sheet: 'account'})}>{t('Add Account', 'เพิ่มบัญชี')}</button>}
    </div>}
    <AccountLinks accounts={live} address={to('account')} marked={forMoney(live).length > 1 ? defaultAccountId : null}/>
    {old.length > 0 && <Group><SwitchRow label={t('Show Archived', 'แสดงบัญชีที่เก็บถาวร')} on={showArchived} change={setShowArchived}/></Group>}
    {showArchived && old.length > 0 && <ArchivedGroup items={old} text={account => ({name: account.name, tile: <AccountLogo account={account}/>, detail: <span className="figure">{[balance(account).text, balance(account).word].filter(Boolean).join(' · ')}</span>})}/>}
  </>;
}

/**
 * Whether new entries start with this account. It is saved at once, and what is saved shows again when that fails. One takes it
 * from the other, and none need have it. Without a connection, or for reading, it is a plain fact.
 */
function DefaultAccount({account: {accountId}}: {account: Account}) {
  const say = useSay(), {user, send, copied} = useSession(), {accountOf, defaultAccountId} = useLedger(), offline = useContext(OfflineContext), saving = useSaving(), {pending, busy, problem} = saving, noteId = useId();
  const chosen = busy && pending ? pending.data.defaultAccountId : defaultAccountId, on = chosen === accountId, now = accountOf(defaultAccountId ?? '');
  const change = (on: boolean) => {if (!pending) void saving.save({operation: 'settings.update', data: {defaultAccountId: on ? accountId : null}, expectedVersion: user.version})};
  if (!send || (offline && !pending && !problem)) return <Group><Shut label={say('defaultAccount')} value={say(on ? 'yes' : 'no')}/></Group>;
  return <>
    {problem && <div className="card"><Trouble saving={saving} loadLatest={() => {}}/></div>}
    <Group noteId={noteId} note={on ? say('defaultNote') : now && now.accountId !== accountId ? say('defaultOther', {account: now.name}) : say('noDefaultNote')}>
      <SwitchRow label={say('defaultAccount')} on={on} disabled={copied !== null || (Boolean(pending) && !busy)} describedBy={noteId} change={change}/>
    </Group>
  </>;
}
export const AccountDetail = (props: {account: Account; open: Open}) => props.account.accountType === 'gold' ? <GoldDetail {...props}/> : <MoneyDetail {...props}/>;
/** One account: its balance, what can be done about that, and what went in and out. */
function MoneyDetail({account, open}: {account: Account; open: Open}) {
  const say = useSay(), {accounts, send, finding, copied} = useSession(), still = copied !== null, {currency, rateOn} = account, needsRate = !(finding && isOnline(currency)) && (rateOn === null ? currency !== BAHT : rateOn !== undefined && isOld(rateOn, localDay()));
  return <>
    <BalanceCard account={account}/>
    {send && <Group>
      {!account.hasOpening && <button className="row row-action" type="button" disabled={still} onClick={() => open({sheet: 'balance', mode: 'opening', account})}>{say('setOpening')}</button>}
      <button className="row row-action" type="button" disabled={still} onClick={() => open({sheet: 'balance', mode: 'correction', account})}>{say('correctBalance')}</button>
      {needsRate && <button className="row row-action" type="button" disabled={still} onClick={() => open({sheet: 'rate', currency})}>{say('addRateToday')}</button>}
    </Group>}
    {/* With one account there is nothing to choose. The two keys differ, because two of the same in one place leave rows behind. */}
    {forMoney(accounts).filter(({archivedAt}) => !archivedAt).length > 1 && <DefaultAccount key={`default ${account.accountId}`} account={account}/>}
    <OwnTransactions key={`list ${account.accountId}`} filter={{accountId: account.accountId}} inAccount={account.accountId} open={open} empty={<div className="card empty-state"><h2>{say('none')}</h2></div>}/>
  </>;
}

/** The logo, large, with the way to choose another. A picture that cannot be used leaves the logo as it is. */
function LogoField({account, shut, change, wait}: {account: Pick<Account, 'logo' | 'accountType'>; shut: boolean; change: (logo: string) => void; /** A picture is being made ready. */ wait: (waits: boolean) => void}) {
  const say = useSay(), id = useId(), input = useRef<HTMLInputElement>(null), button = useRef<HTMLButtonElement>(null), latest = useRef(change), turn = useRef(0);
  const [failed, setFailed] = useState(false), [said, setSaid] = useState('');
  latest.current = change;
  const choose = async (file: File) => {
    const own = ++turn.current;
    setFailed(false);
    setSaid('');
    wait(true);
    const logo = await logoFrom(file).catch(() => null);
    // Another one was chosen meanwhile.
    if (own !== turn.current) return;
    wait(false);
    if (logo === null) return setFailed(true);
    latest.current(logo);
    setSaid(say('pictureChosen'));
  };
  const remove = () => {change(''); setFailed(false); setSaid(say('pictureRemoved')); button.current?.focus({preventScroll: true})};
  return <div className="logo-field">
    <AccountLogo account={account} large/>
    {failed && <p className="row-error" id={id} role="alert">{say('pictureFailed')}</p>}
    <div>
      <button ref={button} type="button" disabled={shut} aria-describedby={failed ? id : undefined} onClick={() => input.current?.click()}>{say('choosePicture')}</button>
      {account.logo && <button className="row-destructive" type="button" disabled={shut} onClick={remove}>{say('removePicture')}</button>}
    </div>
    <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={({target}) => {
      const file = target.files?.[0];
      if (file && !shut) void choose(file);
      // So that the same file can be chosen again.
      target.value = '';
    }}/>
    <span className="visually-hidden" role="status">{said}</span>
  </div>;
}

/** What became of the opening balance of a new account. A command that got no answer can be sent once more. */
export type Opened = {accountId: string; amount: number; currency: string; saved: boolean; command: Command | null};
type AccountSheetProps = {
  account: Account | null; hint?: ReactNode; close: () => void; archived: (account: Account) => void; opened?: (opening: Opened) => void;
};
export function AccountSheet({account, hint, close, archived, opened}: AccountSheetProps) {
  const {language, t} = useLanguage(), say = useSay(), {balance, exponent, accountOf} = useLedger();
  const {currencies, user, send} = useSession();
  const [asking, setAsking] = useState(false), [opening, setOpening] = useState<{amount: Amount; sign: Sign | null; date: string}>({amount: NO_AMOUNT, sign: null, date: localDay()}), [paid, setPaid] = useState(NO_AMOUNT), [weight, setWeight] = useState(NO_AMOUNT), [sendingOpening, setSendingOpening] = useState(false);
  // `base` is what the person is changing. It moves to a later version only when they ask for it, so nothing typed is lost.
  const [base, setBase] = useState(account), [preparing, setPreparing] = useState(false), [newId] = useState(() => crypto.randomUUID());
  const start = (from: Account | null) => ({name: from?.name ?? '', accountType: from?.accountType ?? 'bank' as Account['accountType'], currency: from?.currency ?? user.defaultCurrency, logo: from?.logo ?? ''});
  const [values, setValues] = useState(() => start(base));
  const saving = useSaving(), {problem} = saving;
  const settled = !saving.pending && problem?.code !== 'version_conflict', busy = saving.busy || sendingOpening;
  const change = (part: Partial<typeof values>) => {if (!saving.pending) {setValues({...values, ...part}); if (settled) saving.clear()}};
  const changeOpening = (part: Partial<typeof opening>) => {if (!saving.pending) {setOpening({...opening, ...part}); if (settled) saving.clear()}};
  /** What gold weighs and cost are fields of their own, because neither is an amount in a currency that was chosen. */
  const gold = values.accountType === 'gold', typeGold = (set: (value: Amount) => void) => (value: Amount) => {if (!saving.pending) {set(value); if (settled) saving.clear()}};
  const {units: first, problem: unread} = gold ? weight : opening.amount, openingUnits = first ?? 0, openingFits = !unread && (!openingUnits || dayFits(opening.date)) && (!gold || (openingUnits ? paid.units !== null : !paid.text));
  const name = cleanName(values.name), changed = (gold ? weight.text + paid.text : opening.amount.text) !== '' || JSON.stringify({...values, name}) !== JSON.stringify(start(base));
  const nameProblem = problem?.field === 'name' ? problem : null;
  const submit = () => {
    if (base && !changed) return close();
    // Only a logo that was changed is sent.
    const {accountType} = values, currency = gold ? GOLD : values.currency, logo: Record<string, string> = values.logo === (base?.logo ?? '') ? {} : {logo: values.logo};
    void saving.save(base ? {operation: 'account.update', data: {accountId: base.accountId, name, accountType, ...logo}, expectedVersion: base.version}
      : {operation: 'account.create', data: {accountId: newId, name, accountType, currency, ...logo}}, () => {if (openingUnits && opened) void saveOpening(opened); else close()});
  };
  /** The account is there. Whatever happens to its opening balance, that stays, so the sheet closes. */
  const saveOpening = async (tell: (opening: Opened) => void) => {
    const amount = gold ? openingUnits : withSign(openingUnits, signOf(opening.sign, values)), command = {requestId: crypto.randomUUID(), operation: 'transaction.create', data: {transactionId: crypto.randomUUID(), kind: 'opening', occurredOn: opening.date, accountId: newId, note: null, accountAmount: amount, ...(gold && {bahtAmount: paid.units})}};
    const result = {accountId: newId, amount: gold ? paid.units ?? 0 : openingUnits, currency: gold ? BAHT : values.currency};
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
  // An account that shows 0 is not asked about.
  const own = base ? accountOf(base.accountId) : undefined, held = own ? shownUnits(own.balance ?? 0, own.currency) : 0;
  const question = own && held ? say(isDebt(own) && held < 0 ? 'archiveWithDebt' : 'archiveWithBalance', {account: own.name, amount: balance(own).text}) : null;
  return <><Sheet title={base ? t('Edit Account', 'แก้ไขบัญชี') : t('Add Account', 'เพิ่มบัญชี')} action={t('Save', 'บันทึก')} ready={name !== '' && openingFits && settled && !preparing || busy} busy={busy} changed={changed && !saving.pending} close={close} submit={submit}>
    {!nameProblem && <Trouble saving={saving} loadLatest={latest}/>}
    {hint && <p className="note note-above">{hint}</p>}
    <LogoField account={values} shut={Boolean(saving.pending) || busy} change={logo => change({logo})} wait={setPreparing}/>
    <Group note={base && !gold && say('currencyFixed')}>
      <TextField label={t('Name', 'ชื่อ')} value={values.name} maxLength={60} first={!base} error={nameProblem && problemText(nameProblem, t)} change={value => change({name: value})}/>
      {/* Gold stays gold, and nothing becomes it. */}
      {base && gold ? <Shut label={t('Type', 'ประเภท')} value={t(...TYPES.gold)}/> : <SelectField label={t('Type', 'ประเภท')} value={values.accountType} options={ACCOUNT_TYPES.filter(type => !base || type !== 'gold').map(type => [type, t(...TYPES[type])])} change={value => change({accountType: value as Account['accountType']})}/>}
      {gold ? null : base ? <div className="row"><span className="row-text">{t('Currency', 'สกุลเงิน')}</span><span className="row-value">{base.currency}</span></div>
        : <SelectField label={t('Currency', 'สกุลเงิน')} value={values.currency} options={currencies.map(item => [item.code, `${item.code} · ${language === 'th' ? item.nameTh : item.nameEn}`])} change={value => {change({currency: value}); if (!saving.pending) setOpening({...opening, amount: settleAmount(opening.amount, exponent(value), marks)})}}/>}
    </Group>
    {!base && opened && gold && <Group title={say('goldOwned')}>
      <AmountField label={say('weight')} value={weight} currency={say('goldUnit')} exponent={exponent(GOLD)} placeholder={say('optional')} change={typeGold(setWeight)}/>
      <AmountField label={say('totalPaid')} value={paid} currency={BAHT} exponent={exponent(BAHT)} change={typeGold(setPaid)}/>
      <DayField label={say('date')} value={opening.date} change={value => changeOpening({date: value})}/>
    </Group>}
    {!base && opened && !gold && <Group note={openingUnits ? say('openingNote') : undefined}>
      <AmountField label={say('opening')} value={opening.amount} currency={values.currency} exponent={exponent(values.currency)} placeholder={say('optional')} change={value => changeOpening({amount: value})}/>
      {openingUnits > 0 && <DayField label={say('asOf')} value={opening.date} change={value => changeOpening({date: value})}/>}
    </Group>}
    {!base && opened && !gold && openingUnits > 0 && <SignChoice accountType={values.accountType} sign={opening.sign} change={value => changeOpening({sign: value})}/>}
    {base && <Group><button className="row row-action" type="button" disabled={!settled || busy || preparing} onClick={() => question ? setAsking(true) : archive()}>{t('Archive Account', 'เก็บบัญชีถาวร')}</button></Group>}
  </Sheet>
  {asking && question && <ActionSheet title={question} action={say('archive')} cancel={say('cancel')} close={() => setAsking(false)} choose={archive}/>}</>;
}
