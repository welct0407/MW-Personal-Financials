import {type CSSProperties, type ReactNode, useEffect, useRef, useState} from 'react';
import {Accounts} from './Accounts.tsx';
import {Categories} from './Categories.tsx';
import {returnFocus} from './dialogs.tsx';
import {Icon} from './Icon.tsx';
import {useLanguage} from './language.tsx';
import {Settings} from './Settings.tsx';
import {useSaving} from './session.tsx';
import {placeFromHash, pushed, tabs} from './screens.ts';

/** True once the large title has scrolled under the top bar, so the bar shows the title instead. */
function useTitleCollapsed() {
  const bar = useRef<HTMLElement>(null), title = useRef<HTMLParagraphElement>(null);
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    let observer: IntersectionObserver | undefined;
    // The bar's height depends on the safe area, so measure again when the device turns.
    const observe = () => {
      observer?.disconnect();
      if (!bar.current || !title.current) return;
      const covered = Math.round(bar.current.getBoundingClientRect().height) + 4;
      observer = new IntersectionObserver(([entry]) => setCollapsed(entry.intersectionRatio < .98), {rootMargin: `-${covered}px 0px 0px 0px`, threshold: [0, .98, 1]});
      observer.observe(title.current);
    };
    observe();
    addEventListener('resize', observe);
    return () => {observer?.disconnect(); removeEventListener('resize', observe)};
  }, []);
  return {bar, title, collapsed};
}

/** The signed-in app: the top bar, the four tabs and the screen that is open. */
export function Workspace({update}: {update: ReactNode}) {
  const {t} = useLanguage();
  const [place, setPlace] = useState(() => placeFromHash(location.hash)), [adding, setAdding] = useState(false);
  const {bar, title, collapsed} = useTitleCollapsed();
  const currency = useSaving(), language = useSaving(), unsaved = [currency, language].find(({problem}) => problem);
  const heading = useRef<HTMLHeadingElement>(null), main = useRef<HTMLElement>(null);
  useEffect(() => {
    const follow = () => {setAdding(false); setPlace(({tab}) => placeFromHash(location.hash, tab))};
    addEventListener('hashchange', follow);
    return () => removeEventListener('hashchange', follow);
  }, []);
  const index = tabs.findIndex(tab => tab.id === place.tab), tab = tabs[index], screen = place.pushed ? pushed[place.pushed] : tab, id = place.pushed ?? tab.id;
  const label = t(...screen.label);
  useEffect(() => {document.title = `${label} · ${__APP_NAME__}`}, [label]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when another screen opens
  useEffect(() => {
    // A refused setting was read here or on the last screen. One without an answer stays until it is settled.
    currency.clear();
    language.clear();
    scrollTo(0, 0);
    main.current?.scrollTo(0, 0);
    // A link that has gone with its screen leaves the focus nowhere.
    if (document.activeElement === document.body) heading.current?.focus({preventScroll: true});
  }, [id]);
  const add = id === 'accounts' ? t('Add Account', 'เพิ่มบัญชี') : id === 'categories' ? t('Add Category', 'เพิ่มหมวดหมู่') : null;
  return <div className="app" data-title-collapsed={collapsed ? '' : undefined}>
    <header className="topbar" ref={bar}>
      {place.pushed ? <a className="round-button" href={`#${pushed[place.pushed].back ?? tab.id}`} aria-label={t('Back', 'กลับ')}><Icon name="back"/></a>
        : <img className="app-icon" src="/icons/icon-192.png" alt=""/>}
      <h1 ref={heading} tabIndex={-1}>{label}</h1>
      <div className="topbar-actions">
        {!place.pushed && <a className="round-button" href="#settings" aria-label={t('Settings', 'การตั้งค่า')}><Icon name="settings"/></a>}
        {add && <button className="round-button" type="button" aria-label={add} onClick={() => setAdding(true)}><Icon name="add"/></button>}
      </div>
    </header>
    <nav aria-label={t('Main', 'หลัก')} style={{'--i': index} as CSSProperties}>
      {tabs.map(item => <a key={item.id} href={`#${item.id}`} aria-current={item.id !== tab.id ? undefined : place.pushed ? 'true' : 'page'}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={item.icon}/></svg><span>{t(...item.label)}</span>
      </a>)}
    </nav>
    <main ref={main}>
      <div className="content">
        <p className="large-title" aria-hidden="true" ref={title}>{label}</p>
        {update}
        {id !== 'settings' && <div role="status">{unsaved && <div className="card notice">
          <p>{t('Settings not saved.', 'ยังไม่ได้บันทึกการตั้งค่า')}</p>
          {unsaved.problem?.unknown && <button className="secondary-button" type="button" onClick={() => void unsaved.retry().then(() => returnFocus())}>{t('Try Again', 'ลองอีกครั้ง')}</button>}
        </div>}</div>}
        {id === 'accounts' && <Accounts adding={adding} setAdding={setAdding}/>}
        {id === 'settings' && <Settings currency={currency} chosen={language}/>}
        {id === 'categories' && <Categories adding={adding} setAdding={setAdding}/>}
        {!place.pushed && tab.empty && <p className="card empty-state">{t(...tab.empty)}</p>}
        {!place.pushed && <footer>{__APP_NAME__} · {__APP_VERSION__}</footer>}
      </div>
    </main>
  </div>;
}
