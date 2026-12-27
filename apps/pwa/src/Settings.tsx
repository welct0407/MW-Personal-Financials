import type {Person} from './api.ts';
import {Group, Segments, SelectField, Shut, Trouble} from './fields.tsx';
import {Icon} from './Icon.tsx';
import {type Language, useLanguage} from './language.tsx';
import {useLeaving} from './leaving.tsx';
import {type Saving, useSaving, useSession, useTo} from './session.tsx';
import {useSay} from './wording.ts';

/** Names the row that opens a screen about someone else. */
export const rowOf = (to: 'view' | 'manage', person: Person): string => `${to}-${person.userId}`;

/**
 * Each choice is saved at once. While it is being saved the new choice shows; if that fails, the saved one is back.
 * `currency` and `chosen` (the language) belong to the workspace, so a save is followed up after leaving this screen.
 */
export function Settings({currency, chosen, wide, go}: {currency: Saving; chosen: Saving; /** There is no More, so the row for the view stands here. */ wide: boolean; go: (person: Person, to: 'view' | 'manage') => void}) {
  const {language, t} = useLanguage(), say = useSay();
  const {user, people, viewers, currencies, offline, waiting, signOut} = useSession();
  const others = people.filter(person => (person.canView && wide) || user.isSuper);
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
    <SharedLists offline={offline}/>
    {others.length > 0 && <Group title={say('viewGroup')} list>{others.flatMap(person => [wide && person.canView && 'view' as const, user.isSuper && 'manage' as const].filter(to => to !== false).map(to =>
      <li key={rowOf(to, person)}>{offline ? <Shut label={say(to === 'view' ? 'openWallet' : 'managePerson', {name: person.displayName})}/> : <button className="row" type="button" id={rowOf(to, person)} onClick={() => go(person, to)}><span className="row-text">{say(to === 'view' ? 'openWallet' : 'managePerson', {name: person.displayName})}</span><Icon name="next"/></button>}</li>))}</Group>}
    <Group><div className="row"><span className="row-text">{t('Version', 'เวอร์ชัน')}</span><span className="row-value">{__APP_VERSION__}</span></div></Group>
    <Group><button className="row row-action row-destructive" type="button" aria-busy={sendingFirst} onClick={ask}>{sendingFirst && <span className="spinner" aria-hidden="true"/>}{t('Sign Out', 'ออกจากระบบ')}</button>
      {failed && <div className="row"><div className="trouble" role="alert"><p>{say('notRemoved')}</p></div></div>}</Group>
    {question}
  </>;
}
/** The two lists that belong to everybody. */
function SharedLists({offline}: {offline: boolean}) {
  const {t} = useLanguage(), say = useSay(), to = useTo(), lists = [['categories', t('Categories', 'หมวดหมู่')], ['rates', say('rates')]] as const;
  return <Group>{lists.map(([id, label]) => offline ? <Shut key={id} label={label}/> : <a className="row" key={id} href={to(id)}><span className="row-text">{label}</span><Icon name="next"/></a>)}</Group>;
}
/** The settings of the other person: what new entries of theirs start with, and the shared lists. Everything else is only theirs to see. */
export function OtherSettings() {
  const {language, t} = useLanguage(), {user, currencies, offline, send} = useSession(), saving = useSaving(), {busy, pending, problem} = saving, label = t('Default Currency', 'สกุลเงินเริ่มต้น');
  return <>
    <Group note={t('Used for new entries.', 'ใช้กับรายการใหม่')}>
      {!send || (offline && !pending && !problem) ? <Shut label={label} value={user.defaultCurrency}/> : <SelectField label={label} value={(busy && pending?.data.defaultCurrency as string) || user.defaultCurrency} disabled={Boolean(pending) && !busy}
        options={currencies.map(item => [item.code, `${item.code} · ${language === 'th' ? item.nameTh : item.nameEn}`])} error={problem && <Trouble saving={saving} loadLatest={() => {}}/>}
        change={value => {if (!pending && value !== user.defaultCurrency) void saving.save({operation: 'settings.update', data: {defaultCurrency: value}, expectedVersion: user.version})}}/>}
    </Group>
    <SharedLists offline={offline}/>
  </>;
}
