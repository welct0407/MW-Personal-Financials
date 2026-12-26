import {createContext, useContext, useEffect, useRef, useState} from 'react';
import {type Account, type Category, type Change, type Changed, type Command, type Currency, callApi, type Person, Problem, type User} from './api.ts';
import type {Translate} from './language.tsx';
import type {Identity} from './sign-in.ts';

export type Data = {user: User; people: Person[]; currencies: Currency[]; accounts: Account[]; categories: Category[]};
export type Session = Data & {send: (command: Command) => Promise<Changed>; refresh: () => void; signOut: () => void};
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
function withRecord(data: Data, record: Changed): Data {
  if ('accountId' in record) return {...data, accounts: merge(data.accounts, [record], accountId)};
  if ('categoryId' in record) return {...data, categories: merge(data.categories, [record], categoryId)};
  return {...data, user: newer(data.user, record)};
}

const REFRESH_AFTER_MS = 60_000;
export type SessionState = {state: 'loading' | 'not_allowed' | 'unavailable'; reload: () => void} | {state: 'ready'; session: Omit<Session, 'signOut'>};

/** Everything the signed-in person sees, held in memory only. It is gone when the component that uses this goes. */
export function useSessionData(origin: string, identity: Identity, ended: () => void): SessionState {
  const [data, setData] = useState<Data | null>(null);
  const [state, setState] = useState<'loading' | 'not_allowed' | 'unavailable'>('loading');
  const loadedAt = useRef(0), open = useRef(true);

  /** A person removed from the list, or a sign-in that has ended, stops the whole session, whatever the call was. */
  const call = async <T,>(path: string, command?: Command): Promise<T> => {
    try { return await callApi<T>(origin, identity, path, command); } catch (error) {
      if (error instanceof Problem && error.status === 401 && open.current) ended();
      if (error instanceof Problem && error.code === 'not_allowed') {setData(null); setState('not_allowed')}
      throw error;
    }
  };
  const load = async () => {
    if (!open.current) return;
    loadedAt.current = Date.now();
    try {
      const [session, {accounts}, {categories}] = await Promise.all([
        call<Pick<Data, 'user' | 'people' | 'currencies'>>('/api/session'), call<Pick<Data, 'accounts'>>('/api/accounts'), call<Pick<Data, 'categories'>>('/api/categories')]);
      setData(known => known ? {...session, user: newer(known.user, session.user), accounts: merge(known.accounts, accounts, accountId), categories: merge(known.categories, categories, categoryId)}
        : {...session, accounts, categories});
    } catch {
      // When a refresh fails, what is on the screen stays.
      setState(now => now === 'not_allowed' ? now : 'unavailable');
    }
  };
  const latestLoad = useRef(load);
  latestLoad.current = load;
  useEffect(() => {
    open.current = true;
    void latestLoad.current();
    // The other person may have changed something while the app was in the background.
    const returned = () => {if (document.visibilityState === 'visible' && Date.now() - loadedAt.current > REFRESH_AFTER_MS) void latestLoad.current()};
    document.addEventListener('visibilitychange', returned);
    return () => {open.current = false; document.removeEventListener('visibilitychange', returned)};
  }, []);

  if (!data) return {state, reload: () => {setState('loading'); void load()}};
  const send = async (command: Command): Promise<Changed> => {
    try {
      const {record} = await call<{record: Changed}>('/api/commands', command);
      setData(known => known && withRecord(known, record));
      return record;
    } catch (error) {
      if (error instanceof Problem && error.current) {
        const {current} = error;
        setData(known => known && withRecord(known, current));
      }
      throw error;
    }
  };
  return {state: 'ready', session: {...data, send, refresh: () => void latestLoad.current()}};
}

export type Saving = {
  busy: boolean;
  problem: Problem | null;
  /** The change being saved, or waiting to be sent again. Until it is settled, nothing else can be sent. */
  pending: Change | null;
  save: (change: Change, saved?: (record: Changed) => void) => Promise<Problem | null>;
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
  const [{busy, problem, pending}, setStatus] = useState<{busy: boolean; problem: Problem | null; pending: Change | null}>({busy: false, problem: null, pending: null});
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
      waiting.current ??= {command: {...change, requestId: crypto.randomUUID()}, saved};
      return attempt();
    },
    clear: () => {if (!waiting.current) setStatus({busy: false, problem: null, pending: null})},
  };
}

/** What happened and what to do about it. */
export function problemText({unknown, code}: Problem, t: Translate): string {
  if (unknown) return t('No reply. Try again: it will not be saved twice.', 'ไม่ได้รับการตอบกลับ ลองอีกครั้งได้ ระบบจะไม่บันทึกซ้ำ');
  if (code === 'version_conflict') return t('Changed on another device.', 'มีการแก้ไขจากอุปกรณ์อื่น');
  if (code === 'name_taken') return t('Choose a name not already in use.', 'ชื่อนี้มีอยู่แล้ว โปรดใช้ชื่ออื่น');
  if (code === 'invalid_request') return t('Use only letters, numbers and common symbols.', 'ใช้เฉพาะตัวอักษร ตัวเลข และสัญลักษณ์ทั่วไป');
  return t('Not saved. Try again.', 'ยังไม่ได้บันทึก ลองอีกครั้ง');
}
