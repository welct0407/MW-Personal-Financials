import type {ReactNode} from 'react';
import type {Account, Category, Change} from './api.ts';
import {returnFocus} from './dialogs.tsx';
import {Group, Trouble} from './fields.tsx';
import {type Language, useLanguage} from './language.tsx';
import {useSaving} from './session.tsx';

export const categoryName = ({nameEn, nameTh}: Category, language: Language): string => (language === 'th' ? nameTh ?? nameEn : nameEn ?? nameTh) ?? '';
type Stored = Account | Category;
const idOf = (item: Stored) => 'accountId' in item ? item.accountId : item.categoryId;
const change = (item: Stored, action: 'archive' | 'restore'): Change => 'accountId' in item
  ? {operation: `account.${action}`, data: {accountId: item.accountId}, expectedVersion: item.version}
  : {operation: `category.${action}`, data: {categoryId: item.categoryId}, expectedVersion: item.version};
export const archiving = (item: Stored) => change(item, 'archive');

/** Says that something was archived and offers to undo it. It stays until the person does something else. */
export function ArchivedNotice({item, done}: {item: Stored | null; done: () => void}) {
  return <div role="status">{item && <Notice key={idOf(item)} item={item} done={done}/>}</div>;
}
function Notice({item, done}: {item: Stored; done: () => void}) {
  const {t} = useLanguage();
  const saving = useSaving();
  return <div className="card notice">
    <p>{'accountId' in item ? t('Account archived', 'เก็บบัญชีถาวรแล้ว') : t('Category archived', 'เก็บหมวดหมู่ถาวรแล้ว')}</p>
    {!saving.problem && <button className="secondary-button" type="button" aria-busy={saving.busy} onClick={() => void saving.save(change(item, 'restore'), () => {done(); returnFocus()})}>{t('Undo', 'เลิกทำ')}</button>}
    <Trouble saving={saving}/>
  </div>;
}

/** The archived ones, each with Restore. A name that is in use again has to be changed first. */
export function ArchivedGroup<T extends Stored>({items, text}: {items: T[]; text: (item: T) => {name: string; detail: ReactNode}}) {
  const {t} = useLanguage();
  return <Group title={t('Archived', 'เก็บถาวร')} list>{items.map(item => <ArchivedRow key={idOf(item)} item={item} {...text(item)}/>)}</Group>;
}
function ArchivedRow({item, name, detail}: {item: Stored; name: string; detail: ReactNode}) {
  const {t} = useLanguage();
  const saving = useSaving();
  return <li className="row">
    <span className="row-text"><span>{name}</span><small>{detail}</small></span>
    {!saving.problem?.unknown && <button className="secondary-button" type="button" aria-label={t(`Restore ${name}`, `กู้คืน ${name}`)} aria-busy={saving.busy} onClick={() => void saving.save(change(item, 'restore'), () => returnFocus())}>{t('Restore', 'กู้คืน')}</button>}
    <Trouble saving={saving}/>
  </li>;
}
