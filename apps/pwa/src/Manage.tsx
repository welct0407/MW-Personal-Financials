import {useEffect, useRef, useState} from 'react';
import {type Changed, type OtherAccount, type Person, Problem} from './api.ts';
import {AccountSheet} from './Accounts.tsx';
import {ByType, TYPES} from './AccountList.tsx';
import {ArchivedGroup, ArchivedNotice} from './archive.tsx';
import {Group, SwitchRow} from './fields.tsx';
import {Icon} from './Icon.tsx';
import {useLanguage} from './language.tsx';
import {OfflineHere, useAway} from './offline.tsx';
import {useSession} from './session.tsx';
import {useSay} from './wording.ts';

/**
 * The accounts of someone else, whose details a super user looks after. There are no balances here, and nothing that would
 * tell one: those are in the view, which cannot change anything. The list is gone when this screen closes.
 */
export function Manage({person, ended}: {person: Person; ended: () => void}) {
  const {t} = useLanguage(), say = useSay(), {read, watch} = useSession(), name = {name: person.displayName};
  const [accounts, setAccounts] = useState<OtherAccount[] | null>(null), [failures, setFailures] = useState(0), [editing, setEditing] = useState<OtherAccount | 'new' | null>(null);
  const [archived, setArchived] = useState<OtherAccount | null>(null), [showArchived, setShowArchived] = useState(false), turn = useRef(0), failed = failures > 0, away = useAway(failures);
  const load = async () => {
    const mine = ++turn.current;
    try {
      const answer = await read<{accounts: OtherAccount[]}>(`/api/other-accounts?${new URLSearchParams({userId: person.userId})}`);
      if (mine === turn.current) {setAccounts(answer.accounts); setFailures(0)}
    } catch (error) {
      if (mine !== turn.current) return;
      if (error instanceof Problem && error.status === 404) ended(); else setFailures(known => known + 1);
    }
  };
  const changed = (record: Changed | null) => {
    if (!record) void load();
    else if ('accountId' in record && record.ownerUserId === person.userId) {
      // An answer that is still on its way may be older than this.
      turn.current++;
      setAccounts(known => known && [...known.filter(item => item.accountId !== record.accountId), record]);
    }
  };
  const latest = useRef({load, changed, watch});
  latest.current = {load, changed, watch};
  useEffect(() => {
    void latest.current.load();
    const stop = latest.current.watch(record => latest.current.changed(record));
    return () => {turn.current++; stop()};
  }, []);
  const live = accounts?.filter(account => !account.archivedAt) ?? [], old = accounts?.filter(account => account.archivedAt) ?? [];
  return <>
    <ArchivedNotice item={archived} done={() => setArchived(null)}/>
    <p className="note note-above">{say('manageNote', name)}</p>
    {away && !accounts && <OfflineHere/>}
    {failed && !away && <div className="card notice" role="alert"><p>{say('theirAccountsFailed', name)}</p><button className="secondary-button" type="button" onClick={() => {setFailures(0); void load()}}>{t('Try Again', 'ลองอีกครั้ง')}</button></div>}
    {!accounts && !failed && <p className="card connecting" role="status"><span className="spinner" aria-hidden="true"/>{say('loading')}</p>}
    {accounts && !live.length && <div className="card empty-state"><p>{say('theirAccountsNone', name)}</p></div>}
    <ByType accounts={live} row={account => <button className="row" type="button" onClick={() => {setArchived(null); setEditing(account)}}><span className="row-text">{account.name}</span><span className="row-value">{account.currency}</span><Icon name="next"/></button>}/>
    {accounts && <Group><button className="row row-action" type="button" onClick={() => {setArchived(null); setEditing('new')}}>{t('Add Account', 'เพิ่มบัญชี')}</button></Group>}
    {old.length > 0 && <Group><SwitchRow label={t('Show Archived', 'แสดงบัญชีที่เก็บถาวร')} on={showArchived} change={setShowArchived}/></Group>}
    {showArchived && old.length > 0 && <ArchivedGroup items={old} text={account => ({name: account.name, detail: `${t(...TYPES[account.accountType])} · ${account.currency}`})}/>}
    {editing && <AccountSheet account={editing === 'new' ? null : editing} owner={person} close={() => setEditing(null)} archived={setArchived}/>}
  </>;
}
