import {useState} from 'react';
import {ACCOUNT_TYPES, type Account} from './api.ts';
import {ArchivedGroup, ArchivedNotice, archiving} from './archive.tsx';
import {Sheet} from './dialogs.tsx';
import {cleanName, Group, SelectField, SwitchRow, TextField, Trouble} from './fields.tsx';
import {Icon} from './Icon.tsx';
import {type Label, useLanguage} from './language.tsx';
import {problemText, useSaving, useSession} from './session.tsx';

const TYPES: Record<Account['accountType'], Label> = {
  cash: ['Cash', 'เงินสด'], bank: ['Bank', 'ธนาคาร'], card: ['Card', 'บัตร'], loan: ['Loan', 'เงินกู้'], other: ['Other', 'อื่น ๆ'],
};

/** Accounts by type. There is no balance here until transactions exist. */
export function Accounts({adding, setAdding}: {adding: boolean; setAdding: (adding: boolean) => void}) {
  const {language, t} = useLanguage();
  const {accounts, people} = useSession();
  const [editing, setEditing] = useState<Account | null>(null), [archived, setArchived] = useState<Account | null>(null), [showArchived, setShowArchived] = useState(false);
  const owner = (account: Account) => people.find(person => person.userId === account.ownerUserId)?.displayName ?? t('Joint', 'ร่วมกัน');
  const sorted = [...accounts].sort((a, b) => a.name.localeCompare(b.name, language));
  const live = sorted.filter(account => !account.archivedAt), old = sorted.filter(account => account.archivedAt);
  return <>
    <ArchivedNotice item={archived} done={() => setArchived(null)}/>
    {!live.length && <div className="card empty-state">
      <h2>{t('No Accounts', 'ยังไม่มีบัญชี')}</h2>
      <p>{t('Add your bank accounts, cash and cards.', 'เพิ่มบัญชีธนาคาร เงินสด และบัตรของคุณ')}</p>
      <button className="primary-button" type="button" onClick={() => setAdding(true)}>{t('Add Account', 'เพิ่มบัญชี')}</button>
    </div>}
    {ACCOUNT_TYPES.map(type => ({type, items: live.filter(account => account.accountType === type)})).filter(({items}) => items.length).map(({type, items}) => <Group key={type} title={t(...TYPES[type])} list>
      {items.map(account => <li key={account.accountId}><button className="row" type="button" onClick={() => {setArchived(null); setEditing(account)}}>
        <span className="row-text"><span>{account.name}</span><small>{owner(account)}</small></span><span className="row-value">{account.currency}</span><Icon name="next"/>
      </button></li>)}
    </Group>)}
    {old.length > 0 && <Group><SwitchRow label={t('Show Archived', 'แสดงบัญชีที่เก็บถาวร')} on={showArchived} change={setShowArchived}/></Group>}
    {showArchived && old.length > 0 && <ArchivedGroup items={old} text={account => ({name: account.name, detail: `${owner(account)} · ${account.currency}`})}/>}
    {(adding || editing) && <AccountSheet account={editing} close={() => {setAdding(false); setEditing(null)}} archived={setArchived}/>}
  </>;
}

function AccountSheet({account, close, archived}: {account: Account | null; close: () => void; archived: (account: Account) => void}) {
  const {language, t} = useLanguage();
  const {accounts, people, currencies, user} = useSession();
  // `base` is what the person is changing. It moves to a later version only when they ask for it, so nothing typed is lost.
  const [base, setBase] = useState(account), [newId] = useState(() => crypto.randomUUID());
  const start = (from: Account | null) => ({name: from?.name ?? '', accountType: from?.accountType ?? 'bank' as Account['accountType'], ownerUserId: from ? from.ownerUserId : user.userId, currency: from?.currency ?? user.defaultCurrency});
  const [values, setValues] = useState(() => start(base));
  const saving = useSaving(), {problem} = saving;
  const settled = !saving.pending && problem?.code !== 'version_conflict';
  const change = (part: Partial<typeof values>) => {if (!saving.pending) {setValues({...values, ...part}); if (settled) saving.clear()}};
  const name = cleanName(values.name), changed = JSON.stringify({...values, name}) !== JSON.stringify(start(base));
  const nameProblem = problem?.field === 'name' ? problem : null;
  const submit = () => {
    if (base && !changed) return close();
    const {accountType, ownerUserId, currency} = values;
    void saving.save(base ? {operation: 'account.update', data: {accountId: base.accountId, name, accountType, ownerUserId}, expectedVersion: base.version}
      : {operation: 'account.create', data: {accountId: newId, name, accountType, ownerUserId, currency}}, close);
  };
  const latest = () => {
    const now = accounts.find(item => item.accountId === base?.accountId);
    if (!now) return;
    if (now.archivedAt) {archived(now); close(); return;}
    setBase(now);
    setValues(start(now));
  };
  return <Sheet title={base ? t('Edit Account', 'แก้ไขบัญชี') : t('Add Account', 'เพิ่มบัญชี')} action={t('Save', 'บันทึก')} ready={name !== '' && settled || saving.busy} busy={saving.busy} changed={changed && !saving.pending} close={close} submit={submit}>
    {!nameProblem && <Trouble saving={saving} loadLatest={latest}/>}
    <Group note={base && t('Currency can’t be changed.', 'เปลี่ยนสกุลเงินไม่ได้')}>
      <TextField label={t('Name', 'ชื่อ')} value={values.name} maxLength={60} first={!base} error={nameProblem && problemText(nameProblem, t)} change={value => change({name: value})}/>
      <SelectField label={t('Type', 'ประเภท')} value={values.accountType} options={ACCOUNT_TYPES.map(type => [type, t(...TYPES[type])])} change={value => change({accountType: value as Account['accountType']})}/>
      <SelectField label={t('Owner', 'เจ้าของ')} value={values.ownerUserId ?? ''} options={[...people.map(person => [person.userId, person.displayName] as const), ['', t('Joint', 'ร่วมกัน')]]} change={value => change({ownerUserId: value || null})}/>
      {base ? <div className="row"><span className="row-text">{t('Currency', 'สกุลเงิน')}</span><span className="row-value">{base.currency}</span></div>
        : <SelectField label={t('Currency', 'สกุลเงิน')} value={values.currency} options={currencies.map(item => [item.code, `${item.code} · ${language === 'th' ? item.nameTh : item.nameEn}`])} change={value => change({currency: value})}/>}
    </Group>
    {base && <Group><button className="row row-action" type="button" disabled={!settled || saving.busy} onClick={() => void saving.save(archiving(base), record => {archived(record as Account); close()})}>{t('Archive Account', 'เก็บบัญชีถาวร')}</button></Group>}
  </Sheet>;
}
