import type {ReactNode} from 'react';
import {Group} from './fields.tsx';
import {Icon, type IconName} from './Icon.tsx';
import {useLanguage} from './language.tsx';
import {screens} from './screens.ts';
import {useTo} from './session.tsx';
import {useSay} from './wording.ts';

/* What is used less than the tabs. Beside a wide screen all of it is in the sidebar, or in Settings. */

/** The start of a row: a drawing and a name. */
export function RowStart({icon, text}: {icon: IconName; text: string}) {
  return <><span className="tile" aria-hidden="true"><Icon name={icon}/></span><span className="row-text">{text}</span></>;
}
function MoreLink({id}: {id: 'budgets' | 'accounts' | 'settings'}) {
  const {t} = useLanguage(), to = useTo();
  return <a className="row" href={to(id)}><RowStart icon={id} text={t(...screens[id].label)}/><Icon name="next"/></a>;
}
/** `transfer` opens the form over this screen; null where there is none, and without a connection it cannot be tapped. */
export function More({transfer, offline, children}: {transfer: (() => void) | null; offline: boolean; children?: ReactNode}) {
  const say = useSay(), row = <RowStart icon="transfer" text={say('transfer')}/>;
  return <>
    <Group note={transfer && offline && say('transferOffline')}><MoreLink id="budgets"/><MoreLink id="accounts"/>
      {transfer && (offline ? <div className="row">{row}</div> : <button className="row" type="button" onClick={transfer}>{row}</button>)}</Group>
    <Group><MoreLink id="settings"/></Group>
    {children}
  </>;
}
