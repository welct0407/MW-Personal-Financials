import type {ReactNode} from 'react';
import type {Category, Change, OtherAccount} from './api.ts';
import {leaveControl, returnFocus} from './dialogs.tsx';
import {Group, Trouble} from './fields.tsx';
import {useLanguage} from './language.tsx';
import {useFor, useSaving, useSession} from './session.tsx';

type Stored = OtherAccount | Category;
const idOf = (item: Stored) => 'accountId' in item ? item.accountId : item.categoryId;
const change = (item: Stored, action: 'archive' | 'restore'): Change => 'accountId' in item
  ? {operation: `account.${action}`, data: {accountId: item.accountId}, expectedVersion: item.version}
  : {operation: `category.${action}`, data: {categoryId: item.categoryId}, expectedVersion: item.version};
export const archiving = (item: Stored) => change(item, 'archive');

/** Says that something was archived and offers to undo it. It stays until the person does something else. */
export function ArchivedNotice({item, done}: {item: Stored | null; done: () => void}) {
  return <div role="status">{item && <Notice key={idOf(item)} item={item} done={done}/>}</div>;
}
export function Notice({item, more, done}: {item: Stored; /** What else that means. */ more?: string; done: () => void}) {
  const {t} = useLanguage(), about = useFor();
  const saving = useSaving();
  return <div className="card notice">
    <p>{'accountId' in item ? about(`${t('Account archived', 'เก็บบัญชีถาวรแล้ว')}${more ? `${t('. ', ' ')}${more}` : ''}`) : t('Category archived', 'เก็บหมวดหมู่ถาวรแล้ว')}</p>
    {!saving.problem && <button className="secondary-button" type="button" aria-busy={saving.busy} onClick={() => void saving.save(change(item, 'restore'), () => leaveControl(done))}>{t('Undo', 'เลิกทำ')}</button>}
    <Trouble saving={saving}/>
  </div>;
}

/** The archived ones, each with Restore where something can be changed. A name that is in use again has to be changed first. */
export function ArchivedGroup<T extends Stored>({items, text}: {items: T[]; text: (item: T) => {name: string; detail: ReactNode; tile?: ReactNode}}) {
  const {t} = useLanguage();
  return <Group title={t('Archived', 'เก็บถาวร')} list>{items.map(item => <ArchivedRow key={idOf(item)} item={item} {...text(item)}/>)}</Group>;
}
function ArchivedRow({item, name, detail, tile}: {item: Stored; name: string; detail: ReactNode; tile?: ReactNode}) {
  const {t} = useLanguage();
  const saving = useSaving(), {send} = useSession();
  return <li className="row">
    {tile}
    <span className="row-text"><span>{name}</span><small>{detail}</small></span>
    {send && !saving.problem?.unknown && <button className="secondary-button" type="button" aria-label={t(`Restore ${name}`, `กู้คืน ${name}`)} aria-busy={saving.busy} onClick={() => void saving.save(change(item, 'restore'), () => returnFocus())}>{t('Restore', 'กู้คืน')}</button>}
    <Trouble saving={saving}/>
  </li>;
}
