import {createContext, type ReactNode, useContext, useRef} from 'react';
import {Icon} from './Icon.tsx';
import {type Language, useLanguage} from './language.tsx';
import {dayText} from './money.tsx';
import {localDay} from './months.ts';
import {useSay, type Word} from './wording.ts';

/* What is said, in place, while there is no connection. */

export const OfflineContext = createContext(false);
/** In the top bar of every screen. A state, not a button. */
export function OfflinePill() {
  const say = useSay();
  return useContext(OfflineContext) && <span className="offline-pill"><Icon name="offline"/><span>{say('offline')}</span></span>;
}
/**
 * Whether what could not be loaded is only away because there is no connection. `failures` is how often in a row it has
 * failed. When the connection is back this stays true until the next answer: only a try of its own that fails is a failure.
 */
export function useAway(failures: number): boolean {
  const offline = useContext(OfflineContext), without = useRef(0);
  if (!failures) without.current = 0; else if (offline) without.current = failures;
  return failures > 0 && without.current === failures;
}
/** What stands where something could not be loaded. A screen says it once, however many parts are missing (style.css). */
export function OfflineHere({text = 'offlineHere'}: {text?: Word}) {
  const say = useSay();
  return <div className="card empty-state offline-here"><p>{say(text)}</p></div>;
}
/** All there is of a tab when the app was opened without a connection. */
export function OfflineCard({text, children}: {text: Word; children?: ReactNode}) {
  const say = useSay();
  return <div className="card empty-state"><h2>{say('offlineTitle')}</h2><p>{say(text)}</p>{children}</div>;
}
const timeText = (at: Date, language: Language): string => {
  const time = new Intl.DateTimeFormat('en-GB', {hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).format(at), day = localDay(at);
  return day === localDay() ? time : `${dayText(day, language)}, ${time}`;
};
/** How old the figures below it are, while they cannot be loaded again. */
export function FiguresFrom({at}: {at: Date | null}) {
  const {language} = useLanguage(), say = useSay();
  return useContext(OfflineContext) && at && <p className="note note-above">{say('figuresFrom', {time: timeText(at, language)})}</p>;
}
