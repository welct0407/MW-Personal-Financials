import {type ReactNode, useEffect, useLayoutEffect, useRef, useState} from 'react';
import type {Call} from './acting.ts';
import type {Person} from './api.ts';
import {ChoiceSheet, mustGo, staysInForm} from './dialogs.tsx';
import {type Language, LanguageContext, useLanguage, usePageLanguage} from './language.tsx';
import type {Message} from './Messages.tsx';
import {LedgerContext, openDefault} from './money.tsx';
import {OfflineContext, UpdatingContext, useForLong} from './offline.tsx';
import {useOrders} from './orders.ts';
import {OtherApp} from './Other.tsx';
import {Screens} from './Screens.tsx';
import {rowOf} from './Settings.tsx';
import {useSaving, useSession} from './session.tsx';
import {addressIn, insteadOf, placeFromHash} from './screens.ts';
import {useWide} from './wide.ts';
import {type Say, sayIn, useSay} from './wording.ts';

/** Someone else whose app is open. Whether anything can be changed is chosen when it opens, and stays so until it closes. */
type Opened = {person: Person; control: boolean};
/**
 * The signed-in person's app or, for a super user who opened it, the one of someone else, which takes its place. The own
 * session goes on beneath: it loads, and sends what waits, as the signed-in person.
 */
export function Workspace({call}: {call: Call}) {
  const session = useSession(), {user, people, currencies, accounts, categories, order, rates: {list: rates}, refresh, updating, waiting: {entries}} = session, /** What is said, not what can be done. */ offline = session.offline && !updating, long = useForLong(updating), say = useSay(), wide = useWide();
  const [place, setPlace] = useState(() => placeFromHash(location.hash)), [message, setMessage] = useState<Message | null>(null);
  // Whom the other app is about. No address says so: after a reload the person is in their own app.
  const [opened, setOpened] = useState<Opened | null>(null), [asking, setAsking] = useState<Person | null>(null);
  // What the person looking on chose to read each of them in, as long as the app stays open. Leaving brings back one's own.
  const {language: spoken} = useLanguage(), [chosen, setChosen] = useState<Record<string, Language>>({}), shownIn = (place.view && opened && chosen[opened.person.userId]) || spoken;
  usePageLanguage(shownIn);
  const [line, speak, silence] = useLine(sayIn(shownIn), offline, entries.some(({state}) => state !== 'refused'), opened);
  /** The row that opened it, for the way back. */
  const cameFrom = useRef<string | null>(null);
  const currency = useSaving(), language = useSaving(), orders = useOrders();
  /** Where the row for the other app stands: on More or, beside a sidebar, in Settings. */
  const home = wide ? '#settings' : '#more';
  /** However the other person's app was left: nothing of it stays, and what was changed there is looked at again here. */
  const left = () => {
    if (!opened) return;
    setOpened(null);
    speak(say('backToOwn'));
    refresh();
  };
  const latest = useRef(left);
  latest.current = left;
  const drawn = useRef(location.hash);
  useLayoutEffect(() => {
    const follow = (event: HashChangeEvent) => {
      if (staysInForm(event)) return;
      const next = placeFromHash(location.hash);
      setPlace(({tab}) => placeFromHash(location.hash, tab));
      setMessage(known => known && (known.on === null || known.on === location.hash) ? known : null);
      if (!next.view) latest.current();
    };
    addEventListener('hashchange', follow);
    // The address can change after the first drawing began and before anything listened.
    if (drawn.current !== location.hash) setPlace(({tab}) => placeFromHash(location.hash, tab));
    return () => removeEventListener('hashchange', follow);
  }, []);
  // With a sidebar there is no More: everything in it stands there. An address of a screen that is gone leads to what took its place.
  const instead = place.view && !opened ? home : insteadOf(place) ?? (wide && place.id === 'more' ? addressIn(place.view)('overview') : null);
  useEffect(() => {if (instead && place.hash !== instead) mustGo(instead)}, [instead, place]);

  /** Takes everything of the other person away at once, says why, and looks at what is still allowed. */
  const end = (word: 'walletEnded' | 'saveUnknown', person: Person) => {
    cameFrom.current = null;
    setOpened(null);
    setMessage({text: say(word, {name: person.displayName}), on: home});
    mustGo(home);
    refresh();
  };
  const open = (person: Person, control: boolean) => {
    setOpened({person, control});
    location.hash = '#view/overview';
  };
  const go = (person: Person) => {
    cameFrom.current = rowOf(person);
    setAsking(person);
  };
  const names = Object.fromEntries([user, ...people].map(person => [person.userId, person.displayName])), shown = instead ? placeFromHash(instead) : place;
  if (shown.view && opened) return <LanguageContext value={shownIn}><OfflineContext value={offline}>{line}
    <OtherApp key={opened.person.userId} own={session} call={call} {...opened} names={names} place={shown} wide={wide} speak={speak} exit={() => location.replace(home)} speakIn={next => {silence(); setChosen(known => ({...known, [opened.person.userId]: next}))}} ended={word => end(word, opened.person)}/>
  </OfflineContext></LanguageContext>;
  const name = {name: asking?.displayName ?? ''};
  return <OfflineContext value={offline}><UpdatingContext value={long}>{line}<LedgerContext value={{userId: user.userId, names, currencies, accounts, categories, order: {...order, ...orders.unsaved}, defaultAccountId: openDefault(user.defaultAccountId, accounts), rates}}>
    <Screens place={shown} wide={wide} orders={orders} message={message} setMessage={setMessage} speak={speak} own={{currency, language, go, cameFrom}}/>
    {asking && <ChoiceSheet title={say('openWallet', name)} cancel={say('cancel')} close={() => setAsking(null)} choices={[
      {text: say('chooseRead'), note: say('chooseReadNote'), choose: () => open(asking, false)}, {text: say('chooseControl'), note: say('chooseControlNote', name), choose: () => open(asking, true)}]}/>}
  </LedgerContext></UpdatingContext></OfflineContext>;
}
/**
 * The line that only a screen reader hears. It says by itself that the connection went and that it is back, but not when
 * what is sent then will say so. In the other person's app that is told only later, and nothing can be added offline.
 */
function useLine(say: Say, offline: boolean, unsent: boolean, opened: Opened | null): [ReactNode, (text: string) => void, /** Takes back what was said: it was in another language. */ () => void] {
  const [said, setSaid] = useState<{text: string; turn: number} | null>(null), was = useRef(false);
  // A new element each time, so the same words are heard again.
  const speak = (text: string) => setSaid(known => ({text, turn: (known?.turn ?? 0) + 1})), changed = useRef(() => {});
  changed.current = () => {
    if (offline) speak(!opened ? say('offlineSpoken') : opened.control ? say('controlOffline', {name: opened.person.displayName}) : say('offline')); else if (was.current && (opened || !unsent)) speak(say('onlineSpoken')); else setSaid(null);
    was.current = offline;
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when the connection goes or comes
  useEffect(() => changed.current(), [offline]);
  return [<p key="line" className="visually-hidden" role="status">{said && <span key={said.turn}>{said.text}</span>}</p>, speak, () => setSaid(null)];
}
