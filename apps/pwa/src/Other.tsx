import {useEffect, useRef, useState} from 'react';
import {actingAs, type Call, type Post} from './acting.ts';
import {type Person, Problem, type Rate, type RateHint, type User} from './api.ts';
import {useBook} from './book.ts';
import type {Data} from './data.ts';
import {returnFocus, useCovered} from './dialogs.tsx';
import {forMoney, isBehind, isGold} from './gold.ts';
import {useHold} from './holds.ts';
import {useLanguage} from './language.tsx';
import type {Message} from './Messages.tsx';
import {LedgerContext, openDefault} from './money.tsx';
import {type Heard, useLoan} from './loan.ts';
import {FIND_WITHIN_MS, GOLD_AFTER_MS} from './rates.ts';
import type {Account} from './records.ts';
import {OfflineHere, useAway} from './offline.tsx';
import {useOrders} from './orders.ts';
import {Screens} from './Screens.tsx';
import {type Other, type Session, SessionContext, useSession} from './session.tsx';
import {type Place, screens} from './screens.ts';
import {ExitButton, Shell} from './Shell.tsx';
import {useSay} from './wording.ts';

/* The whole app of another person, for a super user: to look at, or with full control. */

/** What that person has not sent is only on their own device, and nothing of theirs is ever kept on this one. */
const NOTHING_WAITS: Session['waiting'] = {
  entries: [], newer: false, sending: null, stuck: false, busy: false, run: null, told: () => {}, sendNow: async () => null,
  keep: async () => {throw new Problem(0, 'not_here')}, restore: async () => {throw new Problem(0, 'not_here')}, open: async () => ({done: null, why: 'gone', entry: null}), edit: async () => ({done: null, why: 'gone', entry: null}), remove: async () => ({done: null, why: 'gone', entry: null}),
  release: () => {}, wasDeleted: () => false, held: () => false, count: async () => [], forget: async () => false, look: async () => [], tell: () => {},
};
type Ended = 'walletEnded' | 'saveUnknown';
type OtherProps = {
  /** The signed-in person's session, which knows when it is time to look again. */ own: Session; call: Call; person: Person; control: boolean; names: Record<string, string>; place: Place; wide: boolean; speak: (text: string) => void;
  exit: () => void; speakIn: Other['speakIn']; /** The person's app can no longer be opened. */ ended: (word: Ended) => void;
};
/**
 * A session apart from one's own, with nothing in it that was not read about this person. It is in memory only and goes
 * with this component. Whom it is about and whether it can change anything are fixed as long as it lives.
 */
function useOtherSession({own, call, person, control, exit, speakIn, ended}: OtherProps): {session: Session | null; other: Other; failures: number; reload: () => Promise<void>} {
  const {userId} = person, open = useRef(true), latest = useRef(0), covered = useCovered(), [over, setOver] = useState<Other['over']>(null), [outdated, setOutdated] = useState(false), [failures, setFailures] = useState(0), [loadedAt, setLoadedAt] = useState<Date | null>(null);
  const acting = actingAs(call, userId, control), /** The last change had no answer, so it may have been saved. */ unsure = useRef(false);
  /** The right has gone. A form that is open says so itself first, because what was typed there is lost with it. */
  const gone = () => {
    if (!open.current) return;
    if (control && covered) setOver(known => known ?? (unsure.current ? 'saveUnknown' : 'controlEnded')); else ended(unsure.current ? 'saveUnknown' : 'walletEnded');
  };
  const latestGone = useRef(gone);
  latestGone.current = gone;
  const asked = async <T,>(answer: Promise<T>): Promise<T> => {
    try { return await answer; } catch (error) {
      if (error instanceof Problem && error.status === 404) latestGone.current();
      throw error;
    }
  };
  const read: Session['read'] = path => asked(acting.read(path)), search: Session['search'] = wanted => asked(acting.search(wanted));
  const book = useBook(read, open), {load: loadLoan, ...loan} = useLoan(acting.read, open), {data, rates, merchants} = book;
  // The person signed in sees in the list of people that the right has gone, too.
  const allowed = own.people.some(item => item.userId === userId && item.canView);
  useEffect(() => {if (!allowed) latestGone.current()}, [allowed]);
  const closing = useRef(ended);
  closing.current = ended;
  useEffect(() => {if (over && !covered) closing.current(over === 'saveUnknown' ? over : 'walletEnded')}, [over, covered]);

  const takeRates = useRef(book.takeRates), /** Which were taken in here. One that has gone from the list since was deleted, and does not come back. */ taken = useRef(new Set<string>());
  takeRates.current = book.takeRates;
  // The rates are everybody's, so one's own session gets them.
  const {find: ownFind, findGold: ownGold} = own, take = async (found: Rate[]) => {
    const key = ({rateId, version}: Rate) => `${rateId} ${version}`, fresh = found.filter(rate => !taken.current.has(key(rate)));
    for (const rate of fresh) taken.current.add(key(rate));
    if (fresh.length) await takeRates.current(fresh);
    return found;
  };
  /** The one who looks may have no gold, so that nobody has asked for the price yet. It is everybody's, so this changes nothing of the person's. */
  const goldAt = useRef(0), [findingGold, setFindingGold] = useState(false), lookAtGold = async (gold: Account[]) => {
    if (!ownGold || Date.now() - goldAt.current < GOLD_AFTER_MS || gold.every(({archivedAt}) => archivedAt)) return;
    goldAt.current = Date.now();
    setFindingGold(true);
    const late = setTimeout(() => setFindingGold(false), FIND_WITHIN_MS), [rate] = await take(await ownGold());
    clearTimeout(late);
    setFindingGold(false);
    if (rate && isBehind(gold, rate)) await load();
  };

  /** `told`: one's own session has just been loaded. Otherwise it finds out itself whether there is a connection. */
  const load = async ({afterSaving = false, told = false} = {}): Promise<Heard> => {
    if (!open.current) return 'failed';
    const turn = ++latest.current, since = book.orders();
    try {
      const [{user, currencies}, {accounts: money, gold = [], netWorth}, {categories, order}] = await Promise.all([
        read<{user: Omit<User, 'email' | 'language' | 'isSuper'>; currencies: Data['currencies']}>('/api/session'), read<Pick<Data, 'accounts' | 'netWorth'> & {gold?: Data['accounts']}>('/api/accounts'), read<Pick<Data, 'categories' | 'order'>>('/api/categories')]);
      if (turn !== latest.current || !open.current) return 'loaded';
      // Whom they can send money to: the signed-in person, and everybody else.
      const people = [{userId: own.user.userId, displayName: own.user.displayName, canView: false}, ...own.people.filter(item => item.userId !== userId).map(item => ({...item, canView: false}))];
      book.take({user: {...user, email: '', language: own.user.language, isSuper: false}, people, viewers: [], currencies, accounts: [...money, ...gold], netWorth, categories, order}, since);
      setOutdated(false);
      setFailures(0);
      setLoadedAt(new Date());
      if (told) book.tell(null);
      void lookAtGold(gold);
      return 'loaded';
    } catch (error) {
      if (turn !== latest.current || !open.current) return 'loaded';
      setFailures(known => known + 1);
      if (afterSaving) setOutdated(true);
      if (!told && error instanceof Problem && error.unknown) own.refresh();
      return error instanceof Problem && error.unknown ? 'offline' : 'failed';
    }
  };
  /** Everything about this person, and the loan profit after it. */
  const all = async (told = false) => {await loadLoan(await load({told}))};
  const shared = () => {void book.loadRates(); if (control) void book.loadMerchants()};
  const current = useRef({all, shared, watch: own.watch});
  current.current = {all, shared, watch: own.watch};
  useEffect(() => {
    open.current = true;
    void current.current.all();
    current.current.shared();
    // A record of one's own never comes here. When anything may have changed, everything here is asked for again.
    const stop = current.current.watch(record => {if (!record) {void current.current.all(true); current.current.shared()}});
    return () => {open.current = false; latest.current++; stop()};
  }, []);

  const other: Other = {person, control, exit, speakIn, over}, reload = () => all();
  if (!data) return {session: null, other, failures, reload};
  const sent = acting.post, post: Post | null = sent && (async (command, within) => {
    try {
      const answer = await sent(command, within);
      unsure.current = false;
      return answer;
    } catch (error) {
      if (error instanceof Problem) {
        // Not there: the record, or the right to change anything of this person? The answer to a read tells, before the form says anything.
        if (error.status === 404) await read('/api/session').catch(() => {});
        else if (!error.unknown) unsure.current = false; else if (!error.unsent) unsure.current = true;
      }
      throw error;
    }
  });
  const hint: Session['hint'] = async (from, to, on) => {
    const answer = own.offline ? null : await read<Partial<RateHint>>(`/api/rate-hint?${new URLSearchParams({from, to, on})}`).catch(() => null);
    return answer && typeof answer.fromAmount === 'number' ? answer as RateHint : null;
  };
  const find: Session['find'] = post && ownFind && (async (currencies, on) => take(await ownFind(currencies, on)));
  const findGold: Session['findGold'] = post && ownGold && (async () => {
    const found = await take(await ownGold());
    if (found.some(rate => isBehind(data.accounts.filter(isGold), rate))) void load();
    return found;
  });
  // Seen from here the signed-in person is someone else, whose accounts are known already.
  const targets: Session['targets'] = async to => to === own.user.userId ? forMoney(own.accounts).filter(({archivedAt}) => !archivedAt) : own.targets(to);
  return {other, failures, reload, session: {
    ...data, other, read, search, hint, targets, send: post && book.sending(post, afterSaving => void load({afterSaving})), rates: {...rates, load: book.loadRates}, find, findGold, finding: findingGold, merchants: merchants ?? [], loan, watch: book.watch,
    refresh: own.refresh, outdated, offline: own.offline, copied: null, updating: false, stored: false, loadedAt, waiting: NOTHING_WAITS, signOut: own.signOut,
  }};
}

export function OtherApp(props: OtherProps) {
  const {person, control, names, place, wide, speak} = props, {t} = useLanguage(), say = useSay(), {session, other, failures, reload} = useOtherSession(props), away = useAway(failures), name = {name: person.displayName}, label = t(...screens[place.id].label);
  // One's own app is where the page would come back.
  useHold(true);
  const start = useRef(() => {});
  start.current = () => speak(say(control ? 'controlOn' : 'viewingSpoken', name));
  useEffect(() => start.current(), []);
  if (session) return <SessionContext value={session}><OtherScreens place={place} wide={wide} speak={speak} names={names}/></SessionContext>;
  return <Shell place={place} wide={wide} at="loading" opener={() => null} title={label} named={label} other={other} buttons={!control && <ExitButton other={other}/>} transfer={null}>
    {away ? <OfflineHere/> : failures ? <div className="card notice" role="alert"><p>{say('viewFailed', name)}</p><button className="secondary-button" type="button" onClick={() => void reload().then(() => returnFocus())}>{t('Try Again', 'ลองอีกครั้ง')}</button></div>
      : <p className="card connecting" role="status"><span className="spinner" aria-hidden="true"/>{say('viewLoading', name)}</p>}
  </Shell>;
}
/** Messages here are about this person's records, so they are apart from one's own and go with this. */
function OtherScreens({place, wide, speak, names}: Pick<OtherProps, 'place' | 'wide' | 'speak' | 'names'>) {
  const {user, currencies, accounts, categories, order, rates} = useSession(), orders = useOrders(), [message, setMessage] = useState<Message | null>(null), {hash} = place;
  useEffect(() => setMessage(known => known && (known.on === null || known.on === hash) ? known : null), [hash]);
  return <LedgerContext value={{userId: user.userId, names, currencies, accounts, categories, order: {...order, ...orders.unsaved}, defaultAccountId: openDefault(user.defaultAccountId, accounts), rates: rates.list}}>
    <Screens place={place} wide={wide} orders={orders} message={message} setMessage={setMessage} speak={speak} own={null}/>
  </LedgerContext>;
}
