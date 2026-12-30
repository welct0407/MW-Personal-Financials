// A person's own profit from loans, and what the loan business owes one of them. The loan app is a stand-in on this machine, with invented people and figures.
import assert from 'node:assert/strict';
import {createServer, type IncomingMessage, type ServerResponse} from 'node:http';
import type {AddressInfo} from 'node:net';
import {after, test} from 'node:test';
import {createLoanReader, type LoanReader} from '../../services/api/loan-profit.ts';
import {type Answer, startApi} from './api-server.ts';

const lou = 'lou@example.test', max = 'max@example.test', ned = 'ned@example.test';
const partner = (loginEmail: string, netProfitEarned: string, completedSettlement: string) => ({id: `id-${loginEmail}`, label: `Partner ${loginEmail}`, partnerRole: 'Owner', loginEmail, netProfitEarned, completedSettlement, pendingSettlement: '77.77', netAvailableToSettle: '88.88'});
const list = [partner(' Lou@Example.test', '43210.555', '3210.55'), partner(max, '500.25', '1500'), partner('zoe@example.test', '66666.66', '0')];
type Asked = {method: string | undefined; url: string | undefined; headers: IncomingMessage['headers']};
const asked: Asked[] = [];
let says: (res: ServerResponse) => void, /** To the question about cash. */ saysCash: (res: ServerResponse) => void;
const answers = (status: number, body: unknown, headers: Record<string, string> = {}) => (res: ServerResponse) => {res.writeHead(status, {'content-type': 'application/json', ...headers}); res.end(typeof body === 'string' ? body : JSON.stringify(body))};
const usual = answers(200, {ok: true, items: list, nextCursor: null});
const loanApp = createServer((req, res) => {asked.push({method: req.method, url: req.url, headers: req.headers}); (req.url?.startsWith('/api/management/cash') ? saysCash : says)(res)});
await new Promise<void>(resolve => loanApp.listen(0, '127.0.0.1', resolve));
after(() => {loanApp.closeAllConnections(); loanApp.close()});
const origin = `http://127.0.0.1:${(loanApp.address() as AddressInfo).port}`;

// The reader of each test. While it asks, nothing of ours may be open at the database.
let reader: LoanReader = createLoanReader(origin);
const {database, logged, call, addPerson} = await startApi(lou, undefined, (...with_) => reader(...with_));
const louId = await addPerson(lou, 'Lou', {isSuper: true}), maxId = await addPerson(max, 'Max'), nedId = await addPerson(ned, 'Ned'), lapsed = await addPerson('lapsed@example.test', 'Lapsed', {active: false});

const own = (email?: string) => call('/api/loan-profit', {}, email), of = (userId: string, email?: string) => call(`/api/loan-profit?as=${userId}`, {}, email);
/** The answer without the random id of a refused request. */
const said = ({status, body}: Answer) => {const {requestId, ...rest} = body as unknown as Record<string, unknown>; return [status, rest]};
/** What the loan app is asked, and what is logged, while this runs. */
async function during(work: () => Promise<Answer>): Promise<{answer: unknown[]; calls: Asked[]; lines: string}> {
  const before = asked.length, start = logged.length, answer = said(await work());
  return {answer, calls: asked.slice(before), lines: logged.slice(start).join('\n')};
}
const UNAVAILABLE = [503, {code: 'loan_unavailable'}], NOTHING = {status: 'none'} as const;

test('a person gets the own figure: earned less paid out, and nothing else of the list', async () => {
  says = usual;
  const {answer, calls, lines} = await during(() => own());
  assert.deepEqual(answer, [200, {status: 'ok', unsettled: 4_000_001, owed: NOTHING}]);
  assert.deepEqual((await during(() => own(max))).answer, [200, {status: 'ok', unsettled: -99_975, owed: NOTHING}]);
  assert.deepEqual((await during(() => own(ned))).answer, [200, {status: 'none', owed: NOTHING}]);
  // One read at one fixed address, with the caller's own token, and no website named.
  assert.deepEqual(calls.map(({method, url, headers}) => [method, url, headers.authorization, headers.origin, headers.cookie]), [['GET', '/api/management/partners?limit=16', `Bearer synthetic:${lou}`, undefined, undefined]]);
  assert.doesNotMatch(lines, /example|43210|4000001|40000|Bearer|Partner|loan_profit_failed/);
});
test('of another person it is the figure of that person, found by the listed email, with the token of the caller', async () => {
  says = usual;
  const {answer, calls, lines} = await during(() => of(maxId));
  assert.deepEqual(answer, [200, {viewing: {userId: maxId, displayName: 'Max'}, status: 'ok', unsettled: -99_975, owed: NOTHING}]);
  assert.deepEqual(calls.map(({url, headers}) => [url, headers.authorization]), [['/api/management/partners?limit=16', `Bearer synthetic:${lou}`]]);
  assert.match(lines, new RegExp(`"viewerId":"${louId}","viewedId":"${maxId}"`));
  assert.doesNotMatch(lines, /example|99975|999\.75/);
  assert.deepEqual((await during(() => of(nedId))).answer, [200, {viewing: {userId: nedId, displayName: 'Ned'}, status: 'none', owed: NOTHING}]);
});
test('nobody else gets the figure of another person, and the loan app is not asked for it', async () => {
  says = usual;
  for (const work of [() => of(louId, max), () => of(maxId, max), () => of(nedId, max), () => of(lapsed), () => of(louId), () => of('x'), () => of('00000000-0000-4000-8000-000000000000'), () => call(`/api/loan-profit?as=${maxId}&as=${nedId}`), () => call('/api/loan-profit', {method: 'POST'})]) {
    const {answer, calls} = await during(work);
    assert.deepEqual([answer, calls], [[404, {code: 'not_found'}], []]);
  }
  for (const [path, status] of [['/api/loan-profit?email=max@example.test', 400], [`/api/loan-profit?as=${maxId}&email=zoe@example.test`, 400], [`/api/loan-profit?for=${maxId}`, 400]] as const) {
    const {answer, calls} = await during(() => call(path));
    assert.deepEqual([answer, calls], [[status, {code: 'invalid_request', field: 'query'}], []], path);
  }
  for (const [email, status, code] of [['stranger@example.test', 403, 'not_allowed'], ['lapsed@example.test', 403, 'not_allowed']] as const) {
    const {answer, calls} = await during(() => own(email));
    assert.deepEqual([answer, calls], [[status, {code}], []]);
  }
  const {answer, calls} = await during(() => call('/api/loan-profit', {headers: {authorization: ''}}));
  assert.deepEqual([answer[0], calls], [401, []]);
});
test('only "access denied" to the person means that there is no loan profit, and to who is viewing it says nothing', async () => {
  says = answers(403, {ok: false, code: 'access_denied'});
  const {answer, lines} = await during(() => own());
  assert.deepEqual([answer, lines.includes('loan_profit_failed')], [[200, {status: 'none', owed: NOTHING}], false]);
  const viewed = await during(() => of(maxId));
  assert.deepEqual(viewed.answer, UNAVAILABLE);
  assert.match(viewed.lines, /{"outcome":"refused","status":403,"severity":"WARNING","event":"loan_profit_failed"}/);
  assert.doesNotMatch(viewed.lines, /example/);
  for (const [status, body] of [[403, {ok: false, code: 'origin_denied'}], [403, {}], [403, 'Forbidden'], [403, ''], [401, {code: 'access_denied'}], [401, {code: 'session_invalid'}], [404, {code: 'access_denied'}], [429, {}], [500, {code: 'access_denied'}], [503, {code: 'session_check_unavailable'}], [204, ''], [201, {items: list}]] as const) {
    says = answers(status, body);
    const failed = await during(() => own());
    assert.deepEqual(failed.answer, UNAVAILABLE, String(status));
    assert.match(failed.lines, new RegExp(`{"outcome":"refused","status":${status},"severity":"WARNING","event":"loan_profit_failed"}`));
  }
});
test('what cannot be used is no figure, and no part of it is logged or answered', async () => {
  for (const [name, saying, outcome] of [
    ['not JSON', answers(200, `${lou} 43210.555`), 'answer'], ['another shape', answers(200, {ok: true, partners: list}), 'answer'], ['a list that goes on', answers(200, {items: list, nextCursor: 'more'}), 'answer'],
    ['a figure that is none', answers(200, {items: [partner(lou, '4.3210e4', '0')], nextCursor: null}), 'answer'],
    ['too long', answers(200, {items: list, nextCursor: null, padding: 'x'.repeat(65_536)}), 'too_long'],
    ['a redirect', answers(302, '', {location: `${origin}/elsewhere`}), 'refused'],
    ['a connection that breaks', (res: ServerResponse) => {res.writeHead(200, {'content-length': '1000'}); res.write('{"items":'); setTimeout(() => res.destroy(), 20)}, 'no_answer'],
    ['no answer at all', (res: ServerResponse) => {res.socket?.destroy()}, 'no_answer'],
  ] as const) {
    says = saying;
    const {answer, calls, lines} = await during(() => own());
    assert.deepEqual([answer, calls.length], [UNAVAILABLE, 1], name);
    assert.match(lines, new RegExp(`"outcome":"${outcome}"`), name);
    assert.doesNotMatch(lines, /example|4\.?3210|Bearer|elsewhere|127\.0/, name);
  }
});
test('one that takes too long is given up, whether it says nothing or never ends', async () => {
  reader = createLoanReader(origin, null, 150);
  for (const saying of [() => {}, (res: ServerResponse) => {res.writeHead(200); res.write('{"items":')}]) {
    says = saying;
    const {answer, lines} = await during(() => own());
    assert.deepEqual(answer, UNAVAILABLE);
    assert.match(lines, /{"outcome":"timeout","severity":"WARNING","event":"loan_profit_failed"}/);
  }
  reader = createLoanReader(origin);
});
test('nothing is kept from one request to the next', async () => {
  says = usual;
  assert.deepEqual(said(await own()), [200, {status: 'ok', unsettled: 4_000_001, owed: NOTHING}]);
  says = answers(500, {});
  assert.deepEqual(said(await own()), UNAVAILABLE);
});
test('while the loan app is asked no transaction is open', async t => {
  const {read, write} = database, seen: number[] = [];
  let open = 0, used = 0;
  const counted = <T>(work: () => Promise<T>): Promise<T> => {open++; used++; return work().finally(() => {open--})};
  t.mock.method(database, 'read', (...given: Parameters<typeof read>) => counted(() => read(...given)));
  t.mock.method(database, 'write', (...given: Parameters<typeof write>) => counted(() => write(...given)));
  reader = async () => {seen.push(open); return {status: 'none', owed: NOTHING}};
  assert.equal((await of(maxId)).status, 200);
  assert.deepEqual([seen, used], [[0], 1]);
  reader = createLoanReader(origin);
});

/* What the business owes: for Max alone, who is asked about by himself and by Lou. */

const holder = (label: string | null, reimbursementDue: unknown, currentBalance = `-${reimbursementDue}`) => ({id: `ch-${label}`, label, cashIn: '111.11', cashOut: '222.22', currentBalance, businessCashHeld: '0', reimbursementDue});
const cashOf = (...holders: object[]) => ({ok: true, source: 'synthetic', dashboard: {total: '333.33'}, accounts: [{label: 'Safe', balance: '444.44'}], businessDate: '2026-12-28', holders, rebatesPayable: {amount: '555.55'}, expensesPayable: {amount: '666.66'}});
const name = `partner ${max}`, others = [holder('Partner Zoe', '777.77'), holder(null, null), holder(`${name} junior`, '888.88')], PROFIT = {status: 'ok', unsettled: -99_975}, UNKNOWN = {status: 'missing'};
const CASH = '/api/management/cash-position', PARTNERS = '/api/management/partners?limit=16', viewed = {viewing: {userId: maxId, displayName: 'Max'}};
/** Nothing in the log, or in the answer, that only the loan app knows. The ids of this app are random, and may have any digits. */
const nothingElse = (text: string) => assert.doesNotMatch(text.replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, 'id'), /Partner|Safe|junior|Zoe|synthetic"|ch-|111|222|333|444|555|666|777|888|1250|125050|Bearer|example|127\.0/i);

test('what the business owes a person comes with their profit, asked for at the same time with the token of the caller', async () => {
  reader = createLoanReader(origin, maxId);
  says = usual;
  saysCash = answers(200, cashOf(...others, holder(` ${name.toUpperCase()} `, '1250.505')));
  const mine = await during(() => own(max));
  assert.deepEqual(mine.answer, [200, {...PROFIT, owed: {status: 'ok', amount: 125_051}}]);
  assert.deepEqual(mine.calls.map(({method, url, headers}) => [method, url, headers.authorization, headers.origin, headers.cookie]).sort(), [CASH, PARTNERS].map(url => ['GET', url, `Bearer synthetic:${max}`, undefined, undefined]));
  // A super user who looks at them, or has full control, asks in the same way.
  const seen = await during(() => of(maxId));
  assert.deepEqual(seen.answer, [200, {...viewed, ...PROFIT, owed: {status: 'ok', amount: 125_051}}]);
  assert.deepEqual(seen.calls.map(({url, headers}) => [url, headers.authorization]).sort(), [[CASH, `Bearer synthetic:${lou}`], [PARTNERS, `Bearer synthetic:${lou}`]]);
  for (const {lines} of [mine, seen]) {nothingElse(lines); assert.doesNotMatch(lines, /failed/)}
  // One does not wait for the other.
  let waiting = 0, both = 0;
  const together = (answer: (res: ServerResponse) => void) => (res: ServerResponse) => {both = Math.max(both, ++waiting); setTimeout(() => {waiting--; answer(res)}, 100)};
  says = together(usual);
  saysCash = together(answers(200, cashOf(holder(name, '1'))));
  await own(max);
  assert.equal(both, 2);
});
test('for anybody else that page is never asked for', async () => {
  says = usual;
  for (const [work, status] of [[() => own(), 200], [() => own(ned), 200], [() => of(nedId), 200], [() => of(maxId, ned), 404], [() => own('lapsed@example.test'), 403]] as const) {
    const {answer, calls} = await during(work);
    assert.equal(answer[0], status);
    assert.deepEqual(calls.map(({url}) => url).filter(url => url !== PARTNERS), []);
    if (status === 200) assert.deepEqual((answer[1] as {owed: object}).owed, NOTHING);
  }
});
test('money of the business that a person holds, or nothing at all, is not told', async () => {
  says = usual;
  for (const balance of ['0', '5000.25']) {
    saysCash = answers(200, cashOf(...others, holder(name, '0.00', balance)));
    const {answer, lines} = await during(() => own(max));
    assert.deepEqual(answer, [200, {...PROFIT, owed: NOTHING}]);
    assert.doesNotMatch(lines, /failed|5000/);
  }
});
test('what is owed is said to be unknown whenever it is, and the profit is there all the same', async () => {
  says = usual;
  const cases: [string, (res: ServerResponse) => void, string, number?][] = [
    ['no holder', answers(200, cashOf(...others)), 'no_holder'], ['two holders', answers(200, cashOf(holder(name, '1250.50'), holder(` ${name}`, '1250.50'))), 'many_holders'],
    ['odd text', answers(200, cashOf(holder(name, '1,250.50'))), 'answer'], ['none yet', answers(200, cashOf(holder(name, null))), 'answer'], ['below zero', answers(200, cashOf(holder(name, '-1250.50'))), 'answer'], ['not JSON', answers(200, 'Safe 1250.50'), 'answer'], ['another shape', answers(200, {holders: {}}), 'answer'],
    ['403', answers(403, {code: 'access_denied', label: name}), 'refused', 403], ['500', answers(500, {error: 'Safe'}), 'refused', 500], ['a redirect', answers(302, '', {location: `${origin}/elsewhere`}), 'refused', 302],
    ['too long', answers(200, {...cashOf(holder(name, '1250.50')), padding: 'x'.repeat(65_536)}), 'too_long'], ['no answer at all', res => {res.socket?.destroy()}, 'no_answer'],
  ];
  for (const [what, saying, outcome, status] of cases) {
    saysCash = saying;
    for (const [work, more] of [[() => own(max), {}], [() => of(maxId), viewed]] as const) {
      const {answer, lines} = await during(work);
      assert.deepEqual(answer, [200, {...more, ...PROFIT, owed: UNKNOWN}], what);
      assert.match(lines, new RegExp(`{"outcome":"${outcome}",${status ? `"status":${status},` : ''}"severity":"WARNING","event":"loan_cash_failed"}`), what);
      assert.doesNotMatch(lines, /loan_profit_failed/);
      nothingElse(lines);
    }
  }
  reader = createLoanReader(origin, maxId, 150);
  for (const saying of [() => {}, (res: ServerResponse) => {res.writeHead(200); res.write('{"holders":')}]) {
    saysCash = saying;
    const {answer, lines} = await during(() => own(max));
    assert.deepEqual(answer, [200, {...PROFIT, owed: UNKNOWN}]);
    assert.match(lines, /{"outcome":"timeout","severity":"WARNING","event":"loan_cash_failed"}/);
  }
  reader = createLoanReader(origin, maxId);
});
test('without the profit what is owed still comes, as long as the name of the person does', async () => {
  saysCash = answers(200, cashOf(holder(name, '1250.50')));
  const owed = {status: 'ok', amount: 125_050};
  says = answers(200, {items: [{...partner(max, 'x', '0')}], nextCursor: null});
  const odd = await during(() => own(max));
  assert.deepEqual(odd.answer, [200, {status: 'missing', owed}]);
  assert.match(odd.lines, /{"outcome":"answer","severity":"WARNING","event":"loan_profit_failed"}/);
  assert.doesNotMatch(odd.lines, /loan_cash_failed/);
  // Without the name nobody can say whose cash it is.
  for (const [saying, profit] of [[answers(500, {}), 'missing'], [answers(200, {items: [{...partner(max, '1', '0'), label: ' '}]}), {status: 'ok', unsettled: 100}], [answers(200, {items: []}), 'none'], [answers(403, {code: 'access_denied'}), 'none']] as const) {
    says = saying;
    const {answer, lines} = await during(() => own(max));
    assert.deepEqual(answer, [200, {...(typeof profit === 'string' ? {status: profit} : profit), owed: UNKNOWN}]);
    assert.match(lines, /{"outcome":"no_name","severity":"WARNING","event":"loan_cash_failed"}/);
    nothingElse(lines);
  }
  // Nothing at all.
  saysCash = answers(503, {});
  says = answers(503, {});
  assert.deepEqual((await during(() => own(max))).answer, [200, {status: 'missing', owed: UNKNOWN}]);
});
test('without an address nobody is asked', async () => {
  reader = createLoanReader(null, maxId);
  for (const work of [() => own(), () => of(maxId)]) {
    const {answer, calls} = await during(work);
    assert.deepEqual([answer[0], (answer[1] as {status: string}).status, calls], [200, 'off', []]);
  }
  // Also then one has to be allowed to ask.
  assert.deepEqual(said(await of(louId, max)), [404, {code: 'not_found'}]);
});
