import {Fragment, useId, useState} from 'react';
import type {Category, Kind} from './api.ts';
import {ArchivedGroup, ArchivedNotice, archiving} from './archive.tsx';
import {Sheet} from './dialogs.tsx';
import {Group, Segments, Still, SwitchRow, TextField, Trouble} from './fields.tsx';
import {type CategoryIcon, iconGroups} from './category-icons.ts';
import {Drawing, Icon, Tile} from './Icon.tsx';
import {useLanguage} from './language.tsx';
import {CHIPS, splits} from './choices.ts';
import {categoryName, useCategories} from './money.tsx';
import {SortList} from './SortList.tsx';
import {problemText, useSaving, useSession} from './session.tsx';
import {cleanName} from './typed.ts';
import {useSay} from './wording.ts';

/** The parts of the list. Work is income, but it is chosen and paid in another way. */
type Part = Kind | 'work';
const partOf = ({kind, work}: Pick<Category, 'kind' | 'work'>): Part => work ? 'work' : kind;
type CategoriesProps = {adding: boolean; setAdding: (adding: boolean) => void; /** The person is putting them in order. */ sorting: boolean; sort: (kind: Kind, categoryIds: string[]) => void};
/** One list for everybody, in the order of the person whose app this is. */
export function Categories({adding, setAdding, sorting, sort}: CategoriesProps) {
  const {language, t} = useLanguage(), say = useSay(), {send, copied} = useSession(), still = copied !== null;
  const [kind, setKind] = useState<Part>('expense');
  const [editing, setEditing] = useState<Category | null>(null), [archived, setArchived] = useState<Category | null>(null), [showArchived, setShowArchived] = useState(false);
  const name = (category: Category) => categoryName(category, language);
  /** The name in the other language, when the first one is not already it. */
  const other = ({nameEn, nameTh}: Category) => nameEn && nameTh ? <span lang={language === 'th' ? 'en' : 'th'}>{language === 'th' ? nameEn : nameTh}</span> : null;
  const all = useCategories(), sorted = all.filter(category => partOf(category) === kind);
  const live = sorted.filter(category => !category.archivedAt), old = sorted.filter(category => category.archivedAt);
  const content = (category: Category) => <><Tile category={category.icon}/><span className="row-text"><span>{name(category)}</span><small>{other(category)}</small></span></>;
  /** Work and other income are sorted apart, but are one list, in which work comes first. */
  const sortPart = (ids: string[]) => {
    const rest = (part: Part) => all.filter(category => !category.archivedAt && partOf(category) === part).map(({categoryId}) => categoryId);
    sort(kind === 'expense' ? kind : 'income', kind === 'work' ? [...ids, ...rest('income')] : kind === 'income' ? [...rest('work'), ...ids] : ids);
  };
  // It is about the last change, not about the order.
  if (sorting && archived) setArchived(null);
  return <>
    <ArchivedNotice item={archived} done={() => setArchived(null)}/>
    <Segments label={t('Kind', 'ชนิด')} value={kind} options={[['expense', t('Expense', 'รายจ่าย')], ['work', say('work')], ['income', say('income')]]} change={value => {setArchived(null); setKind(value)}}/>
    <p className="note note-above">{say(send ? 'categoriesShared' : 'sharedOnly')} {say('orderOwn')}</p>
    {sorting && live.length > 0 && <SortList key={kind} items={live.map(category => ({id: category.categoryId, name: name(category), content: content(category)}))} line={say('orderSplit')} sort={sortPart}/>}
    {!sorting && live.length > 0 && <Group list>{live.map((category, index) => <Fragment key={category.categoryId}>
      <li>{still ? <Still>{content(category)}</Still> : send ? <button className="row" type="button" onClick={() => {setArchived(null); setEditing(category)}}>{content(category)}<Icon name="next"/></button> : <div className="row">{content(category)}</div>}</li>
      {splits(live.length) && index === CHIPS - 1 && <li className="split">{say('orderSplit')}</li>}
    </Fragment>)}</Group>}
    {!live.length && <div className="card empty-state"><h2>{t('No Categories', 'ยังไม่มีหมวดหมู่')}</h2>{send && <button className="primary-button" type="button" disabled={still} onClick={() => setAdding(true)}>{t('Add Category', 'เพิ่มหมวดหมู่')}</button>}</div>}
    {!sorting && old.length > 0 && <Group><SwitchRow label={t('Show Archived', 'แสดงหมวดหมู่ที่เก็บถาวร')} on={showArchived} change={setShowArchived}/></Group>}
    {!sorting && showArchived && old.length > 0 && <ArchivedGroup items={old} text={category => ({name: name(category), detail: other(category), tile: <Tile category={category.icon}/>})}/>}
    {(adding || editing) && <CategorySheet category={editing} kind={kind} close={() => {setAdding(false); setEditing(null)}} archived={setArchived}/>}
  </>;
}

function CategorySheet({category, kind, close, archived}: {category: Category | null; kind: Part; close: () => void; archived: (category: Category) => void}) {
  const {t} = useLanguage();
  const {categories} = useSession();
  const [base, setBase] = useState(category), [newId] = useState(() => crypto.randomUUID());
  const [english, setEnglish] = useState(base?.nameEn ?? ''), [thai, setThai] = useState(base?.nameTh ?? ''), [icon, setIcon] = useState(base?.icon ?? '');
  const saving = useSaving(), {problem} = saving;
  const settled = !saving.pending && problem?.code !== 'version_conflict';
  const change = (set: (value: string) => void) => (value: string) => {if (!saving.pending) {set(value); if (settled) saving.clear()}};
  const newIcon = icon !== (base?.icon ?? ''), nameEn = cleanName(english) || null, nameTh = cleanName(thai) || null, changed = nameEn !== (base?.nameEn ?? null) || nameTh !== (base?.nameTh ?? null) || newIcon;
  const inField = problem?.field === 'nameEn' || problem?.field === 'nameTh';
  const error = (field: string) => problem && problem.field === field ? problemText(problem, t) : null;
  const submit = () => {
    if (base && !changed) return close();
    void saving.save(base ? {operation: 'category.update', data: {categoryId: base.categoryId, nameEn, nameTh, ...(newIcon && {icon})}, expectedVersion: base.version}
      : {operation: 'category.create', data: {categoryId: newId, kind: kind === 'work' ? 'income' : kind, ...(kind === 'work' && {work: true}), nameEn, nameTh, ...(newIcon && {icon})}}, close);
  };
  const latest = () => {
    const now = categories.find(item => item.categoryId === base?.categoryId);
    if (!now) return;
    if (now.archivedAt) {archived(now); close(); return;}
    setBase(now);
    setEnglish(now.nameEn ?? '');
    setThai(now.nameTh ?? '');
    setIcon(now.icon);
  };
  const title = base ? t('Edit Category', 'แก้ไขหมวดหมู่') : kind === 'expense' ? t('Add Expense Category', 'เพิ่มหมวดหมู่รายจ่าย') : kind === 'work' ? t('Add Work Category', 'เพิ่มหมวดหมู่งาน') : t('Add Income Category', 'เพิ่มหมวดหมู่รายรับ');
  return <Sheet shared title={title} action={t('Save', 'บันทึก')} ready={(nameEn ?? nameTh) !== null && settled || saving.busy} busy={saving.busy} changed={changed && !saving.pending} close={close} submit={submit}>
    {!inField && <Trouble saving={saving} loadLatest={latest}/>}
    <Group note={t('Enter at least one.', 'กรอกอย่างน้อยหนึ่งช่อง')}>
      <TextField label={t('English Name', 'ชื่อภาษาอังกฤษ')} value={english} maxLength={40} lang="en" first={!base} error={error('nameEn')} change={change(setEnglish)}/>
      <TextField label={t('Thai Name', 'ชื่อภาษาไทย')} value={thai} maxLength={40} lang="th" error={error('nameTh')} change={change(setThai)}/>
    </Group>
    <IconChoice value={icon} change={change(setIcon)}/>
    {base && <Group><button className="row row-action" type="button" disabled={!settled || saving.busy} onClick={() => void saving.save(archiving(base), record => {archived(record as Category); close()})}>{t('Archive Category', 'เก็บหมวดหมู่ถาวร')}</button></Group>}
  </Sheet>;
}

/** All icons at once, so choosing one takes one tap. The first row names the one that is chosen. */
function IconChoice({value, change}: {value: string; change: (icon: string) => void}) {
  const {t} = useLanguage(), say = useSay(), name = useId(), names = iconGroups.flatMap(({icons}) => Object.entries(icons)), chosen = names.find(([icon]) => icon === value)?.[1];
  return <Group>
    <div className="row"><Tile category={value}/><span className="row-text">{say('icon')}</span><span className="row-value">{chosen ? t(...chosen) : say('noIcon')}</span></div>
    <fieldset className="icon-choices">
      <legend className="visually-hidden">{say('icon')}</legend>
      {iconGroups.map(({label, icons}) => <Fragment key={label[0]}><h3>{t(...label)}</h3>{(Object.keys(icons) as CategoryIcon[]).map(icon => <label key={icon}><input type="radio" name={name} aria-label={t(...icons[icon] ?? label)} checked={icon === value} onChange={() => change(icon)}/><Drawing category={icon}/></label>)}</Fragment>)}
    </fieldset>
  </Group>;
}
