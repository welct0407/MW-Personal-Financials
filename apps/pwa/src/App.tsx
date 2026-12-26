import {type CSSProperties, useEffect, useRef, useState} from 'react';
import {screenFromHash, screens} from './screens.ts';
import {usePwaUpdate} from './usePwaUpdate.ts';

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

export function App() {
  const [current, setCurrent] = useState(() => screenFromHash(location.hash));
  const update = usePwaUpdate();
  const {bar, title, collapsed} = useTitleCollapsed();
  useEffect(() => {
    const follow = () => setCurrent(screenFromHash(location.hash));
    addEventListener('hashchange', follow);
    return () => removeEventListener('hashchange', follow);
  }, []);
  const index = screens.findIndex(item => item.id === current), screen = screens[index];
  useEffect(() => {document.title = `${screen.label} · ${__APP_NAME__}`}, [screen]);
  return <div className="app" data-title-collapsed={collapsed ? '' : undefined}>
    <header className="topbar" ref={bar}>
      <img className="app-icon" src="/icons/icon-192.png" alt=""/>
      <h1>{screen.label}</h1>
      <div className="topbar-actions"/>
    </header>
    <nav aria-label="Main" style={{'--i': index} as CSSProperties}>
      {screens.map(item => <a key={item.id} href={`#${item.id}`} aria-current={item.id === current ? 'page' : undefined}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={item.icon}/></svg><span>{item.label}</span>
      </a>)}
    </nav>
    <main>
      <p className="large-title" aria-hidden="true" ref={title}>{screen.label}</p>
      {update && <div className="card update" role="status"><p>A new version is ready.</p><button className="primary-button" type="button" onClick={update}>Update Now</button></div>}
      <p className="card empty-state">{screen.empty}</p>
      <footer>{__APP_NAME__} · {__APP_VERSION__}</footer>
    </main>
  </div>;
}
