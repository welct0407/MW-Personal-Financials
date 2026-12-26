import {useEffect, useState} from 'react';

const CHECK_INTERVAL_MS = 60_000;

/** Registers the service worker and returns an action once a new build is ready, otherwise null. */
export function usePwaUpdate(): (() => void) | null {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
    let stopped = false, registration: ServiceWorkerRegistration | undefined, lastCheck = 0;
    // An installed app can stay open for days, so look for a new build when the person returns to it.
    const check = () => {
      if (!registration || document.visibilityState !== 'visible' || !navigator.onLine || Date.now() - lastCheck < CHECK_INTERVAL_MS) return;
      lastCheck = Date.now();
      registration.update().catch(() => {/* The next return checks again. */});
    };
    for (const name of ['focus', 'pageshow', 'online']) addEventListener(name, check);
    document.addEventListener('visibilitychange', check);
    navigator.serviceWorker.register('/sw.js', {updateViaCache: 'none'}).then(value => {
      if (stopped) return;
      registration = value;
      lastCheck = Date.now(); // Opening the page has just made the browser check.
      // Without an active worker this is the first install, not an update.
      const offer = () => {if (!stopped && value.waiting && value.active) setWaiting(value.waiting)};
      const watch = () => value.installing?.addEventListener('statechange', offer);
      value.addEventListener('updatefound', watch);
      // The browser may have found the new build before this code ran: it is then already waiting or installing.
      offer();
      watch();
    }).catch(() => {/* The app still works online without the worker. */});
    return () => {
      stopped = true;
      for (const name of ['focus', 'pageshow', 'online']) removeEventListener(name, check);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);
  if (!waiting) return null;
  return () => {
    // Another tab already accepted this build, so there is nothing left to wait for.
    if (waiting.state === 'activated') {location.reload(); return;}
    navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), {once: true});
    waiting.postMessage({type: 'ACTIVATE_UPDATE'});
  };
}
