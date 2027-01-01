import {createContext, type ReactNode, useContext, useEffect, useMemo, useRef, useState} from 'react';
import {type Call, SEARCH, type Search} from './acting.ts';
import {type Account, type Change, type Changed, type Command, callApi, type Kind, type Merchant, type MonthTotals, type OtherAccount, type Person, Problem, type Rate, type RateHint, type Transaction, type TransactionPage, tokenOf, type Work} from './api.ts';
import {type Listener, useBook} from './book.ts';
import {NO_ORDER, withTyped} from './choices.ts';
import type {Data} from './data.ts';
import {device} from './device.ts';
import {useHold} from './holds.ts';
import type {Language, Translate} from './language.tsx';
import {isBehind} from './gold.ts';
import type {Identity} from './sign-in.ts';
import {copyOf, type FormRecord, hintFrom, keepCopy, keepForm, keepPair, type Opening, type Pair, type Run, sendWaiting, withPair} from './waiting.ts';
import {dropForm, useWaitingList, type WaitingList} from './waiting-list.ts';
import {type Heard, type Loan, useLoan} from './loan.ts';
import {localDay, monthOf} from './months.ts';
import {FIND_WITHIN_MS, isOnline} from './rates.ts';
import {addressIn} from './screens.ts';
import {useSayParts, words} from './wording.ts';

/** Someone else whose app this is, for as long as the signed-in person looks at it or, with `control`, works in it. */
export type Other = {person: Person; control: boolean; exit: () => void; /** What it is shown in. That is only for the person who looks at it, and nobody is told. */ speakIn: (language: Language) => void; /** That has ended while a form is open. This says so there, and whether what was sent last may have been saved. */ over: 'controlEnded' | 'saveUnknown' | null};
export type Session = Data & {
  /** Null in one's own app. */
  other: Other | null;
  /** `within`: how long to wait for an answer, in milliseconds. Null where nothing can be changed. */
  send: ((command: Command, within?: number) => Promise<Changed>) | null;
  read: <T>(path: string) => Promise<T>;
  /** A read whose question does not stand in the address. `wanted` can say more than the text: how the list is narrowed down, and which page. */
  search: <T>(wanted: Search) => Promise<T>;
  /**
   * Everybody's rates, null until they are there. They come apart from everything else, because without them the app only
   * suggests less. `failures` is how often in a row that has failed.
   */
  rates: {list: Rate[] | null; failures: number; load: () => Promise<void>};
  /**
   * Gets the rates of a day, or of the last one before it that has any, for currencies whose rates are online. They are then
   * among `rates`, too. While the app is open each is asked for once, except after a failure. Null where that cannot be done.
   */
  find: ((currencies: string[], on: string) => Promise<Rate[]>) | null;
  /** Gets the latest price of gold, which is then among `rates`. Without one it ends all the same. Null where that cannot be done. */
  findGold: (() => Promise<Rate[]>) | null;
  /** The app has just been opened, and the rates of today for the person's accounts are on their way. */
  finding: boolean;
  /** What the person has from loans. It comes apart from everything else, after it. */
  loan: Loan;
  /** What the person wrote as a merchant before, with what still waits here. It comes apart from the rest, too, and nothing is said when it does not. */
  merchants: Merchant[];
  /** Looks again at everything on the screen. */
  refresh: () => void;
  /** Calls the listener until the returned function is called. */
  watch: (listener: Listener) => () => void;
  /** A transaction was saved, but the balances could not be loaded after it. */
  outdated: boolean;
  /** Nothing can be sent now: the browser says so, nothing was heard when everything was loaded last, or nothing was loaded yet. Only a load that succeeds ends it. */
  offline: boolean;
  /**
   * What was opened with, for as long as everything on the screen is the copy of the last time. Until the first load nothing in
   * it can be opened or changed, and nothing else is asked for. Null from then on.
   */
  copied: Pick<Opening, 'month' | 'transactions'> | null;
  /** The new figures are on their way. That is said instead of `offline`, which still decides what can be done. */
  updating: boolean;
  /** Nothing has been loaded yet, and there is no copy: there is only what the device keeps for the forms, so no balance and no budget. */
  stored: boolean;
  /** When everything on the screen was loaded, by this or by the last start. */
  loadedAt: Date | null;
  /** The last exchange between two currencies up to a day: the API's answer or, without one, what the device knows. */
  hint: (from: string, to: string, on: string) => Promise<RateHint | null>;
  /** The open accounts of someone else that money can be sent to. */
  targets: (userId: string) => Promise<OtherAccount[]>;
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
/** The address of a screen of the app that is open: one's own, or the other person's. */
export const useTo = () => addressIn(useContext(SessionContext)?.other != null);
/** Around what is said after a change of the other person's own records: whose they are. */
export function useFor(): (message: ReactNode) => ReactNode {
  const {other} = useSession(), sayParts = useSayParts();
  return message => other?.control ? sayParts('doneFor', {name: other.person.displayName, message}) : message;
}

const REFRESH_AFTER_MS = 60_000, TRY_AGAIN_MS = 30_000, /** One lost answer at the opening is made up for soon. */ FIRST_AGAIN_MS = [2_000, 5_000], /** The price of gold changes during the day. */ GOLD_AFTER_MS = 600_000, SEND_LOCK = 'mw-wallet-send';
/** How long everything rests before a copy of it is kept, and how long new figures are on their way before the app is offline. */
const KEEP_AFTER_MS = 2_000, LATE_AFTER_MS = 15_000;
/** Before anything was loaded: `offline` is without an answer, `unavailable` with one that is of no use. */
export type SessionState = {state: 'loading' | 'not_allowed' | 'unavailable' | 'offline'; waiting: WaitingList; reload: () => void} | {state: 'ready'; session: Omit<Session, 'signOut'>; /** Calls the API as the signed-in person. */ call: Call};

/** What the device keeps, in the form of what the API sends. */
function fromDevice({person, accounts, categories, currencies, defaultAccountId = null, order, incomeCategories = []}: FormRecord): Data {
  const {userId} = person, of = (kind: Kind, items: NonNullable<FormRecord['incomeCategories']>) => items.map(item => ({...item, kind, work: item.work === true, archivedAt: null, version: 0}));
  return {
    order: {...NO_ORDER, ...order}, user: {...person, defaultAccountId, displayName: '', email: '', isSuper: false, version: 0}, people: [], viewers: [], currencies, netWorth: {total: null, rateOn: null, withoutRate: []},
    accounts: accounts.map(item => ({...item, ownerUserId: userId, archivedAt: null, version: 0})), categories: [...of('expense', categories), ...of('income', incomeCategories)],
  };
}
const ratesFromDevice = ({rates}: FormRecord): Rate[] => rates.map(item => ({source: null, ...item, rateId: `${item.currency} ${item.rateOn}`, removedAt: null, version: 0}));

type Start = {
  origin: string; identity: Identity; /** The sign-in has said so. Until then nothing can be asked. */ known: boolean; /** It could not be asked, so nothing will come before the app is opened again. */ broken: boolean;
  /** What the device keeps for the forms, undefined while that is being read. */ form: FormRecord | null | undefined;
  /** The figures of the last time. The app opens with them at once. */ copy: Opening | null;
  /** Nobody waits any longer for the first load, and the app opens with the forms. */ hurry: boolean; ended: () => void;
};
/** Everything the signed-in person sees, held in memory. It is gone when the component that uses this goes. */
export function useSessionData({origin, identity, known: confirmed, broken, form, copy, hurry, ended}: Start): SessionState {
  const [state, setState] = useState<Exclude<SessionState['state'], 'ready'>>('loading');
  const [outdated, setOutdated] = useState(false), [offline, setOffline] = useState(() => !navigator.onLine), [answeredAt, setAnsweredAt] = useState<Date | null>(null);
  // Why the figures that the app opened with are not said to be on their way any more: no network, no answer for long, or a load that failed.
  const [away, setAway] = useState(() => !navigator.onLine), [late, setLate] = useState(false), [missed, setMissed] = useState(false), /** They were not this person's to see. */ [refused, setRefused] = useState(false);
  /** How often the first load was tried again early, and the next time. */
  const early = useRef<{tries: number; timer?: ReturnType<typeof setTimeout>}>({tries: 0});
  const loadedAt = useRef(0), open = useRef(true), latest = useRef(0), who = useRef(identity);
  /** What the next load that succeeds has to do as well, whichever that is. */
  const next = useRef({tell: false, now: false});
  who.current = identity;
  const waiting = useWaitingList(identity.id, () => void latestRefresh.current());
  const [sending, setSending] = useState<string | null>(null), [stuck, setStuck] = useState(false), [busy, setBusy] = useState(false), [run, setRun] = useState<Sender['run']>(null), restUntil = useRef(0), running = useRef<Promise<boolean>>(Promise.resolve(false));

  /** A person removed from the list, or a sign-in that has ended, stops the whole session, whatever the call was. */
  const watched = async <T,>(work: Promise<T>): Promise<T> => {
    try { return await work; } catch (error) {
      if (error instanceof Problem && error.status === 401 && open.current) ended();
      if (error instanceof Problem && error.code === 'not_allowed') {book.clear(); setRefused(true); setState('not_allowed'); dropForm()}
      throw error;
    }
  };
  /** How often the connection went. */
  const lostTimes = useRef(0);
  const call: Call = (path, body, within) => watched(callApi(origin, who.current, path, body, within)), book = useBook(call, open), {load: loadLoan, ...loan} = useLoan(call, open), {data, rates, merchants, tell, loadRates, takeRates, loadMerchants} = book;
  /** What each currency and day came to. */
  const found = useRef(new Map<string, Promise<Rate[]>>()), latestTake = useRef(takeRates), lookedOn = useRef(''), [finding, setFinding] = useState(false), goldAt = useRef(0), goldAsked = useRef<Promise<Rate[]> | null>(null), [findingGold, setFindingGold] = useState(false);
  /**
   * Loads everything again but the rates and the merchants. Balances have no version, so only the answer to the latest
   * question counts. Every load that succeeds, and nothing else, is followed by sending what waits: without one nothing is
   * tried, so nothing is locked by a try that could not have worked. `now` is for a person who asked, and for a connection
   * that came back.
   */
  const load = async ({afterSaving = false, now = false} = {}): Promise<Heard> => {
    if (!open.current) return 'failed';
    const turn = ++latest.current, since = book.orders(), losses = lostTimes.current;
    loadedAt.current = Date.now();
    clearTimeout(early.current.timer);
    if (now) next.current.now = true;
    // That nobody could be asked says nothing about the connection.
    if (!confirmed) {
      next.current.tell = true;
      setOffline(true);
      setState('offline');
      return 'offline';
    }
    try {
      const [session, {accounts: money, gold = [], netWorth}, {categories, order}] = await Promise.all([
        call<Pick<Data, 'user' | 'people' | 'viewers' | 'currencies'>>('/api/session'), call<Pick<Data, 'accounts' | 'netWorth'> & {gold?: Account[]}>('/api/accounts'), call<Pick<Data, 'categories' | 'order'>>('/api/categories')]), accounts = [...money, ...gold];
      // A later question has its own answer.
      if (turn !== latest.current || !open.current) return 'loaded';
      early.current.tries = FIRST_AGAIN_MS.length;
      setOutdated(false);
      // An answer that was still on its way when the connection went does not mean that it is back.
      if (losses === lostTimes.current) setOffline(false);
      setAnsweredAt(new Date());
      book.take({...session, netWorth, accounts, categories, order}, since);
      const today = localDay(), held = accounts.filter(({archivedAt, currency}) => !archivedAt && isOnline(currency));
      if (held.length && lookedOn.current !== today) {lookedOn.current = today; void findToday(held, today)}
      if (gold.some(({archivedAt}) => !archivedAt) && Date.now() - goldAt.current >= GOLD_AFTER_MS) void lookAtGold(gold);
      const {tell: all, now: atOnce} = next.current;
      next.current = {tell: false, now: false};
      if (all) tell(null);
      running.current = sendAll(atOnce).catch(() => /* The device has nothing to say, so nothing was tried. */ false);
      return 'loaded';
    } catch (error) {
      if (turn !== latest.current) return 'loaded';
      const answered = error instanceof Problem && error.status > 0;
      const lost = !answered || error.unknown;
      if (lost) {setOffline(true); next.current.tell = true}
      if (afterSaving) setOutdated(true);
      if (open.current && navigator.onLine && early.current.tries < FIRST_AGAIN_MS.length) early.current.timer = setTimeout(() => {if (trying.current && navigator.onLine && document.visibilityState === 'visible') void latestRefresh.current()}, FIRST_AGAIN_MS[early.current.tries++]);
      setMissed(true);
      // When a refresh fails, what is on the screen stays.
      setState(now => now === 'not_allowed' ? now : answered ? 'unavailable' : 'offline');
      return lost ? 'offline' : 'failed';
    }
  };
  const find: NonNullable<Session['find']> = async (currencies, on) => {
    const known = found.current, key = (currency: string) => `${currency} ${on}`, missing = currencies.filter(currency => !known.has(key(currency)));
    if (missing.length) {
      const forget = (failed: string[]) => {for (const currency of failed) known.delete(key(currency))};
      const answer = call<{rates: Rate[]; failed: string[]}>('/api/rates/find', {currencies: missing, on}).then(async ({rates: there, failed}) => {
        forget(failed);
        await latestTake.current(there);
        return there;
      }, error => {forget(missing); throw error});
      for (const currency of missing) known.set(key(currency), answer);
    }
    const answers = await Promise.all(currencies.map(async currency => (await known.get(key(currency)))?.filter(rate => rate.currency === currency) ?? []));
    return answers.flat();
  };
  /** Once a day: what the accounts are worth goes by the rates of today, without anybody typing them. Nothing is said when it fails. */
  const findToday = async (held: Account[], today: string) => {
    setFinding(true);
    const late = setTimeout(() => setFinding(false), FIND_WITHIN_MS);
    try {
      const rates = await find([...new Set(held.map(({currency}) => currency))], today);
      if (rates.some(rate => held.some(({currency, rateOn}) => currency === rate.currency && (rateOn ?? '') < rate.rateOn))) await load();
    } catch {/* The accounts keep the values they have. */} finally {
      clearTimeout(late);
      setFinding(false);
    }
  };
  /** Whoever asks while an answer is on its way gets the same one. That there is none says nothing to the person. */
  const findGold: NonNullable<Session['findGold']> = () => {
    goldAt.current = Date.now();
    goldAsked.current ??= call<{rates: Rate[]}>('/api/gold-price', {}).then(async ({rates: there}) => {await latestTake.current(there); return there}).finally(() => {goldAsked.current = null});
    return goldAsked.current.catch(() => []);
  };
  const lookAtGold = async (gold: Account[]) => {
    setFindingGold(true);
    const late = setTimeout(() => setFindingGold(false), FIND_WITHIN_MS), [rate] = await findGold();
    clearTimeout(late);
    setFindingGold(false);
    if (rate && isBehind(gold, rate)) await load();
  };
  /** True when it ended before everything had been tried. */
  const sendAll = async (now: boolean): Promise<boolean> => {
    if (!open.current || (!now && Date.now() < restUntil.current) || !(await waiting.look()).some(({state}) => state !== 'refused')) return false;
    const work = async (): Promise<boolean> => {
      const {saved, refused, stopped} = await sendWaiting({
        device, uid: who.current.id, held: waiting.held, told: transactionId => {setSending(transactionId); waiting.tell('changed')},
        token: () => watched(tokenOf(who.current)), send: async (command, token) => (await watched(callApi<{record: Transaction | Work}>(origin, {...who.current, token: async () => token}, '/api/commands', command))).record,
        problemOf: error => error instanceof Problem ? error : null,
      });
      if (!open.current) return false;
      if (stopped) restUntil.current = Date.now() + TRY_AGAIN_MS;
      setStuck(stopped);
      if (saved.length || refused) setRun(known => ({saved: (known?.saved ?? 0) + saved.length, refused: (known?.refused ?? 0) + refused}));
      for (const record of saved) tell(record);
      if (saved.length) {void loadMerchants(); waiting.tell('saved'); await load({afterSaving: true})}
      return stopped;
    };
    // One tab sends at a time. Without locks nothing goes wrong either: the same request is saved once.
    return navigator.locks ? navigator.locks.request(SEND_LOCK, {ifAvailable: true}, async lock => lock ? work() : false) : work();
  };
  /** What is on the screen is asked for again only once everything else was heard, so that without a connection it stays. */
  const refresh = async (now = false): Promise<void> => {
    if (!confirmed) return void load({now});
    void loadRates();
    void loadMerchants();
    next.current.tell = true;
    await loadLoan(await load({now}));
  };
  latestTake.current = takeRates;
  const latestLoad = useRef(load), latestRefresh = useRef(refresh), trying = useRef(true);
  latestLoad.current = load;
  latestRefresh.current = refresh;
  // With a connection that was lost, or something that still waits, the app keeps trying.
  const unsent = waiting.entries.some(({state}) => state !== 'refused');
  trying.current = offline || unsent || (missed && !data);
  // biome-ignore lint/correctness/useExhaustiveDependencies: loads again once the sign-in is there, when the app opened without it
  useEffect(() => {
    open.current = true;
    void latestRefresh.current();
    const seen = () => document.visibilityState === 'visible';
    // The other person may have changed something while the app was in the background.
    const returned = () => {if (seen() && (trying.current || Date.now() - loadedAt.current > REFRESH_AFTER_MS)) void latestRefresh.current()};
    const lost = () => {lostTimes.current++; setOffline(true); setAway(true)}, back = () => {setAway(false); void latestRefresh.current(true)}, again = setInterval(() => {if (trying.current && seen()) void latestRefresh.current()}, TRY_AGAIN_MS);
    document.addEventListener('visibilitychange', returned);
    addEventListener('offline', lost);
    addEventListener('online', back);
    return () => {
      open.current = false;
      clearInterval(again);
      clearTimeout(early.current.timer);
      document.removeEventListener('visibilitychange', returned);
      removeEventListener('offline', lost);
      removeEventListener('online', back);
    };
  }, [identity.token]);

  // What the form needs is kept each time something of it was loaded or changed.
  useEffect(() => {if (data && open.current) keepForm(device, who.current.id, {...data, rates: rates.list, merchants}).catch(() => {/* The app works without. */})}, [data, rates.list, merchants]);
  // So is the copy of the figures, once everything has come to a rest. The month and the first transactions are asked for with it, because
  // their screens may not have been opened. One that something later has overtaken is not kept.
  const latestCall = useRef(call);
  latestCall.current = call;
  // biome-ignore lint/correctness/useExhaustiveDependencies: the time of the answer changes together with what was loaded
  useEffect(() => {
    if (!data || !answeredAt) return;
    let over = false;
    const keep = async () => {
      const read = latestCall.current, month = monthOf(localDay()), [totals, {transactions}] = await Promise.all([read<MonthTotals>(`/api/month?${new URLSearchParams({month})}`), read<TransactionPage>('/api/transactions?limit=50')]);
      if (!over && open.current) await keepCopy(device, who.current.id, copyOf(data, totals, transactions, answeredAt));
    };
    const timer = setTimeout(() => {keep().catch(() => {/* The one from before stays, for as long as it may be shown. */})}, KEEP_AFTER_MS);
    return () => {over = true; clearTimeout(timer)};
  }, [data]);
  const own = form?.uid === identity.id ? form : null, pairs = useRef<Pair[] | null>(null), kept = useMemo(() => own && {data: fromDevice(own), rates: ratesFromDevice(own)}, [own]);
  const opened = data || refused ? null : copy, known = data ?? opened?.data ?? (state !== 'not_allowed' && (offline || hurry) ? kept?.data : null), stored = !data && !opened, updating = opened !== null && !away && !late && !missed && !(broken && !confirmed);
  useEffect(() => {
    if (!opened) return;
    const timer = setTimeout(() => setLate(true), LATE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [opened]);
  // Opened without a load, the app has only the rates of the device until others have come, or have failed to.
  const lent = useRef(false);
  if (known && !data) lent.current = true;
  const names = merchants ?? own?.merchants, {entries} = waiting;
  const written = useMemo(() => withTyped(names ?? [], entries.flatMap(({data}) => data.merchant ? [{name: String(data.merchant), categoryId: String(data.categoryId), on: String(data.occurredOn)}] : [])), [names, entries]);
  if (!known) return {state: form === undefined && state === 'offline' ? 'loading' : state, waiting, reload: () => {setState('loading'); void refresh()}};
  const send = book.sending((command, within) => call('/api/commands', command, within), afterSaving => void latestLoad.current({afterSaving}));
  const hint = async (from: string, to: string, on: string): Promise<RateHint | null> => {
    const answer = offline || !data ? null : await call<RateHint | null>(`/api/rate-hint?${new URLSearchParams({from, to, on})}`).catch(() => null);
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
  const targets = async (userId: string) => (await call<{accounts: OtherAccount[]}>(`/api/other-accounts?${new URLSearchParams({userId})}`)).accounts.filter(({archivedAt}) => !archivedAt);
  return {state: 'ready', call, session: {...known, other: null, targets, rates: {...rates, list: rates.list ?? (kept && lent.current && (!data || !rates.failures) ? kept.rates : null), load: loadRates}, find: offline || !data ? null : find, findGold: offline || !data ? null : findGold, finding: finding || findingGold || updating, merchants: written, loan, send, read: path => call(path), search: wanted => call(SEARCH, wanted), refresh: () => void refresh(), outdated, offline: offline || !data, copied: opened, updating, stored, loadedAt: opened?.answeredAt ?? answeredAt, hint, waiting: list, watch: book.watch}};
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
  // Without an answer it can still be sent again, from here.
  useHold(pending !== null);
  // Left without a clear answer: look at what was saved.
  const look = useRef(refresh);
  look.current = refresh;
  useEffect(() => () => {if (waiting.current) look.current()}, []);
  const attempt = async (): Promise<Problem | null> => {
    const current = waiting.current;
    if (!current || sending.current || !send) return null;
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
    save: async (change, saved, without) => {
      if (!send) return null;
      waiting.current ??= {command: {requestId: crypto.randomUUID(), ...change}, saved, without};
      return attempt();
    },
    clear: () => {if (!waiting.current) setStatus({busy: false, problem: null, pending: null})},
  };
}

/** The transaction, the work or the rate was deleted meanwhile, so there is nothing left to change. */
export const isDeleted = ({code, current}: Pick<Problem, 'code' | 'current'>): boolean => code === 'voided' || code === 'rate_removed'
  || (code === 'version_conflict' && current !== undefined && (('voidedAt' in current && current.voidedAt !== null) || ('rateId' in current && current.removedAt !== null)));
/** What happened and what to do about it. */
export function problemText({unknown, code, field, current}: Problem, t: Translate): string {
  if (unknown) return t('No reply. Try again: it will not be saved twice.', 'ไม่ได้รับการตอบกลับ ลองอีกครั้งได้ ระบบจะไม่บันทึกซ้ำ');
  if (isDeleted({code, current})) return t('Deleted on another device.', 'รายการนี้ถูกลบจากอุปกรณ์อื่น');
  if (code === 'version_conflict' || code === 'budget_exists') return t('Changed on another device.', 'มีการแก้ไขจากอุปกรณ์อื่น');
  if (code === 'already_paid') return t(...words.alreadyPaid);
  if (code === 'not_paid') return t(...words.notMarkedPaid);
  if (code === 'rate_exists') return t(...words.rateTaken);
  if (code === 'name_taken') return t('Choose a name not already in use.', 'ชื่อนี้มีอยู่แล้ว โปรดใช้ชื่ออื่น');
  if (code === 'not_enough_gold') return t(...words.notEnoughGold);
  if (code === 'opening_exists') return t('This account already has an opening balance.', 'บัญชีนี้มียอดเริ่มต้นแล้ว');
  if (code === 'no_change') return t('The balance is already correct.', 'ยอดตรงอยู่แล้ว');
  if (code === 'invalid_request' && /^name|^(note|merchant)$/.test(field ?? '')) return t('Use only letters, numbers and common symbols.', 'ใช้เฉพาะตัวอักษร ตัวเลข และสัญลักษณ์ทั่วไป');
  return t('Not saved. Try again.', 'ยังไม่ได้บันทึก ลองอีกครั้ง');
}
