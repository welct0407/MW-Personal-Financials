import {type CSSProperties, type ReactNode, useEffect, useRef} from 'react';
import {Icon} from './Icon.tsx';
import {useLanguage} from './language.tsx';
import {OfflinePill} from './offline.tsx';
import type {Other} from './session.tsx';
import {addressIn, APART, type Place, type ScreenId, screens, sidebar, solid, tabs} from './screens.ts';
import {useTitleCollapsed} from './title.ts';
import {useSay} from './wording.ts';

type ShellProps = {
  place: Place; wide: boolean;
  /** Another value is another screen: it begins at its top, with the focus on `opener`, or on its title when the focus is nowhere. */
  at: string; opener: () => string | null;
  title: string; /** What the window is called: never by the name of an account or a category, because the browser keeps it in its history. */ named: string;
  /** Someone else whose app this is. */ other: Other | null;
  /** Where Back leads instead of to the screen that this one belongs to. False leaves it out. */
  back?: string | false; actions?: ReactNode;
  /** What stands beside the tabs or, with a sidebar, above it. */ buttons: ReactNode; /** A row of the sidebar that does something instead of leading somewhere. */ transfer: (() => void) | null;
  /** What stands over the screen. */ over?: ReactNode; children: ReactNode;
};
/** Whose app this is and what can be done in it, at the top of every screen of someone else's. */
function Strip({other: {person, control, exit}}: {other: Other}) {
  const say = useSay(), name = {name: person.displayName};
  return control ? <div className="view-strip"><Icon name="edit"/><span>{say('control', name)}<small>{say('controlNote')}</small></span><button className="strip-exit" type="button" aria-label={say('exitView', name)} onClick={exit}>{say('exit')}</button></div>
    : <p className="view-strip"><Icon name="view"/><span>{say('viewing', name)}</span><small>{say('readOnly')}</small></p>;
}
/** Where one's own app has the buttons that add something, one can only leave. */
export function ExitButton({other: {person, exit}}: {other: Other}) {
  const say = useSay();
  return <div className="adders"><button className="adder view-exit" type="button" aria-label={say('exitView', {name: person.displayName})} onClick={exit}><Icon name="clear"/><span>{say('exit')}</span></button></div>;
}
/** The top bar, the tabs or the sidebar, and the screen. */
export function Shell({place: {id, tab}, wide, at, opener, title: name, named, other, back, actions, buttons, transfer, over, children}: ShellProps) {
  const {t} = useLanguage(), say = useSay(), {bar, title, collapsed} = useTitleCollapsed(), heading = useRef<HTMLHeadingElement>(null), main = useRef<HTMLElement>(null), from = useRef(opener);
  from.current = opener;
  const to = addressIn(other !== null), whose = other && say(other.control ? 'control' : 'viewing', {name: other.person.displayName});
  useEffect(() => {document.title = [whose, named, __APP_NAME__].filter(Boolean).join(' · ')}, [whose, named]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when another screen opens
  useEffect(() => {
    scrollTo(0, 0);
    main.current?.scrollTo(0, 0);
    const opened = from.current(), row = opened ? document.getElementById(opened) : null;
    if (row) row.focus();
    // A link that has gone with its screen leaves the focus nowhere.
    else if (document.activeElement === document.body) heading.current?.focus({preventScroll: true});
  }, [at]);
  const items: readonly ScreenId[] = wide ? sidebar : tabs, current = wide ? screens[id].section ?? tab : tab, inside = !items.includes(id), behind = back ?? to(screens[id].back ?? tab);
  return <div className={!other ? 'app' : other.control ? 'app viewing controlling' : 'app viewing'} data-title-collapsed={collapsed ? '' : undefined}>
    <header className="topbar" ref={bar}>
      {other && <Strip other={other}/>}
      {/* A new one on each screen, so it does not keep the focus over what is said there first. */}
      {inside && behind && <a key={at} className="round-button" href={behind} aria-label={t('Back', 'กลับ')}><Icon name="back"/></a>}
      {/* As in the loan app: on every screen, but not beside Back where the bar is narrow. */}
      <img className="app-icon" src="/icons/icon-192.png" alt=""/>
      <h1 ref={heading} tabIndex={-1}>{name}</h1>
      <div className="topbar-actions"><OfflinePill/>{actions}</div>
    </header>
    {buttons}
    <nav aria-label={t('Main', 'หลัก')} style={{'--i': items.indexOf(current), '--n': items.length} as CSSProperties}>
      {items.flatMap(item => {
        const link = <a key={item} className={item === APART ? 'apart' : undefined} href={to(item)} aria-current={item !== current ? undefined : inside ? 'true' : 'page'}>
          {solid[item] ? <svg viewBox="0 0 24 24" aria-hidden="true"><path d={solid[item]}/></svg> : <Icon name="settings"/>}<span>{t(...screens[item].label)}</span></a>;
        return item === 'settings' && transfer ? [<button key="transfer" type="button" onClick={transfer}><Icon name="transfer"/><span>{say('transfer')}</span></button>, link] : [link];
      })}
    </nav>
    <main ref={main}>
      <div className="content">
        <p className="large-title" aria-hidden="true" ref={title}>{name}</p>
        {children}
        {tabs.some(item => item === id) && <footer>{__APP_NAME__} · {__APP_VERSION__}</footer>}
      </div>
    </main>
    {over}
  </div>;
}
