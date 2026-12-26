import {useEffect, useState} from 'react';
import {screenFromHash, screens} from './screens.ts';
import {usePwaUpdate} from './usePwaUpdate.ts';

export function App() {
  const [current, setCurrent] = useState(() => screenFromHash(location.hash));
  const update = usePwaUpdate();
  useEffect(() => {
    const follow = () => setCurrent(screenFromHash(location.hash));
    addEventListener('hashchange', follow);
    return () => removeEventListener('hashchange', follow);
  }, []);
  const screen = screens.find(item => item.id === current) ?? screens[0];
  useEffect(() => {document.title = `${screen.label} · ${__APP_NAME__}`}, [screen]);
  return <div className="app">
    <nav aria-label="Main">
      <p className="brand">{__APP_NAME__}</p>
      {screens.map(item => <a key={item.id} href={`#${item.id}`} aria-current={item.id === current ? 'page' : undefined}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={item.icon}/></svg>{item.label}
      </a>)}
    </nav>
    <main>
      {update && <p className="update" role="status">A new version is ready. <button type="button" onClick={update}>Update now</button></p>}
      <h1>{screen.label}</h1>
      <p className="empty">{screen.empty}</p>
      <footer>{__APP_NAME__} · {__RELEASE_NUMBER__}</footer>
    </main>
  </div>;
}
