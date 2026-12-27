import {type CSSProperties, type ReactNode, useEffect, useId, useRef, useState} from 'react';
import {type Amount, BAHT, NO_AMOUNT, SATANG} from './amount.ts';
import type {Budget, BudgetMonth, Category, Change, Problem} from './api.ts';
import {readMonth, useInOrder, useWhole} from './Budgets.tsx';
import {leaveControl, Sheet} from './dialogs.tsx';
import {AmountInput, Group, Trouble, useAmountProblem} from './fields.tsx';
import {Tile} from './Icon.tsx';
import {useLanguage} from './language.tsx';
import {categoryName, Spoken, useLedger} from './money.tsx';
import {FIRST_MONTH, monthLater, monthText} from './months.ts';
import {type Saving, useFor, useSaving, useSession} from './session.tsx';
import {useSay} from './wording.ts';

/** A category with what is saved for it and what its field says. */
type Line = {category: Category; budget: number | null; budgetId: string | null; version: number | null; until: string | null; newId: string; value: Amount};
const isChanged = ({budget, value}: Line) => value.problem !== null || value.units !== budget;
const isUsable = ({value: {units, problem}}: Line) => !problem && (units === null || (units > 0 && units % SATANG === 0));

type BudgetSheetProps = {
  figures: BudgetMonth; /** The one category to change, instead of all of them. */ only?: string;
  close: () => void; saved: (month: string) => void; /** `amount` is what the budget was until now. */ ended: (record: Budget, amount: number) => void;
};
/** Sets what is meant to be spent from a month on. Each category is a change of its own, sent one after the other. */
export function BudgetSheet({figures, only, close, saved, ended}: BudgetSheetProps) {
  const {language, t} = useLanguage(), say = useSay(), {read} = useSession(), {categories, toField, baht, nameOf} = useLedger(), inOrder = useInOrder(), saving = useSaving(), {problem} = saving, {month} = figures, name = monthText(month, language);
  const line = (category: Category, from: BudgetMonth): Line => {
    const {budget = null, budgetId = null, version = null, until = null} = from.categories.find(item => item.categoryId === category.categoryId) ?? {};
    return {category, budget, budgetId, version, until, newId: crypto.randomUUID(), value: budget === null ? NO_AMOUNT : toField(budget, BAHT)};
  };
  // An archived category is here only as long as it has a budget, so that this can be ended.
  const [lines, setLines] = useState(() => inOrder(categories.filter(item => only ? item.categoryId === only : item.kind === 'expense' && (!item.archivedAt || figures.categories.some(({categoryId, budget}) => categoryId === item.categoryId && budget !== null)))).map(item => line(item, figures)));
  const [sending, setSending] = useState(false), [at, setAt] = useState<string | null>(null), [some, setSome] = useState(false), [ending, setEnding] = useState(false), [failed, setFailed] = useState(false), [first] = useState(() => lines.every(({budget}) => budget === null));
  const whole = useWhole(), running = useRef(false), open = useRef(true), before = useBefore(month);
  useEffect(() => {open.current = true; return () => {open.current = false}}, []);
  const settled = !saving.pending && problem?.code !== 'version_conflict' && problem?.code !== 'budget_exists';
  const type = (id: string, value: Amount) => {
    // What is being sent, or may have been saved, stays as it was when Save was tapped.
    if (running.current || saving.pending) return;
    setLines(known => known.map(item => item.category.categoryId === id ? {...item, value} : item));
    setFailed(false);
    if (settled && id === at) {saving.clear(); setAt(null)}
  };
  /** Runs one thing at a time, whatever is tapped meanwhile. */
  const alone = async <T,>(work: () => Promise<T>): Promise<T | null> => {
    if (running.current) return null;
    running.current = true;
    setSending(true);
    try { return await work(); } finally { running.current = false; setSending(false); }
  };
  const changeOf = ({category: {categoryId}, budgetId, version, newId, value: {units}}: Line): Change => budgetId && version ? {operation: 'budget.update', data: {budgetId, amount: units}, expectedVersion: version}
    : {operation: 'budget.create', data: {budgetId: newId, categoryId, month, amount: units}};
  /** What was saved is no longer a change, so whatever happens to the others, it is not sent again. */
  const settle = ({budgetId, categoryId, version, amount}: Budget) => setLines(known => known.map(item => item.category.categoryId === categoryId ? {...item, budgetId, version, budget: amount} : item));
  /** Sends the changes that are on the screen now. One without an answer is the first of them, because the fields are locked until it has one. It stops at the first that fails, or when the sheet has gone. */
  const send = () => alone(async (): Promise<Problem | null> => {
    const todo = lines.filter(isChanged);
    setFailed(false);
    setEnding(false);
    for (const [index, item] of todo.entries()) {
      setAt(item.category.categoryId);
      const refused = await saving.save(changeOf(item), record => settle(record as Budget));
      if (refused) {if (index) setSome(true); return refused;}
      if (!open.current) return null;
    }
    close();
    saved(month);
    return null;
  });
  const end = () => alone(async () => {
    const [item] = lines, amount = item.budget;
    if (amount === null) return;
    setAt(item.category.categoryId);
    setEnding(true);
    await saving.save(changeOf({...item, value: NO_AMOUNT}), record => {if (open.current) {close(); ended(record as Budget, amount)}});
  });
  /** Loads what is there now. What was typed in other fields stays: if those were changed elsewhere, too, saving says so. */
  const latest = () => void alone(async () => {
    try {
      const now = await readMonth(read)(month);
      setLines(known => known.map(item => item.category.categoryId === at || !isChanged(item) ? line(item.category, now) : item));
      setAt(null);
    } catch { setFailed(true); }
  });
  const changed = lines.filter(isChanged), left = saving.pending ? changed.filter(({category}) => category.categoryId !== at) : changed, total = baht(lines.filter(isUsable).reduce((sum, {value: {units}}) => sum + (units ?? 0), 0));
  const submit = () => {if (changed.length) void send(); else close()};
  // Trying again is for what was asked: to end the budget, or to save the one without an answer and then the others.
  const again: Saving = {...saving, retry: () => ending ? alone(saving.retry) : send()};
  // Of everything in this form, one line: whose changes are among it.
  const others = [...new Set(lines.map(({category}) => figures.categories.find(({categoryId}) => categoryId === category.categoryId)?.changedBy).filter(id => id != null))].map(nameOf).join(', ');
  const fields = <Group title={only && categoryName(lines[0].category, language)}>
    {lines.map((item, index) => {
      const id = item.category.categoryId, spent = before.figures?.categories.find(({categoryId}) => categoryId === id)?.spent ?? 0;
      return <BudgetField key={id} line={item} label={only ? say('perMonth') : categoryName(item.category, language)} first={index === 0 && (first || (only !== undefined && 'all'))} later={item.until !== null && (Boolean(only) || isChanged(item)) ? monthText(item.until, language) : null}
        before={before.figures ? {text: whole('spentIn', {month: before.name, amount: baht(spent).text}), spoken: say('spentIn', {month: before.name, amount: baht(spent).spoken})} : before.failed ? null : {text: '\u00a0', spoken: ''}}
        trouble={id === at ? again : null} latest={latest} change={value => type(id, value)}/>;
    })}
    {!only && <div className="row fact"><span className="row-text">{say('budgetTotal')}</span><span className="row-value figure"><Spoken text={total.text} spoken={total.spoken}/></span></div>}
  </Group>;
  return <Sheet title={say(only ? first ? 'setBudget' : 'editBudget' : first ? 'setBudgets' : 'editBudgets')} action={t('Save', 'บันทึก')} ready={lines.every(isUsable) && settled || sending} busy={sending} changed={left.length > 0} close={close} submit={submit}>
    {some && problem && <div className="trouble" role="alert"><p>{say('partlySaved')}</p></div>}
    {failed && <div className="trouble" role="alert"><p>{say('budgetsFailed')}</p></div>}
    <p className="note note-above"><span>{say('appliesFrom', {month: name})}</span><span>{say('leaveEmpty')}</span></p>
    {fields}
    {others && <p className="note history">{say('changedBy', {name: others})}</p>}
    {only && lines[0].budget !== null && <Group><button className="row row-action row-destructive" type="button" disabled={!settled || sending} onClick={() => void end()}>{say('endBudget', {month: name})}</button></Group>}
  </Sheet>;
}
/** What was spent the month before, as a guide. Without it nothing is missing. */
function useBefore(month: string) {
  const {read} = useSession(), {language} = useLanguage(), earlier = month > FIRST_MONTH ? monthLater(month, -1) : null, ask = useRef(read), [state, setState] = useState<{figures: BudgetMonth | null; failed: boolean}>({figures: null, failed: !earlier});
  useEffect(() => {
    let here = true;
    if (earlier) readMonth(ask.current)(earlier).then(figures => {if (here) setState({figures, failed: false})}, () => {if (here) setState({figures: null, failed: true})});
    return () => {here = false};
  }, [earlier]);
  return {...state, name: earlier ? monthText(earlier, language, 'name') : ''};
}

type BudgetFieldProps = {line: Line; label: string; first: boolean | 'all'; before: {text: ReactNode; spoken: string} | null; later: string | null; trouble: Saving | null; latest: () => void; change: (value: Amount) => void};
function BudgetField({line: {category, value}, label, first, before, later, trouble, latest, change}: BudgetFieldProps) {
  const say = useSay(), {exponent} = useLedger(), id = useId(), unclear = useAmountProblem()(value), problem = unclear ?? (value.units === null ? null : value.units % SATANG ? say('budgetWhole') : value.units === 0 ? say('budgetZero') : null);
  return <div className="row field amount-field budget-field">
    <Tile category={category.icon}/>
    <span className="row-text"><label htmlFor={id}>{label}</label>{before && <small id={`${id}-before`}><Spoken text={before.text} spoken={before.spoken}/></small>}</span>
    <span className="amount-value" style={{'--chars': value.text.length} as CSSProperties}><AmountInput id={id} value={value} exponent={exponent(BAHT)} whole first={first} describedBy={[problem && `${id}-error`, before?.spoken && `${id}-before`, later && `${id}-later`].filter(Boolean).join(' ') || undefined} change={change}/><span className="row-value">{BAHT}</span></span>
    {problem && <p className="row-error" id={`${id}-error`} role="alert">{problem}</p>}
    {later && <p className="row-note" id={`${id}-later`}>{say('laterStays', {month: later})}</p>}
    {trouble && <Trouble saving={trouble} loadLatest={latest}/>}
  </div>;
}

/** Says that a budget has ended and offers to undo it: from the same month on it is again what it was. */
export function BudgetEnded({budget: {budgetId, month, version}, amount, restored}: {budget: Budget; amount: number; restored: () => void}) {
  const {language, t} = useLanguage(), say = useSay(), saving = useSaving(), about = useFor();
  return <div className="card notice">
    <p>{about(say('budgetEnded', {month: monthText(month, language)}))}</p>
    {!saving.problem && <button className="secondary-button" type="button" aria-busy={saving.busy} onClick={() => void saving.save({operation: 'budget.update', data: {budgetId, amount}, expectedVersion: version}, () => leaveControl(restored))}>{t('Undo', 'เลิกทำ')}</button>}
    <Trouble saving={saving}/>
  </div>;
}
