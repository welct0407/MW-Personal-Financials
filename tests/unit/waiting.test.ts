import assert from 'node:assert/strict';
import {test} from 'node:test';
import type {Data} from '../../apps/pwa/src/data.ts';
import type {Account, Category, Command, Rate, Transaction} from '../../apps/pwa/src/records.ts';
import {asTransaction, beginTry, COPY_FORMAT, type Copy, copyOf, countPerson, type Device, deleteEntry, dropCopy, editEntry, type FormRecord, forgetPerson, formRecord, hintFrom, inOrder, isUnpaid, type Kept, keepCopy, keepEntry, keepForm, keepPair, listWaiting, openEntry, type Pair, readForm, refuseTry, removeForm, restoreEntry, sendWaiting, settleTry, usableCopy, type Waiting, withPair, type Write} from '../../apps/pwa/src/waiting.ts';

/** The same as the database in the browser, in memory: what is decided on is a copy, and a change is done as a whole or not at all. */
function memoryDevice(): Device & {kept: Kept} {
  const device = {
    kept: {form: null, waiting: []} as Kept,
    change: async <T>(decide: (kept: Kept) => Write<T>): Promise<T> => {
      await Promise.resolve();
      const {put = [], remove = [], form, result} = decide(structuredClone(device.kept)), gone = new Set([...remove, ...put.map(({transactionId}) => transactionId)]);
      device.kept = structuredClone({form: form === undefined ? device.kept.form : form, waiting: [...device.kept.waiting.filter(({transactionId}) => !gone.has(transactionId)), ...put]});
      return result;
    },
  };
  return device;
}
/** Everything about losing, doubling and mixing up holds for expenses, for income, and for both in one list. */
const KINDS: [name: string, kindOf: (id: string) => 'expense' | 'income'][] = [['expenses', () => 'expense'], ['income', () => 'income'], ['both', id => id.charCodeAt(0) % 2 ? 'expense' : 'income']];
let kindOf = KINDS[0][1];
const each = (title: string, run: () => Promise<void>) => {for (const [name, of] of KINDS) test(`${title} (${name})`, () => {kindOf = of; return run()})};
const labels = {account: 'Card', currency: 'THB', nameEn: 'Food', nameTh: null, icon: 'food'};
const data = (id: string, more: object = {}): Waiting['data'] => ({transactionId: id, kind: kindOf(id), occurredOn: '2026-12-24', accountId: 'a1', note: null, categoryId: 'c1', originalCurrency: 'THB', originalAmount: 18_000, accountAmount: 18_000, bahtAmount: 18_000, isEstimate: false, ...more});
const typed = (id: string, more: object = {}) => ({transactionId: id, requestId: `r-${id}`, data: data(id, more), labels});
const only = async (device: Device, id: string, uid = 'alex') => (await listWaiting(device, uid)).entries.find(entry => entry.transactionId === id);
const must = async (device: Device, id: string) => {const entry = await only(device, id); assert.ok(entry); return entry};
const date = {code: 'invalid_request', field: 'occurredOn'};
/** One entry in each state. */
async function three() {
  const device = memoryDevice();
  for (const id of ['w', 'm', 'r']) await keepEntry(device, 'alex', typed(id), 'waiting');
  await beginTry(device, 'alex', 'm');
  await refuseTry(device, (await beginTry(device, 'alex', 'r')) as Waiting, date);
  return device;
}

each('an entry goes from waiting to maybe with a try, and from there only by an answer', async () => {
  const device = await three(), states = async () => (await listWaiting(device, 'alex')).entries.map(({transactionId, state}) => transactionId + state).join(' ');
  assert.equal(await states(), 'wwaiting mmaybe rrefused');
  // Another try of one that may have been sent is the same request. A refused one is not tried.
  assert.deepEqual([(await beginTry(device, 'alex', 'm'))?.requestId, await beginTry(device, 'alex', 'r'), await beginTry(device, 'alex', 'none')], ['r-m', null, null]);
  // Without a try there is nothing to refuse, and an answer to another request means nothing here.
  await refuseTry(device, await must(device, 'w'), date);
  await refuseTry(device, {...await must(device, 'm'), requestId: 'other'}, date);
  await settleTry(device, {...await must(device, 'm'), requestId: 'other'});
  assert.equal(await states(), 'wwaiting mmaybe rrefused');
  assert.deepEqual((await must(device, 'r')).problem, date);
  await settleTry(device, await must(device, 'm'));
  assert.equal(await states(), 'wwaiting rrefused');
});
each('one that may have been sent cannot be opened, edited or deleted', async () => {
  const device = await three(), entry = await must(device, 'm'), before = structuredClone(device.kept);
  for (const outcome of [await openEntry(device, 'alex', 'm'), await editEntry(device, entry, {data: data('m', {note: 'x'}), labels}), await deleteEntry(device, entry)]) assert.deepEqual([outcome.done, 'why' in outcome && outcome.why], [null, 'locked']);
  // Nor does Undo bring back one that was never deleted by a person.
  await settleTry(device, entry);
  await restoreEntry(device, entry);
  assert.equal(await only(device, 'm'), undefined);
  assert.deepEqual(device.kept.waiting, before.waiting.filter(({transactionId}) => transactionId !== 'm'));
});
each('an edit keeps the request id while nothing was sent, and is a new request after a refusal. The transaction stays the same one', async () => {
  const device = await three();
  for (const [id, keeps] of [['w', true], ['r', false]] as const) {
    const outcome = await editEntry(device, await must(device, id), {data: data('another', {note: 'Tea'}), labels}), entry = await must(device, id);
    assert.ok(outcome.done);
    assert.deepEqual([entry.state, entry.problem, entry.data.note, entry.data.transactionId, entry.requestId === `r-${id}`], ['waiting', null, 'Tea', id, keeps]);
  }
});
each('of two changes to one entry one wins, and the other is told what became of it', async () => {
  const device = await three(), before = await must(device, 'w'), edit = (note: string) => editEntry(device, before, {data: data('w', {note}), labels});
  const [one, two] = await Promise.all([edit('One'), edit('Two')]);
  assert.ok(one.done);
  assert.deepEqual([two.done, 'why' in two && two.why, 'entry' in two && two.entry?.data.note], [null, 'changed', 'One']);
  const now = await must(device, 'w'), [tried, late] = await Promise.all([beginTry(device, 'alex', 'w'), editEntry(device, now, {data: data('w', {note: 'Late'}), labels})]);
  assert.deepEqual([tried?.state, 'why' in late && late.why, (await must(device, 'w')).data.note], ['maybe', 'locked', 'One']);
  await settleTry(device, now);
  const gone = await editEntry(device, now, {data: data('w', {note: 'Later'}), labels});
  assert.deepEqual(['why' in gone && gone.why, await only(device, 'w')], ['gone', undefined]);
});
each('a deleted entry comes back as it was, once', async () => {
  const device = await three(), entry = await must(device, 'w'), outcome = await deleteEntry(device, entry);
  assert.deepEqual([outcome.done, await only(device, 'w')], [entry, undefined]);
  await restoreEntry(device, entry);
  await restoreEntry(device, {...entry, data: data('w', {note: 'Twice'})});
  assert.deepEqual(await must(device, 'w'), entry);
});

const record = ({data: {transactionId}}: Command) => ({transactionId}) as unknown as Transaction;
/** A run against an API that answers as told: by default everything is saved. */
async function send(device: Device, {answer = record, uid = 'alex', token = async () => 'token', held = () => false}: {answer?: (command: Command) => Transaction | {status: number; code: string; field?: string}; uid?: string; token?: () => Promise<string>; held?: (id: string) => boolean} = {}) {
  const sent: Command[] = [], shown: (string | null)[] = [];
  const run = await sendWaiting({device, uid, held, token, told: id => {shown.push(id)}, problemOf: error => error as {status: number; code: string},
    send: async command => {sent.push(structuredClone(command)); const said = answer(command); if ('status' in said) throw said; return said}});
  return {...run, saved: run.saved.map(record => 'transactionId' in record ? record.transactionId : record.workId), sent, ids: sent.map(({data}) => data.transactionId), shown};
}
async function several(...ids: string[]) {
  const device = memoryDevice();
  for (const id of ids) await keepEntry(device, 'alex', typed(id), 'waiting');
  return device;
}

each('a run sends in the order typed, one after the other, exactly what was kept', async () => {
  const device = await several('b', 'a', 'c'), run = await send(device);
  assert.deepEqual([run.ids, run.saved, run.refused, run.stopped, run.shown], [['b', 'a', 'c'], ['b', 'a', 'c'], 0, false, ['b', 'a', 'c', null]]);
  assert.deepEqual(run.sent[0], {requestId: 'r-b', operation: 'transaction.create', data: data('b')});
  assert.deepEqual(device.kept.waiting, []);
});
each('each answer has its consequence', async () => {
  for (const status of [400, 404, 409, 413, 415]) {
    const device = await several('a', 'b'), run = await send(device, {answer: command => command.data.transactionId === 'a' ? {status, code: 'no', field: 'occurredOn'} : record(command)});
    assert.deepEqual([run.refused, run.saved, run.stopped], [1, ['b'], false], String(status));
    const entry = await must(device, 'a');
    assert.deepEqual([entry.state, entry.problem], ['refused', {code: 'no', field: 'occurredOn'}]);
    assert.deepEqual((await send(device)).sent, []);
  }
  for (const [status, code] of [[0, 'no_answer'], [408, 'x'], [429, 'x'], [500, 'x'], [503, 'busy'], [401, 'session_invalid'], [403, 'not_allowed'], [403, 'origin_not_allowed']] as const) {
    const device = await several('a', 'b'), run = await send(device, {answer: () => ({status, code})});
    assert.deepEqual([run.ids, run.saved, run.refused, run.stopped], [['a'], [], 0, true], code);
    assert.deepEqual([(await must(device, 'a')).state, (await must(device, 'b')).state], ['maybe', 'waiting']);
    // The same request goes out again, and before the others.
    const again = await send(device);
    assert.deepEqual([again.sent[0].requestId, again.saved], ['r-a', ['a', 'b']]);
  }
});
each('without a token nothing has left the device, so nothing is locked', async () => {
  const device = await several('a'), run = await send(device, {token: async () => {throw new Error('offline')}});
  assert.deepEqual([run.sent, run.stopped, (await must(device, 'a')).state], [[], true, 'waiting']);
});
each('the entry is written down as tried before the request leaves', async () => {
  const device = await several('a');
  let state = '';
  await send(device, {answer: command => {state = device.kept.waiting[0].state; return record(command)}});
  assert.equal(state, 'maybe');
});
each('one that is open in this tab is left out, also when it was opened a moment ago', async () => {
  const device = await several('a', 'b');
  assert.deepEqual([(await send(device, {held: id => id === 'a'})).ids, (await must(device, 'a')).state], [['b'], 'waiting']);
  // Opened while the token was on its way.
  let open = false;
  assert.deepEqual([(await send(device, {held: () => open, token: async () => {open = true; return 'token'}})).sent, (await must(device, 'a')).state], [[], 'waiting']);
});
each("nothing of another person, and nothing a newer version wrote, is shown or sent, and nothing of it is lost", async () => {
  const device = await several('a');
  await keepEntry(device, 'sam', typed('s'), 'waiting');
  const later = {...await must(device, 'a'), transactionId: 'new', schema: 3};
  device.kept.waiting.push(later);
  const {entries, newer} = await listWaiting(device, 'alex');
  assert.deepEqual([entries.map(({transactionId}) => transactionId), newer], [['a'], 1]);
  assert.deepEqual((await send(device)).ids, ['a']);
  assert.equal((await openEntry(device, 'alex', 's')).done, null);
  assert.deepEqual(device.kept.waiting.map(({transactionId}) => transactionId), ['s', 'new']);
});

const user = {userId: 'u1', displayName: 'Alex', email: 'alex@example.test', defaultCurrency: 'JPY', language: 'en' as const, isSuper: true, version: 3};
const accounts: Account[] = [
  {accountId: 'a1', name: 'Card', accountType: 'card', ownerUserId: 'u1', currency: 'THB', archivedAt: null, version: 4, balance: -77_777, bahtValue: 88_888, rateOn: '2026-12-20', lastUsedAt: '2026-12-24T10:00:00Z', hasOpening: true},
  {accountId: 'a2', name: 'Old', accountType: 'bank', ownerUserId: 'u1', currency: 'THB', archivedAt: '2026-12-01T00:00:00Z', version: 1, balance: 1},
  {accountId: 'a3', name: 'Theirs', accountType: 'bank', ownerUserId: 'u2', currency: 'THB', archivedAt: null, version: 1}];
const category = (categoryId: string, more: Partial<Category> = {}): Category => ({categoryId, kind: 'expense', nameEn: categoryId, nameTh: null, sortOrder: 1, work: false, icon: 'food', archivedAt: null, version: 9, recentCount: 2, ...more});
const categories = [category('Food'), category('Gone', {archivedAt: '2026-12-01T00:00:00Z'}), category('Salary', {kind: 'income'}), category('Work one', {kind: 'income', work: true})];
const rate: Rate = {rateId: 'rate-1', currency: 'JPY', rateOn: '2026-12-20', currencyAmount: 1_000, bahtAmount: 23_500, source: null, removedAt: null, version: 1};
const currencies = [{code: 'THB', exponent: 2, nameEn: 'Thai baht', nameTh: 'บาทไทย', extra: 'x'}];
const source = {user, accounts, categories, currencies, rates: [rate, {...rate, rateId: 'rate-3', rateOn: '2026-12-18', source: 'bot' as const}, {...rate, rateId: 'rate-2', rateOn: '2026-12-01', removedAt: '2026-12-02T00:00:00Z'}], netWorth: {total: 99_999, rateOn: null, withoutRate: []}, people: [{userId: 'u2', displayName: 'Sam', canView: true}], estimateCount: 66_666};
test('the form data has exactly what the form needs, whatever else is known', () => {
  assert.deepEqual(formRecord('alex', source, null, '2026-12-24T12:00:00Z'), {
    uid: 'alex', schema: 1, savedAt: '2026-12-24T12:00:00Z', person: {userId: 'u1', defaultCurrency: 'JPY', language: 'en'},
    accounts: [{accountId: 'a1', name: 'Card', accountType: 'card', currency: 'THB', lastUsedAt: '2026-12-24T10:00:00Z'}],
    categories: [{categoryId: 'Food', nameEn: 'Food', nameTh: null, icon: 'food', sortOrder: 1, recentCount: 2}],
    currencies: [{code: 'THB', exponent: 2, nameEn: 'Thai baht', nameTh: 'บาทไทย'}],
    rates: [{currency: 'JPY', rateOn: '2026-12-20', currencyAmount: 1_000, bahtAmount: 23_500}, {currency: 'JPY', rateOn: '2026-12-18', currencyAmount: 1_000, bahtAmount: 23_500, source: 'bot'}], pairs: [], defaultAccountId: null, incomeCategories: [{categoryId: 'Salary', nameEn: 'Salary', nameTh: null, icon: 'food', sortOrder: 1, recentCount: 2}, {categoryId: 'Work one', nameEn: 'Work one', nameTh: null, icon: 'food', sortOrder: 1, recentCount: 2, work: true}]});
});
/* ---------- The copy of the figures ---------- */

const NOW = new Date(2026, 11, 24, 12), ago = (seconds: number) => new Date(NOW.getTime() - seconds * 1_000), DAY = 24 * 3_600;
/** Everything the app knows after a load, with what must never be kept: marked so that a test finds it wherever it ends up. */
const loaded = {
  user: {userId: 'u1', displayName: 'Pat', email: 'SECRET@example.test', defaultCurrency: 'JPY', defaultAccountId: 'a1', language: 'en', isSuper: true, version: 3, token: 'SECRET'}, people: [{userId: 'u2', displayName: 'Sam', canView: true, email: 'SECRET'}], viewers: [{displayName: 'SECRET'}],
  currencies: [{code: 'THB', exponent: 2, nameEn: 'Thai baht', nameTh: 'บาทไทย', rate: 'SECRET'}],
  accounts: [{accountId: 'a1', name: 'Card', accountType: 'card', ownerUserId: 'u1', currency: 'THB', logo: 'data:image/png;base64,AAAA', archivedAt: null, version: 2, balance: -4_200, bahtValue: -4_200, rateOn: null, lastUsedAt: '2026-12-24T10:00:00Z', hasOpening: false, extra: 'SECRET'}],
  categories: [{categoryId: 'c1', kind: 'expense', nameEn: 'Food', nameTh: null, sortOrder: 1, work: false, icon: 'food', archivedAt: null, version: 1, recentCount: 2, extra: 'SECRET'}], order: {expense: ['c1'], income: [], other: ['SECRET']},
  netWorth: {total: -4_200, rateOn: null, withoutRate: [], loan: 'SECRET'}, loan: {profit: 'SECRET'}, budgets: 'SECRET',
} as unknown as Data;
const month = {month: '2026-12', expenses: [{categoryId: 'c1', amount: 4_200, count: 1}], income: [], extra: 'SECRET'};
const bought = {transactionId: 't1', kind: 'expense', ownerUserId: 'u1', counterpartyUserId: null, occurredOn: '2026-12-24', categoryId: 'c1', originalCurrency: 'THB', originalAmount: 4_200, bahtAmount: 4_200, isEstimate: false, merchant: 'Tea', note: 'SECRET', voidedAt: null, version: 1, createdAt: '2026-12-24T10:00:00Z',
  entries: [{lineNo: 1, accountId: 'a1', amount: -4_200, extra: 'SECRET'}], enteredBy: 'SECRET', changedBy: 'SECRET'} as unknown as Transaction;
const copied = (at = NOW) => copyOf(loaded, month, [bought], at);
/** What the device has of this person, with this copy. */
const holding = (copy: unknown, more: Partial<FormRecord> = {}): FormRecord => ({...formRecord('alex', source, null), defaultAccountId: 'a1', copy: copy as Copy, ...more});

test('the copy has exactly what the first screens show, whatever else is known', () => {
  const copy = copied();
  assert.deepEqual(copy, {
    format: COPY_FORMAT, answeredAt: NOW.toISOString(), user: {userId: 'u1', displayName: 'Pat', defaultCurrency: 'JPY', defaultAccountId: 'a1', language: 'en', isSuper: true, version: 3}, people: [{userId: 'u2', displayName: 'Sam', canView: true}],
    currencies: [{code: 'THB', exponent: 2, nameEn: 'Thai baht', nameTh: 'บาทไทย'}],
    accounts: [{accountId: 'a1', name: 'Card', accountType: 'card', ownerUserId: 'u1', currency: 'THB', logo: 'data:image/png;base64,AAAA', archivedAt: null, version: 2, balance: -4_200, bahtValue: -4_200, rateOn: null, lastUsedAt: '2026-12-24T10:00:00Z', hasOpening: false}],
    categories: [{categoryId: 'c1', kind: 'expense', nameEn: 'Food', nameTh: null, sortOrder: 1, work: false, icon: 'food', archivedAt: null, version: 1, recentCount: 2}], order: {expense: ['c1'], income: []},
    netWorth: {total: -4_200, rateOn: null, withoutRate: []}, month: {month: '2026-12', expenses: [{categoryId: 'c1', amount: 4_200, count: 1}], income: []},
    transactions: [{transactionId: 't1', kind: 'expense', ownerUserId: 'u1', counterpartyUserId: null, occurredOn: '2026-12-24', categoryId: 'c1', originalCurrency: 'THB', originalAmount: 4_200, bahtAmount: 4_200, merchant: 'Tea', version: 1, createdAt: '2026-12-24T10:00:00Z', entries: [{lineNo: 1, accountId: 'a1', amount: -4_200}]}],
  });
  assert.doesNotMatch(JSON.stringify(copy), /SECRET/);
});
test('the copy is shown for a day, to the person whom the sign-in remembers, and never under the name of another month', () => {
  const shown = (form: FormRecord | null, remembered: string | null = 'alex', now = NOW) => usableCopy(form, remembered, now);
  const opened = shown(holding(copied()));
  assert.deepEqual([opened?.answeredAt, opened?.month?.month, opened?.data.netWorth.total, opened?.data.user.email, opened?.data.viewers, opened?.transactions.map(({merchant, note, voidedAt}) => [merchant, note, voidedAt])], [NOW, '2026-12', -4_200, '', [], [['Tea', null, null]]]);
  // One from before the value in baht was kept is still a copy. What it was worth is not known.
  const {bahtAmount, ...without} = copied().transactions[0], before = {...copied(), transactions: [without]} as unknown as ReturnType<typeof copied>;
  assert.deepEqual([bahtAmount, opened?.transactions[0].bahtAmount, shown(holding(before))?.transactions[0].bahtAmount], [4_200, 4_200, null]);
  // Nor does one from before the logos lose anything else.
  const {logo, ...plain} = copied().accounts[0];
  assert.deepEqual([opened?.data.accounts[0].logo, shown(holding({...copied(), accounts: [plain]}))?.data.accounts], [logo, [plain]]);
  assert.equal(shown(holding({...copied(), accounts: [{...plain, logo: 5}]})), null);
  assert.ok(shown(holding(copied(ago(DAY)))));
  assert.ok(shown(holding(copied(ago(-60)))));
  for (const [why, form, remembered] of [
    ['more than a day old', holding(copied(ago(DAY + 1))), 'alex'], ['from the future', holding(copied(ago(-61))), 'alex'], ['another person', holding(copied()), 'sam'], ['nobody is remembered', holding(copied()), null], ['nobody is remembered', holding(copied()), ''],
    ['nothing there', null, 'alex'], ['no copy', {...formRecord('alex', source, null)}, 'alex'], ['another version of the rest', holding(copied(), {schema: 2}), 'alex'],
  ] as const) assert.equal(shown(form, remembered), null, why);
  // Another month than it was: everything but that month.
  const later = shown(holding(copied()), 'alex', new Date(2027, 0, 1, 0, 30));
  assert.equal(later, null, 'more than a day later');
  const eve = new Date(2026, 11, 31, 23, 50), next = shown(holding(copied(eve)), 'alex', new Date(2027, 0, 1, 0, 10));
  assert.deepEqual([next?.month, next?.data.accounts.length, next?.transactions.length], [null, 1, 1]);
});
test('a copy that is damaged or of another form is no copy, and nothing goes wrong over it', () => {
  const good = copied(), wrong: [string, unknown][] = [
    ['another format', {...good, format: COPY_FORMAT + 1}], ['no person', {...good, user: null}], ['no id', {...good, user: {...good.user, userId: undefined}}], ['no list', {...good, accounts: {}}], ['nothing in a list', {...good, transactions: [null]}],
    ['a text for an amount', {...good, accounts: [{...good.accounts[0], balance: '1'}]}], ['no day', {...good, transactions: [{...good.transactions[0], occurredOn: 'soon'}]}], ['no lines', {...good, transactions: [{...good.transactions[0], entries: undefined}]}], ['no time', {...good, answeredAt: 'x'}], ['a text', 'x'], ['a number', 1], ['nothing', null],
  ];
  for (const [why, copy] of wrong) assert.equal(usableCopy(holding(copy), 'alex', NOW), null, why);
});
test('a setting that was changed last counts, also when the copy is from before', () => {
  const form = holding(copied(), {defaultAccountId: null, order: {income: ['i1']}});
  form.person = {...form.person, defaultCurrency: 'EUR', language: 'th'};
  const opened = usableCopy(form, 'alex', NOW);
  assert.deepEqual([opened?.data.user.defaultCurrency, opened?.data.user.language, opened?.data.user.defaultAccountId, opened?.data.order], ['EUR', 'th', null, {expense: ['c1'], income: ['i1']}]);
});
test('only the latest copy of the person whose device it is stays, and one that is too old goes without the rest', async () => {
  const device = memoryDevice(), form = () => device.kept.form, at = () => form()?.copy?.answeredAt;
  // Without form data the person has been signed out.
  await keepCopy(device, 'alex', copied());
  assert.equal(device.kept.form, null);
  await keepForm(device, 'alex', source);
  await keepCopy(device, 'alex', copied(ago(60)));
  await keepCopy(device, 'alex', copied(ago(120)));
  assert.equal(at(), ago(60).toISOString());
  await keepCopy(device, 'sam', copied());
  assert.equal(at(), ago(60).toISOString());
  await keepCopy(device, 'alex', copied());
  assert.equal(at(), NOW.toISOString());
  await dropCopy(device, NOW);
  assert.equal(at(), NOW.toISOString());
  const {copy: _, ...rest} = form() as FormRecord;
  await dropCopy(device, new Date(NOW.getTime() + (DAY + 1) * 1_000));
  assert.deepEqual(device.kept.form, rest);
  // Nor does one stay that nobody can read.
  device.kept.form = {...rest, copy: 'broken' as unknown as Copy};
  await dropCopy(device, NOW);
  assert.deepEqual(device.kept.form, rest);
  // It is the person's own, and goes with everything else of theirs.
  await keepCopy(device, 'alex', copied());
  await keepForm(device, 'sam', source);
  assert.equal(at(), undefined);
  await keepCopy(device, 'sam', copied());
  await forgetPerson(device, 'sam', []);
  assert.equal(device.kept.form, null);
});
test('the version before the copy reads what is kept, writes it without the copy, and sends what waits', async () => {
  const device = memoryDevice();
  await keepForm(device, 'alex', source);
  await keepCopy(device, 'alex', copied());
  await keepEntry(device, 'alex', typed('a'), 'waiting');
  /** Its record, field by field, as that version writes it. */
  const before = (was: FormRecord): FormRecord => {const {uid, schema, savedAt, person, accounts, categories, currencies, rates, pairs, defaultAccountId, merchants, order, incomeCategories} = was; return {uid, schema, savedAt, person, accounts, categories, currencies, rates, pairs, defaultAccountId, ...(merchants && {merchants}), ...(order && {order}), incomeCategories}};
  await device.change(({form}) => ({form: form && form.schema === 1 ? before(form) : null, result: undefined}));
  assert.deepEqual([device.kept.form && 'copy' in device.kept.form, device.kept.form?.accounts.length], [false, 1]);
  assert.equal((await send(device)).sent.length, 1);
  assert.equal(usableCopy(device.kept.form, 'alex', NOW), null);
});

const pair = (from: string, to: string, occurredOn: string, more: Partial<Pair> = {}): Pair => ({from, to, fromAmount: 1_000, toAmount: 23_000, occurredOn, ...more});
test('form data is replaced by each load, but keeps the pairs, and the rates when they could not be loaded', async () => {
  const device = memoryDevice();
  await keepPair(device, 'alex', pair('JPY', 'THB', '2026-12-20'));
  assert.equal(await readForm(device), null);
  await keepForm(device, 'alex', source);
  await keepPair(device, 'alex', pair('JPY', 'THB', '2026-12-20'));
  await keepPair(device, 'sam', pair('USD', 'THB', '2026-12-20'));
  await keepForm(device, 'alex', {...source, accounts: [], rates: null});
  const form = await readForm(device);
  assert.deepEqual([form?.accounts, form?.rates.length, form?.pairs], [[], 2, [pair('JPY', 'THB', '2026-12-20')]]);
  // Nor does the copy of the figures go: it is written less often.
  await keepCopy(device, 'alex', copied());
  await keepForm(device, 'alex', source);
  assert.deepEqual(device.kept.form?.copy, copied());
  // Another person's form data takes nothing over, and there is one at a time.
  await keepForm(device, 'sam', {...source, rates: null});
  assert.deepEqual([device.kept.form?.uid, device.kept.form?.rates, device.kept.form?.pairs], ['sam', [], []]);
  await removeForm(device, 'sam');
  assert.ok(device.kept.form);
  await removeForm(device, 'alex');
  assert.equal(device.kept.form, null);
});
test('the form data goes, and the copy with it, although the device fails once', async () => {
  const device = memoryDevice(), change = device.change;
  let fails = 1, asked = 0;
  await keepForm(device, 'alex', {...source, rates: null});
  device.change = async decide => {asked++; if (fails-- > 0) throw new Error('No'); return change(decide)};
  await removeForm(device);
  assert.deepEqual([device.kept.form, asked], [null, 2]);
  // Not for ever: the next start tries again.
  await keepForm(device, 'alex', {...source, rates: null});
  fails = 9; asked = 0;
  await assert.rejects(removeForm(device), /No/);
  assert.equal(asked, 2);
});
test('at most twenty pairs are kept, the last ones asked about, each with its latest exchange', () => {
  let pairs: Pair[] = [];
  for (let index = 0; index < 25; index++) pairs = withPair(pairs, pair(`C${index}`, 'THB', '2026-12-20'));
  assert.deepEqual([pairs.length, pairs[0].from, pairs[19].from], [20, 'C24', 'C5']);
  pairs = withPair(withPair(pairs, pair('C5', 'THB', '2026-12-01')), pair('C6', 'THB', '2026-12-22'));
  assert.deepEqual(pairs.slice(0, 2).map(({from, occurredOn}) => from + occurredOn), ['C62026-12-22', 'C52026-12-20']);
});
test('a hint comes from the pairs and from what waits, up to the day, in either direction, a real one first', async () => {
  const device = memoryDevice(), hint = async (from: string, to: string, on: string, pairs: Pair[] = []) => {const found = hintFrom(pairs, (await listWaiting(device, 'alex')).entries, from, to, on); return found && [found.fromAmount, found.toAmount, found.occurredOn, found.isReal]};
  await keepEntry(device, 'alex', typed('a', {originalCurrency: 'JPY', originalAmount: 1_200, accountAmount: 28_200, isEstimate: true}), 'waiting');
  assert.deepEqual([await hint('JPY', 'THB', '2026-12-24'), await hint('THB', 'JPY', '2026-12-25'), await hint('JPY', 'THB', '2026-12-23')], [[1_200, 28_200, '2026-12-24', false], [28_200, 1_200, '2026-12-24', false], null]);
  assert.deepEqual(await hint('JPY', 'THB', '2026-12-24', [pair('JPY', 'THB', '2026-12-02', {isReal: true})]), [1_000, 23_000, '2026-12-02', true]);
  await keepEntry(device, 'alex', {...typed('b', {originalCurrency: 'USD', originalAmount: 500, accountAmount: 700, bahtAmount: 17_000}), labels: {...labels, currency: 'EUR'}}, 'waiting');
  assert.deepEqual([await hint('USD', 'EUR', '2026-12-24'), await hint('EUR', 'THB', '2026-12-24')], [[500, 700, '2026-12-24', true], [700, 17_000, '2026-12-24', false]]);
});
test('signing out takes what the person was asked about, and nothing that came or went out since', async () => {
  const device = await three();
  await keepForm(device, 'alex', source);
  await keepEntry(device, 'sam', typed('s'), 'waiting');
  const counted = await countPerson(device, 'alex');
  await keepEntry(device, 'alex', typed('late'), 'waiting');
  assert.equal(await forgetPerson(device, 'alex', counted), false);
  assert.deepEqual([(await countPerson(device, 'alex')).length, device.kept.form !== null], [4, true]);
  const again = await countPerson(device, 'alex');
  await beginTry(device, 'alex', 'w');
  assert.equal(await forgetPerson(device, 'alex', again), false);
  // One that was sent meanwhile is no reason to ask again.
  const last = await countPerson(device, 'alex');
  await settleTry(device, await must(device, 'm'));
  assert.equal(await forgetPerson(device, 'alex', last), true);
  assert.deepEqual([device.kept.waiting.map(({transactionId}) => transactionId), device.kept.form], [['s'], null]);
});

const workData = (id: string, more: object = {}): Waiting['data'] => ({workId: id, categoryId: 'c9', workedOn: '2026-12-24', accountId: 'a1', originalCurrency: 'JPY', originalAmount: 1_200, note: null, paid: false, ...more});
const work = (id: string, more: object = {}) => ({transactionId: id, requestId: `r-${id}`, operation: 'work.create' as const, data: workData(id, more), labels});
test('work waits in a form that an older version of the app leaves alone, and is sent as what it is', async () => {
  const device = memoryDevice();
  await keepEntry(device, 'alex', typed('a'), 'waiting');
  await keepEntry(device, 'alex', work('w'), 'waiting');
  await keepEntry(device, 'alex', work('p', {paid: true, accountAmount: 28_200, bahtAmount: 28_200}), 'waiting');
  assert.deepEqual(device.kept.waiting.map(({transactionId, schema}) => `${transactionId}${schema}`), ['a1', 'w2', 'p2']);
  // An edit keeps its own id, whatever the form says.
  assert.ok((await editEntry(device, await must(device, 'w'), {data: workData('another', {note: 'Later'}), labels})).done);
  assert.deepEqual([(await must(device, 'w')).data.workId, (await must(device, 'w')).data.transactionId, (await must(device, 'w')).schema], ['w', undefined, 2]);
  const {sent} = await send(device);
  assert.deepEqual(sent.map(({operation, requestId}) => `${operation} ${requestId}`).sort(), ['transaction.create r-a', 'work.create r-p', 'work.create r-w']);
});
test('an entry of a version that this one does not know is neither sent nor removed, but counted', async () => {
  const device = memoryDevice();
  await keepEntry(device, 'alex', typed('a'), 'waiting');
  device.kept.waiting.push({...device.kept.waiting[0], transactionId: 'new', schema: 3});
  const {entries, newer} = await listWaiting(device, 'alex');
  assert.deepEqual([entries.map(({transactionId}) => transactionId), newer], [['a'], 1]);
  assert.equal(await beginTry(device, 'alex', 'new'), null);
  assert.equal(device.kept.waiting.length, 2);
});
test('only work that is paid is something to go by for a rate, and only that changes the account', async () => {
  const device = memoryDevice();
  await keepEntry(device, 'alex', work('w'), 'waiting');
  assert.equal(hintFrom([], (await listWaiting(device, 'alex')).entries, 'JPY', 'THB', '2026-12-24'), null);
  await keepEntry(device, 'alex', work('p', {paid: true, accountAmount: 28_200, bahtAmount: 28_200}), 'waiting');
  const {entries} = await listWaiting(device, 'alex'), found = hintFrom([], entries, 'JPY', 'THB', '2026-12-24');
  assert.deepEqual([found?.fromAmount, found?.toAmount, found?.occurredOn], [1_200, 28_200, '2026-12-24']);
  assert.deepEqual(entries.map(entry => [isUnpaid(entry), asTransaction(entry, 'u1').kind, asTransaction(entry, 'u1').occurredOn, asTransaction(entry, 'u1').entries[0].amount]), [[true, 'income', '2026-12-24', 0], [false, 'income', '2026-12-24', 28_200]]);
});
test('what waits is shown by day and then by when it was typed, the newest first, after what was refused', () => {
  const entry = (transactionId: string, seq: number, day: string, state: Waiting['state'] = 'waiting', work = false) => ({transactionId, seq, state, data: work ? {workedOn: day} : {occurredOn: day}}) as unknown as Waiting;
  const all = [entry('a', 1, '2026-12-24'), entry('b', 2, '2026-12-20'), entry('c', 3, '2026-12-24', 'maybe'), entry('d', 4, '2026-12-22', 'waiting', true), entry('e', 5, '2026-12-01', 'refused'), entry('f', 6, '2026-11-01')];
  assert.equal(inOrder(all).map(({transactionId}) => transactionId).join(''), 'ecadbf');
});
