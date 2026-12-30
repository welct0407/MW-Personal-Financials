import {useContext} from 'react';
import type {Person} from './api.ts';
import {Group, Segments, SelectField, Shut, Still, Trouble} from './fields.tsx';
import {Icon} from './Icon.tsx';
import {type Language, useLanguage} from './language.tsx';
import {useLeaving} from './leaving.tsx';
import {OfflineContext} from './offline.tsx';
import {type Other, type Saving, useSaving, useSession, useTo} from './session.tsx';
import {useSay} from './wording.ts';

/** Names the row that opens the app of someone else. */
export const rowOf = (person: Person): string => `view-${person.userId}`;

/**
 * Each choice is saved at once. While it is being saved the new choice shows; if that fails, the saved one is back.
 * `currency` and `chosen` (the language) belong to the workspace, so a save is followed up after leaving this screen.
 */
export function Settings({currency, chosen, wide, go}: {currency: Saving; chosen: Saving; /** There is no More, so the row for the view stands here. */ wide: boolean; go: (person: Person) => void}) {
  const {language, t} = useLanguage(), say = useSay();
  const {user, people, viewers, currencies, offline, copied, waiting, signOut} = useSession(), says = useContext(OfflineContext), still = copied !== null;
  const others = people.filter(person => person.canView && wide);
  const {ask, busy: sendingFirst, failed, question} = useLeaving({waiting, offline, send: waiting.sendNow, signOut});
  // Both settings are one record, so one is saved after the other.
  const locked = Boolean(currency.pending || chosen.pending);
  const update = (data: Record<string, string>) => ({operation: 'settings.update', data, expectedVersion: user.version});
  // What is not settled yet keeps its control, because Try Again belongs to it.
  const shut = (saving: Saving) => says && !saving.pending && !saving.problem;
  return <>
    {says && <p className="note note-above">{say('offlineSettings')}</p>}
    {user.displayName && <Group><div className="row"><span className="row-text"><span>{user.displayName}</span><small>{user.email || '\u00a0'}</small><small>{t('Signed in with Google', 'เข้าใช้ด้วยบัญชี Google')}</small></span></div></Group>}
    {viewers.length > 0 && <Group>{viewers.map(viewer => <p className="row" key={viewer.displayName}>{say('viewedBy', {name: viewer.displayName})}</p>)}</Group>}
    <Group note={t('Used for new entries.', 'ใช้กับรายการใหม่')}>
      {shut(currency) ? <Shut label={t('Default Currency', 'สกุลเงินเริ่มต้น')} value={user.defaultCurrency}/> : <SelectField label={t('Default Currency', 'สกุลเงินเริ่มต้น')} value={(currency.busy && currency.pending?.data.defaultCurrency as string) || user.defaultCurrency} disabled={still || (locked && !currency.busy)}
        options={currencies.map(item => [item.code, `${item.code} · ${language === 'th' ? item.nameTh : item.nameEn}`])} error={currency.problem && <Trouble saving={currency}/>}
        change={value => {if (!locked && value !== user.defaultCurrency) void currency.save(update({defaultCurrency: value}), chosen.clear)}}/>}
    </Group>
    <Group>
      {shut(chosen) ? <Shut label={t('Language', 'ภาษา')} value={user.language === 'th' ? 'ไทย' : 'English'}/> : <LanguageRow label={t('Language', 'ภาษา')} value={(chosen.busy && chosen.pending?.data.language as Language) || user.language} disabled={still || (locked && !chosen.busy)} trouble={chosen}
        change={value => {if (!locked) void chosen.save(update({language: value}), currency.clear)}}/>}
    </Group>
    <RatesLink/>
    {others.length > 0 && <Group title={say('viewGroup')} list>{others.map(person => {
      const text = say('openWallet', {name: person.displayName});
      return <li key={person.userId}>{offline ? <Still><span className="row-text">{text}</span></Still> : <button className="row" type="button" id={rowOf(person)} onClick={() => go(person)}><span className="row-text">{text}</span><Icon name="next"/></button>}</li>;
    })}</Group>}
    <Group><div className="row"><span className="row-text">{t('Version', 'เวอร์ชัน')}</span><span className="row-value">{__APP_VERSION__}</span></div></Group>
    <Group><button className="row row-action row-destructive" type="button" aria-busy={sendingFirst} onClick={ask}>{sendingFirst && <span className="spinner" aria-hidden="true"/>}{t('Sign Out', 'ออกจากระบบ')}</button>
      {failed && <div className="row"><div className="trouble" role="alert"><p>{say('notRemoved')}</p></div></div>}</Group>
    {question}
  </>;
}
function LanguageRow({label, value, disabled, trouble, change}: {label: string; value: Language; disabled?: boolean; trouble?: Saving; change: (language: Language) => void}) {
  return <div className="row field"><span className="row-text">{label}</span>
    <Segments<Language> label={label} value={value} options={[['en', 'English', 'en'], ['th', 'ไทย', 'th']]} disabled={disabled} change={change}/>
    {trouble && <Trouble saving={trouble}/>}
  </div>;
}
/** They belong to everybody. */
function RatesLink() {
  const say = useSay(), to = useTo(), offline = useContext(OfflineContext);
  return <Group>{offline ? <Still><span className="row-text">{say('rates')}</span></Still> : <a className="row" href={to('rates')}><span className="row-text">{say('rates')}</span><Icon name="next"/></a>}</Group>;
}
/**
 * The settings of the other person: what new entries of theirs start with, and the rates. Everything else is only theirs to
 * see. The language is not theirs: it is what the person looking on reads here, and is not saved.
 */
export function OtherSettings({speakIn}: Pick<Other, 'speakIn'>) {
  const {language, t} = useLanguage(), {user, currencies, offline, send} = useSession(), saving = useSaving(), {busy, pending, problem} = saving, label = t('Default Currency', 'สกุลเงินเริ่มต้น');
  return <>
    <Group note={t('Used for new entries.', 'ใช้กับรายการใหม่')}>
      {!send || (offline && !pending && !problem) ? <Shut label={label} value={user.defaultCurrency}/> : <SelectField label={label} value={(busy && pending?.data.defaultCurrency as string) || user.defaultCurrency} disabled={Boolean(pending) && !busy}
        options={currencies.map(item => [item.code, `${item.code} · ${language === 'th' ? item.nameTh : item.nameEn}`])} error={problem && <Trouble saving={saving} loadLatest={() => {}}/>}
        change={value => {if (!pending && value !== user.defaultCurrency) void saving.save({operation: 'settings.update', data: {defaultCurrency: value}, expectedVersion: user.version})}}/>}
    </Group>
    <RatesLink/>
    <Group><LanguageRow label={t('Your Language', 'ภาษาของคุณ')} value={language} change={speakIn}/></Group>
  </>;
}
