import type {Person} from './api.ts';
import {Group, Segments, SelectField, Trouble} from './fields.tsx';
import {Icon} from './Icon.tsx';
import {type Language, useLanguage} from './language.tsx';
import {useLeaving} from './leaving.tsx';
import {type Saving, useSession} from './session.tsx';
import {useSay} from './wording.ts';

/** Names the row that opens a screen about someone else. */
export const rowOf = (to: 'view' | 'manage', person: Person): string => `${to}-${person.userId}`;

/**
 * Each choice is saved at once. While it is being saved the new choice shows; if that fails, the saved one is back.
 * `currency` and `chosen` (the language) belong to the workspace, so a save is followed up after leaving this screen.
 */
export function Settings({currency, chosen, go}: {currency: Saving; chosen: Saving; go: (person: Person, to: 'view' | 'manage') => void}) {
  const {language, t} = useLanguage(), say = useSay();
  const {user, people, viewers, currencies, offline, waiting, signOut} = useSession();
  const others = people.filter(person => person.canView || user.isSuper);
  const {ask, busy: sendingFirst, failed, question} = useLeaving({waiting, offline, send: waiting.sendNow, signOut});
  // Both settings are one record, so one is saved after the other.
  const locked = Boolean(currency.pending || chosen.pending);
  const update = (data: Record<string, string>) => ({operation: 'settings.update', data, expectedVersion: user.version});
  // What is not settled yet keeps its control, because Try Again belongs to it.
  const shut = (saving: Saving) => offline && !saving.pending && !saving.problem;
  return <>
    {offline && <p className="note note-above">{say('offlineSettings')}</p>}
    {user.displayName && <Group><div className="row"><span className="row-text"><span>{user.displayName}</span><small>{user.email}</small><small>{t('Signed in with Google', 'เข้าใช้ด้วยบัญชี Google')}</small></span></div></Group>}
    {viewers.length > 0 && <Group>{viewers.map(viewer => <p className="row" key={viewer.displayName}>{say('viewedBy', {name: viewer.displayName})}</p>)}</Group>}
    <Group note={t('Used for new entries.', 'ใช้กับรายการใหม่')}>
      {shut(currency) ? <Shut label={t('Default Currency', 'สกุลเงินเริ่มต้น')} value={user.defaultCurrency}/> : <SelectField label={t('Default Currency', 'สกุลเงินเริ่มต้น')} value={(currency.busy && currency.pending?.data.defaultCurrency as string) || user.defaultCurrency} disabled={locked && !currency.busy}
        options={currencies.map(item => [item.code, `${item.code} · ${language === 'th' ? item.nameTh : item.nameEn}`])} error={currency.problem && <Trouble saving={currency}/>}
        change={value => {if (!locked && value !== user.defaultCurrency) void currency.save(update({defaultCurrency: value}), chosen.clear)}}/>}
    </Group>
    <Group>
      {shut(chosen) ? <Shut label={t('Language', 'ภาษา')} value={user.language === 'th' ? 'ไทย' : 'English'}/> : <div className="row field"><span className="row-text">{t('Language', 'ภาษา')}</span>
        <Segments<Language> label={t('Language', 'ภาษา')} value={(chosen.busy && chosen.pending?.data.language as Language) || user.language} options={[['en', 'English', 'en'], ['th', 'ไทย', 'th']]} disabled={locked && !chosen.busy}
          change={value => {if (!locked) void chosen.save(update({language: value}), currency.clear)}}/>
        <Trouble saving={chosen}/>
      </div>}
    </Group>
    {offline ? <Group><Shut label={t('Categories', 'หมวดหมู่')}/><Shut label={say('rates')}/></Group> : <Group><a className="row" href="#categories"><span className="row-text">{t('Categories', 'หมวดหมู่')}</span><Icon name="next"/></a><a className="row" href="#rates"><span className="row-text">{say('rates')}</span><Icon name="next"/></a></Group>}
    {others.length > 0 && <Group title={say('viewGroup')} list>{others.flatMap(person => [person.canView && 'view' as const, user.isSuper && 'manage' as const].filter(to => to !== false).map(to =>
      <li key={rowOf(to, person)}>{offline ? <Shut label={say(to === 'view' ? 'viewPerson' : 'managePerson', {name: person.displayName})}/> : <button className="row" type="button" id={rowOf(to, person)} onClick={() => go(person, to)}><span className="row-text"><span>{say(to === 'view' ? 'viewPerson' : 'managePerson', {name: person.displayName})}</span>{to === 'view' && <small>{say('viewNote')}</small>}</span><Icon name="next"/></button>}</li>))}</Group>}
    <Group><div className="row"><span className="row-text">{t('Version', 'เวอร์ชัน')}</span><span className="row-value">{__APP_VERSION__}</span></div></Group>
    <Group><button className="row row-action row-destructive" type="button" aria-busy={sendingFirst} onClick={ask}>{sendingFirst && <span className="spinner" aria-hidden="true"/>}{t('Sign Out', 'ออกจากระบบ')}</button>
      {failed && <div className="row"><div className="trouble" role="alert"><p>{say('notRemoved')}</p></div></div>}</Group>
    {question}
  </>;
}
/** A setting without a connection: what it is now, and nothing to tap. */
function Shut({label, value}: {label: string; value?: string}) {
  return <div className="row"><span className="row-text">{label}</span>{value && <span className="row-value">{value}</span>}</div>;
}
