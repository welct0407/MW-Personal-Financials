import {createContext, useContext, useEffect, useRef, useState} from 'react';
import {type Account, type Category, type Change, type Changed, type Command, type Currency, callApi, type Person, Problem, type User, type Viewer} from './api.ts';
import type {Translate} from './language.tsx';
import type {Identity} from './sign-in.ts';

export type Data = {user: User; people: Person[]; viewers: Viewer[]; currencies: Currency[]; accounts: Account[]; categories: Category[]};
/** Hears of a record that was saved or found changed, or null when anything may have changed. */
type Listener = (record: Changed | null) => void;
export type Session = Data & {
  send: (command: Command) => Promise<Changed>;
  read: <T>(path: string) => Promise<T>;
  /** Looks again at everything on the screen. */
  refresh: () => void;
  /** Calls the listener until the returned function is called. */
  watch: (listener: Listener) => () => void;
  /** A transaction was saved, but the balances could not be loaded after it. */
  outdated: boolean;
  signOut: () => void;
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
const accountId = (item: Account) => item.accountId, categoryId = (item: Category) => item.categoryId;
/** The answer to a change has no balance, so the known one stays until the list is loaded again. */
function withRecord(data: Data, record: Changed): Data {
  if ('transactionId' in record) return data;
  // A super user also changes accounts of others, which are not in this list.
  if ('accountId' in record) return record.ownerUserId !== data.user.userId ? data : {...data, accounts: merge(data.accounts, [{...data.accounts.find(item => item.accountId === record.accountId), ...record}], accountId)};
  if ('categoryId' in record) return {...data, categories: merge(data.categories, [record], categoryId)};
  return {...data, user: newer(data.user, record)};
}

const REFRESH_AFTER_MS = 60_000;
export type SessionState = {state: 'loading' | 'not_allowed' | 'unavailable'; reload: () => void} | {state: 'ready'; session: Omit<Session, 'signOut'>};

/** Everything the signed-in person sees, held in memory only. It is gone when the component that uses this goes. */
export function useSessionData(origin: string, identity: Identity, ended: () => void): SessionState {
  const [data, setData] = useState<Data | null>(null);
  const [state, setState] = useState<'loading' | 'not_allowed' | 'unavailable'>('loading');
  const [outdated, setOutdated] = useState(false);
  const loadedAt = useRef(0), open = useRef(true), latest = useRef(0), listeners = useRef(new Set<Listener>());
  const tell = (record: Changed | null) => {for (const listener of listeners.current) listener(record)};

  /** A person removed from the list, or a sign-in that has ended, stops the whole session, whatever the call was. */
  const call = async <T,>(path: string, command?: Command): Promise<T> => {
    try { return await callApi<T>(origin, identity, path, command); } catch (error) {
      if (error instanceof Problem && error.status === 401 && open.current) ended();
      if (error instanceof Problem && error.code === 'not_allowed') {setData(null); setState('not_allowed')}
      throw error;
    }
  };
  /** Loads everything again. Balances have no version, so only the answer to the latest question counts. */
  const load = async (afterSaving = false) => {
    if (!open.current) return;
    const turn = ++latest.current;
    loadedAt.current = Date.now();
    try {
      const [session, {accounts}, {categories}] = await Promise.all([
        call<Pick<Data, 'user' | 'people' | 'viewers' | 'currencies'>>('/api/session'), call<Pick<Data, 'accounts'>>('/api/accounts'), call<Pick<Data, 'categories'>>('/api/categories')]);
      if (turn !== latest.current) return;
      setOutdated(false);
      const counted = (item: Account): Account => {const now = accounts.find(each => each.accountId === item.accountId); return now ? {...item, balance: now.balance, lastUsedAt: now.lastUsedAt, hasOpening: now.hasOpening} : item};
      setData(known => known ? {...session, user: newer(known.user, session.user), accounts: merge(known.accounts, accounts, accountId).map(counted), categories: merge(known.categories, categories, categoryId)}
        : {...session, accounts, categories});
    } catch {
      if (turn !== latest.current) return;
      if (afterSaving) setOutdated(true);
      // When a refresh fails, what is on the screen stays.
      setState(now => now === 'not_allowed' ? now : 'unavailable');
    }
  };
  const refresh = () => {void load(); tell(null)};
  const latestLoad = useRef(load), latestRefresh = useRef(refresh);
  latestLoad.current = load;
  latestRefresh.current = refresh;
  useEffect(() => {
    open.current = true;
    void latestLoad.current();
    // The other person may have changed something while the app was in the background.
    const returned = () => {if (document.visibilityState === 'visible' && Date.now() - loadedAt.current > REFRESH_AFTER_MS) latestRefresh.current()};
    document.addEventListener('visibilitychange', returned);
    return () => {open.current = false; document.removeEventListener('visibilitychange', returned)};
  }, []);

  if (!data) return {state, reload: () => {setState('loading'); void load()}};
  const send = async (command: Command): Promise<Changed> => {
    try {
      const {record} = await call<{record: Changed}>('/api/commands', command);
      setData(known => known && withRecord(known, record));
      tell(record);
      if ('transactionId' in record) void latestLoad.current(true);
      return record;
    } catch (error) {
      // What was to be changed is out of reach, perhaps because a role has gone.
      if (error instanceof Problem && error.status === 404) void latestLoad.current();
      if (error instanceof Problem && error.current) {
        const {current} = error;
        setData(known => known && withRecord(known, current));
        tell(current);
      }
      throw error;
    }
  };
  return {state: 'ready', session: {...data, send, read: call, refresh, outdated, watch: listener => {listeners.current.add(listener); return () => {listeners.current.delete(listener)}}}};
}

export type Saving = {
  busy: boolean;
  problem: Problem | null;
  /** The change being saved, or waiting to be sent again. Until it is settled, nothing else can be sent. */
  pending: Command | null;
  /** A change that already has its request id is sent as that same request. */
  save: (change: Change | Command, saved?: (record: Changed) => void) => Promise<Problem | null>;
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
  const waiting = useRef<{command: Command; saved?: (record: Changed) => void} | null>(null), sending = useRef(false);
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
      const record = await send(current.command);
      waiting.current = null;
      current.saved?.(record);
    } catch (error) {
      failed = error instanceof Problem ? error : new Problem(0, 'no_answer');
      if (!failed.unknown) waiting.current = null;
    } finally { sending.current = false; }
    setStatus({busy: false, problem: failed, pending: waiting.current?.command ?? null});
    return failed;
  };
  return {
    busy, problem, pending, retry: attempt,
    save: (change, saved) => {
      waiting.current ??= {command: {requestId: crypto.randomUUID(), ...change}, saved};
      return attempt();
    },
    clear: () => {if (!waiting.current) setStatus({busy: false, problem: null, pending: null})},
  };
}

/** The transaction was deleted meanwhile, so there is nothing left to change. */
export const isDeleted = ({code, current}: Pick<Problem, 'code' | 'current'>): boolean => code === 'voided' || (code === 'version_conflict' && current !== undefined && 'transactionId' in current && current.voidedAt !== null);
/** What happened and what to do about it. */
export function problemText({unknown, code, field, current}: Problem, t: Translate): string {
  if (unknown) return t('No reply. Try again: it will not be saved twice.', 'ไม่ได้รับการตอบกลับ ลองอีกครั้งได้ ระบบจะไม่บันทึกซ้ำ');
  if (isDeleted({code, current})) return t('Deleted on another device.', 'รายการนี้ถูกลบจากอุปกรณ์อื่น');
  if (code === 'version_conflict') return t('Changed on another device.', 'มีการแก้ไขจากอุปกรณ์อื่น');
  if (code === 'name_taken') return t('Choose a name not already in use.', 'ชื่อนี้มีอยู่แล้ว โปรดใช้ชื่ออื่น');
  if (code === 'opening_exists') return t('This account already has an opening balance.', 'บัญชีนี้มียอดเริ่มต้นแล้ว');
  if (code === 'no_change') return t('The balance is already correct.', 'ยอดตรงอยู่แล้ว');
  if (code === 'invalid_request' && /^name|^note$/.test(field ?? '')) return t('Use only letters, numbers and common symbols.', 'ใช้เฉพาะตัวอักษร ตัวเลข และสัญลักษณ์ทั่วไป');
  return t('Not saved. Try again.', 'ยังไม่ได้บันทึก ลองอีกครั้ง');
}
