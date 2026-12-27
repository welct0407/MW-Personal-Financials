import {createContext, useContext, useEffect, useMemo, useRef, useState} from 'react';
import {type Account, type Category, type Change, type Changed, type Command, type Currency, callApi, type NetWorth, type Person, Problem, type Rate, type RateHint, type Transaction, tokenOf, type User, type Viewer} from './api.ts';
import {device} from './device.ts';
import type {Translate} from './language.tsx';
import type {Identity} from './sign-in.ts';
import {type FormRecord, hintFrom, keepForm, keepPair, type Pair, type Run, sendWaiting, withPair} from './waiting.ts';
import {dropForm, useWaitingList, type WaitingList} from './waiting-list.ts';
import {words} from './wording.ts';

export type Data = {user: User; people: Person[]; viewers: Viewer[]; currencies: Currency[]; accounts: Account[]; categories: Category[]; /** The person's own entries with an estimated amount. */ estimateCount: number; netWorth: NetWorth};
/** Hears of a record that was saved or found changed, or null when anything may have changed. */
type Listener = (record: Changed | null) => void;
export type Session = Data & {
  /** `within`: how long to wait for an answer, in milliseconds. */
  send: (command: Command, within?: number) => Promise<Changed>;
  read: <T>(path: string) => Promise<T>;
  /**
   * Everybody's rates, null until they are there. They come apart from everything else, because without them the app only
   * suggests less. `failures` is how often in a row that has failed.
   */
  rates: {list: Rate[] | null; failures: number; load: () => Promise<void>};
  /** Looks again at everything on the screen. */
  refresh: () => void;
  /** Calls the listener until the returned function is called. */
  watch: (listener: Listener) => () => void;
  /** A transaction was saved, but the balances could not be loaded after it. */
  outdated: boolean;
  /** The browser says so, or nothing was heard when everything was loaded last. Only a load that succeeds ends it. */
  offline: boolean;
  /** Nothing has been loaded yet: there is only what the device keeps for the expense form, so no balance and no budget. */
  stored: boolean;
  /** When everything on the screen was loaded. */
  loadedAt: Date | null;
  /** The last exchange between two currencies up to a day: the API's answer or, without one, what the device knows. */
  hint: (from: string, to: string, on: string) => Promise<RateHint | null>;
  waiting: WaitingList & Sender;
  signOut: () => void;
};
type Sender = {
  /** The entry that is being sent from this tab. */
  sending: string | null;
  /** Tries again at once, and says what came of it when that has ended: `unclear` when something may have been sent, `untried` when it stopped before anything was. */
  sendNow: () => Promise<'unclear' | 'untried' | null>;
  /** That is under way. */
  busy: boolean;
  /** A try has failed, and the next one comes by itself later. */
  stuck: boolean;
  /** What was sent and refused since it was last told. */
  run: Pick<Run, 'refused'> & {saved: number} | null;
  told: () => void;
};
export const SessionContext = createContext<Session | null>(null);
export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error('Not signed in');
  return session;
}

/** Keeps the newer of two versions of each record, so a slow answer never undoes a later change. Records are never deleted. */
const newer = <T extends {version: number}>(known: T, next: T): T => next.version >= known.version ? next : known;
function merge<T extends {version: number}>(known: T[], next: T[], id: (item: T) => string): T[] {
  const all = new Map(known.map(item => [id(item), item]));
  for (const item of next) all.set(id(item), newer(all.get(id(item)) ?? item, item));
  return [...all.values()];
}
const accountId = (item: Account) => item.accountId, categoryId = (item: Category) => item.categoryId, rateId = (item: Rate) => item.rateId;
/** The answer to a change has no balance, so the known one stays until the list is loaded again. */
function withRecord(data: Data, record: Changed): Data {
  if ('transactionId' in record || 'rateId' in record || 'budgetId' in record) return data;
  // A super user also changes accounts of others, which are not in this list.
  if ('accountId' in record) return record.ownerUserId !== data.user.userId ? data : {...data, accounts: merge(data.accounts, [{...data.accounts.find(item => item.accountId === record.accountId), ...record}], accountId)};
  if ('categoryId' in record) return {...data, categories: merge(data.categories, [record], categoryId)};
  return {...data, user: newer(data.user, record)};
}

const REFRESH_AFTER_MS = 60_000, TRY_AGAIN_MS = 30_000, SEND_LOCK = 'mw-wallet-send';
/** Before anything was loaded: `offline` is without an answer, `unavailable` with one that is of no use. */
export type SessionState = {state: 'loading' | 'not_allowed' | 'unavailable' | 'offline'; waiting: WaitingList; reload: () => void} | {state: 'ready'; session: Omit<Session, 'signOut'>};

/** What the device keeps, in the form of what the API sends. */
function fromDevice({person, accounts, categories, currencies}: FormRecord): Data {
  const {userId} = person;
  return {
    user: {...person, displayName: '', email: '', isSuper: false, version: 0}, people: [], viewers: [], currencies, estimateCount: 0, netWorth: {total: null, rateOn: null, withoutRate: []},
    accounts: accounts.map(item => ({...item, ownerUserId: userId, archivedAt: null, version: 0})), categories: categories.map(item => ({...item, kind: 'expense', archivedAt: null, version: 0})),
  };
}
const ratesFromDevice = ({rates}: FormRecord): Rate[] => rates.map(item => ({...item, rateId: `${item.currency} ${item.rateOn}`, removedAt: null, version: 0}));

/**
 * Everything the signed-in person sees, held in memory only. It is gone when the component that uses this goes. `form` is
 * what the device keeps for the expense form, undefined while that is being read. With `hurry` nobody waits any longer for
 * the first load, and the app opens with that.
 */
export function useSessionData(origin: string, identity: Identity, form: FormRecord | null | undefined, hurry: boolean, ended: () => void): SessionState {
  const [data, setData] = useState<Data | null>(null);
  const [state, setState] = useState<Exclude<SessionState['state'], 'ready'>>('loading');
  const [outdated, setOutdated] = useState(false), [offline, setOffline] = useState(() => !navigator.onLine), [answeredAt, setAnsweredAt] = useState<Date | null>(null);
  const [rates, setRates] = useState<{list: Rate[] | null; failures: number}>({list: null, failures: 0}), latestRates = useRef(0);
  const loadedAt = useRef(0), open = useRef(true), latest = useRef(0), listeners = useRef(new Set<Listener>()), who = useRef(identity);
  /** What the next load that succeeds has to do as well, whichever that is. */
  const next = useRef({tell: false, now: false});
  who.current = identity;
  const tell = (record: Changed | null) => {for (const listener of listeners.current) listener(record)};
  const waiting = useWaitingList(identity.id, () => void latestRefresh.current());
  const [sending, setSending] = useState<string | null>(null), [stuck, setStuck] = useState(false), [busy, setBusy] = useState(false), [run, setRun] = useState<Sender['run']>(null), restUntil = useRef(0), running = useRef<Promise<boolean>>(Promise.resolve(false));

  /** A person removed from the list, or a sign-in that has ended, stops the whole session, whatever the call was. */
  const watched = async <T,>(work: Promise<T>): Promise<T> => {
    try { return await work; } catch (error) {
      if (error instanceof Problem && error.status === 401 && open.current) ended();
      if (error instanceof Problem && error.code === 'not_allowed') {setData(null); setState('not_allowed'); dropForm()}
      throw error;
    }
  };
  const call = <T,>(path: string, command?: Command, within?: number): Promise<T> => watched(callApi<T>(origin, who.current, path, command, within));
  /** The list decides which rates there are; of one that is there, a later version is already known here at times. */
  const loadRates = async () => {
    if (!open.current) return;
    const turn = ++latestRates.current;
    try {
      const {rates: list} = await call<{rates: Rate[]}>('/api/rates');
      if (turn === latestRates.current) setRates(known => ({list: list.map(rate => newer(known.list?.find(item => item.rateId === rate.rateId) ?? rate, rate)), failures: 0}));
    } catch { if (turn === latestRates.current) setRates(known => ({...known, failures: known.failures + 1})); }
  };
  /**
   * Loads everything again but the rates. Balances have no version, so only the answer to the latest question counts. Every
   * load that succeeds, and nothing else, is followed by sending what waits: without one nothing is tried, so nothing is
   * locked by a try that could not have worked. `now` is for a person who asked, and for a connection that came back.
   */
  const load = async ({afterSaving = false, now = false} = {}): Promise<void> => {
    if (!open.current) return;
    const turn = ++latest.current;
    loadedAt.current = Date.now();
    if (now) next.current.now = true;
    try {
      const [session, {accounts, estimateCount, netWorth}, {categories}] = await Promise.all([
        call<Pick<Data, 'user' | 'people' | 'viewers' | 'currencies'>>('/api/session'), call<Pick<Data, 'accounts' | 'estimateCount' | 'netWorth'>>('/api/accounts'), call<Pick<Data, 'categories'>>('/api/categories')]);
      if (turn !== latest.current || !open.current) return;
      setOutdated(false);
      setOffline(false);
      setAnsweredAt(new Date());
      const counted = (item: Account): Account => {const now = accounts.find(each => each.accountId === item.accountId); return now ? {...item, balance: now.balance, bahtValue: now.bahtValue, rateOn: now.rateOn, lastUsedAt: now.lastUsedAt, hasOpening: now.hasOpening} : item};
      setData(known => known ? {...session, estimateCount, netWorth, user: newer(known.user, session.user), accounts: merge(known.accounts, accounts, accountId).map(counted), categories: merge(known.categories, categories, categoryId)}
        : {...session, estimateCount, netWorth, accounts, categories});
      const {tell: all, now: atOnce} = next.current;
      next.current = {tell: false, now: false};
      if (all) tell(null);
      running.current = sendAll(atOnce).catch(() => /* The device has nothing to say, so nothing was tried. */ false);
    } catch (error) {
      if (turn !== latest.current) return;
      const answered = error instanceof Problem && error.status > 0;
      if (!answered || error.unknown) {setOffline(true); next.current.tell = true}
      if (afterSaving) setOutdated(true);
      // When a refresh fails, what is on the screen stays.
      setState(now => now === 'not_allowed' ? now : answered ? 'unavailable' : 'offline');
    }
  };
  /** True when it ended before everything had been tried. */
  const sendAll = async (now: boolean): Promise<boolean> => {
    if (!open.current || (!now && Date.now() < restUntil.current) || !(await waiting.look()).some(({state}) => state !== 'refused')) return false;
    const work = async (): Promise<boolean> => {
      const {saved, refused, stopped} = await sendWaiting({
        device, uid: who.current.id, held: waiting.held, told: transactionId => {setSending(transactionId); waiting.tell('changed')},
        token: () => watched(tokenOf(who.current)), send: async (command, token) => (await watched(callApi<{record: Transaction}>(origin, {...who.current, token: async () => token}, '/api/commands', command))).record,
        problemOf: error => error instanceof Problem ? error : null,
      });
      if (!open.current) return false;
      if (stopped) restUntil.current = Date.now() + TRY_AGAIN_MS;
      setStuck(stopped);
      if (saved.length || refused) setRun(known => ({saved: (known?.saved ?? 0) + saved.length, refused: (known?.refused ?? 0) + refused}));
      for (const record of saved) tell(record);
      if (saved.length) {waiting.tell('saved'); await load({afterSaving: true})}
      return stopped;
    };
    // One tab sends at a time. Without locks nothing goes wrong either: the same request is saved once.
    return navigator.locks ? navigator.locks.request(SEND_LOCK, {ifAvailable: true}, async lock => lock ? work() : false) : work();
  };
  /** What is on the screen is asked for again only once everything else was heard, so that without a connection it stays. */
  const refresh = async (now = false): Promise<void> => {
    void loadRates();
    next.current.tell = true;
    await load({now});
  };
  const latestLoad = useRef(load), latestRefresh = useRef(refresh), trying = useRef(true);
  latestLoad.current = load;
  latestRefresh.current = refresh;
  // With a connection that was lost, or something that still waits, the app keeps trying.
  const unsent = waiting.entries.some(({state}) => state !== 'refused');
  trying.current = offline || unsent;
  // biome-ignore lint/correctness/useExhaustiveDependencies: loads again once the sign-in is there, when the app opened without it
  useEffect(() => {
    open.current = true;
    void latestRefresh.current();
    const seen = () => document.visibilityState === 'visible';
    // The other person may have changed something while the app was in the background.
    const returned = () => {if (seen() && (trying.current || Date.now() - loadedAt.current > REFRESH_AFTER_MS)) void latestRefresh.current()};
    const lost = () => setOffline(true), back = () => void latestRefresh.current(true), again = setInterval(() => {if (trying.current && seen()) void latestRefresh.current()}, TRY_AGAIN_MS);
    document.addEventListener('visibilitychange', returned);
    addEventListener('offline', lost);
    addEventListener('online', back);
    return () => {
      open.current = false;
      clearInterval(again);
      document.removeEventListener('visibilitychange', returned);
      removeEventListener('offline', lost);
      removeEventListener('online', back);
    };
  }, [identity.token]);

  // What the form needs is kept each time something of it was loaded or changed.
  useEffect(() => {if (data && open.current) keepForm(device, who.current.id, {...data, rates: rates.list}).catch(() => {/* The app works without. */})}, [data, rates.list]);
  const own = form?.uid === identity.id ? form : null, pairs = useRef<Pair[] | null>(null), kept = useMemo(() => own && {data: fromDevice(own), rates: ratesFromDevice(own)}, [own]);
  const known = data ?? (state !== 'not_allowed' && (offline || hurry) ? kept?.data : null), stored = !data;
  // Opened without a load, the app has only the rates of the device until others have come, or have failed to.
  const lent = useRef(false);
  if (known && stored) lent.current = true;
  if (!known) return {state: form === undefined && state === 'offline' ? 'loading' : state, waiting, reload: () => {setState('loading'); void refresh()}};
  const send = async (command: Command, within?: number): Promise<Changed> => {
    try {
      const {record} = await call<{record: Changed}>('/api/commands', command, within);
      setData(known => known && withRecord(known, record));
      tell(record);
      if ('rateId' in record) {
        setRates(known => ({...known, list: known.list && merge(known.list, [record], rateId)}));
        void loadRates();
      }
      // A rate changes no balance, only what it is worth.
      if ('transactionId' in record || 'rateId' in record) void latestLoad.current({afterSaving: true});
      return record;
    } catch (error) {
      // What was to be changed is out of reach, perhaps because a role has gone.
      if (error instanceof Problem && error.status === 404) void latestLoad.current();
      if (error instanceof Problem && error.current) {
        const {current} = error;
        setData(known => known && withRecord(known, current));
        if ('rateId' in current) setRates(known => ({...known, list: known.list && merge(known.list, [current], rateId)}));
        tell(current);
      }
      throw error;
    }
  };
  const hint = async (from: string, to: string, on: string): Promise<RateHint | null> => {
    const answer = offline ? null : await call<RateHint | null>(`/api/rate-hint?${new URLSearchParams({from, to, on})}`).catch(() => null);
    const earlier = pairs.current ?? own?.pairs ?? [];
    if (!answer) return hintFrom(earlier, waiting.entries, from, to, on);
    const pair = {from, to, ...answer};
    pairs.current = withPair(earlier, pair);
    keepPair(device, who.current.id, pair).catch(() => {});
    return answer;
  };
  /** After something was put on the list, or may be sent again. It is tried when the load that this starts succeeds. */
  const soon = () => void latestLoad.current();
  const list: Session['waiting'] = {
    ...waiting, sending, stuck, run, told: () => setRun(null), busy, sendNow: async () => {
      setBusy(true);
      // Without a load there is no run, so what the last one said does not count.
      running.current = Promise.resolve(false);
      await latestLoad.current({now: true});
      const stopped = await running.current, left = stopped ? await waiting.look() : [];
      setBusy(false);
      return !stopped ? null : left.some(({state}) => state === 'maybe') ? 'unclear' : 'untried';
    },
    keep: async (...typed) => {await waiting.keep(...typed); soon()},
    release: transactionId => {waiting.release(transactionId); if (!offline && unsent) soon()},
    edit: async (...change) => {const outcome = await waiting.edit(...change); soon(); return outcome},
    restore: async entry => {await waiting.restore(entry); soon()},
  };
  return {state: 'ready', session: {...known, rates: {...rates, list: rates.list ?? (kept && lent.current && (stored || !rates.failures) ? kept.rates : null), load: loadRates}, send, read: call, refresh: () => void refresh(), outdated, offline: offline || stored, stored, loadedAt: answeredAt, hint, waiting: list,
    watch: listener => {listeners.current.add(listener); return () => {listeners.current.delete(listener)}}}};
}

/** For a change that can also wait on the device: how long an answer may take, and what to do without one. `sent` is whether any try left the device. Once it is kept, nothing is asked of the person any more. */
export type Without = {within: number; keep: (command: Command, sent: boolean) => Promise<void>; kept: () => void};
export type Saving = {
  busy: boolean;
  problem: Problem | null;
  /** The change being saved, or waiting to be sent again. Until it is settled, nothing else can be sent. */
  pending: Command | null;
  /** A change that already has its request id is sent as that same request. */
  save: (change: Change | Command, saved?: (record: Changed) => void, without?: Without) => Promise<Problem | null>;
  retry: () => Promise<Problem | null>;
  /** Puts the message away, once the person has acted on it. */
  clear: () => void;
};
/**
 * Sends one change at a time. When no clear answer comes back, the same request (with its id) is kept, and only that can
 * be sent again: the API then makes the change once, however often it arrives.
 */
export function useSaving(): Saving {
  const {send, refresh} = useSession();
  const waiting = useRef<{command: Command; saved?: (record: Changed) => void; without?: Without; sent?: boolean} | null>(null), sending = useRef(false);
  const [{busy, problem, pending}, setStatus] = useState<{busy: boolean; problem: Problem | null; pending: Command | null}>({busy: false, problem: null, pending: null});
  // Left without a clear answer: look at what was saved.
  const look = useRef(refresh);
  look.current = refresh;
  useEffect(() => () => {if (waiting.current) look.current()}, []);
  const attempt = async (): Promise<Problem | null> => {
    const current = waiting.current;
    if (!current || sending.current) return null;
    sending.current = true;
    setStatus({busy: true, problem: null, pending: current.command});
    let failed: Problem | null = null;
    try {
      const record = await send(current.command, current.without?.within);
      waiting.current = null;
      current.saved?.(record);
    } catch (error) {
      failed = error instanceof Problem ? error : new Problem(0, 'no_answer');
      if (failed.unknown && !failed.unsent) current.sent = true;
      const kept = failed.unknown && current.without && await current.without.keep(current.command, current.sent ?? false).then(() => true, () => false);
      if (kept || !failed.unknown) waiting.current = null;
      if (kept) {failed = null; current.without?.kept()}
    } finally { sending.current = false; }
    setStatus({busy: false, problem: failed, pending: waiting.current?.command ?? null});
    return failed;
  };
  return {
    busy, problem, pending, retry: attempt,
    save: (change, saved, without) => {
      waiting.current ??= {command: {requestId: crypto.randomUUID(), ...change}, saved, without};
      return attempt();
    },
    clear: () => {if (!waiting.current) setStatus({busy: false, problem: null, pending: null})},
  };
}

/** The transaction or the rate was deleted meanwhile, so there is nothing left to change. */
export const isDeleted = ({code, current}: Pick<Problem, 'code' | 'current'>): boolean => code === 'voided' || code === 'rate_removed'
  || (code === 'version_conflict' && current !== undefined && (('transactionId' in current && current.voidedAt !== null) || ('rateId' in current && current.removedAt !== null)));
/** What happened and what to do about it. */
export function problemText({unknown, code, field, current}: Problem, t: Translate): string {
  if (unknown) return t('No reply. Try again: it will not be saved twice.', 'ไม่ได้รับการตอบกลับ ลองอีกครั้งได้ ระบบจะไม่บันทึกซ้ำ');
  if (isDeleted({code, current})) return t('Deleted on another device.', 'รายการนี้ถูกลบจากอุปกรณ์อื่น');
  if (code === 'version_conflict' || code === 'budget_exists') return t('Changed on another device.', 'มีการแก้ไขจากอุปกรณ์อื่น');
  if (code === 'rate_exists') return t(...words.rateTaken);
  if (code === 'name_taken') return t('Choose a name not already in use.', 'ชื่อนี้มีอยู่แล้ว โปรดใช้ชื่ออื่น');
  if (code === 'opening_exists') return t('This account already has an opening balance.', 'บัญชีนี้มียอดเริ่มต้นแล้ว');
  if (code === 'no_change') return t('The balance is already correct.', 'ยอดตรงอยู่แล้ว');
  if (code === 'invalid_request' && /^name|^note$/.test(field ?? '')) return t('Use only letters, numbers and common symbols.', 'ใช้เฉพาะตัวอักษร ตัวเลข และสัญลักษณ์ทั่วไป');
  return t('Not saved. Try again.', 'ยังไม่ได้บันทึก ลองอีกครั้ง');
}
