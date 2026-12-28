import {cameBack, isFree, touched} from './holds.ts';

/* New versions apply by themselves: the new worker takes over, and the page is loaded again, as soon as nothing holds it
   up (holds.ts). Until then the old version goes on working, in every tab that has it. */

/** Coming back asks for a new version at most this often. While the app is on the screen it is asked for by itself. */
const ASK_AGAIN_MS = 60_000, ASK_MS = 15 * 60_000, TRY_MS = 1_000, ANSWER_MS = 2_000;

/** The build that a worker belongs to. An older one does not know the question. */
const buildOf = (worker: ServiceWorker) => new Promise<string>(resolve => {
  const {port1, port2} = new MessageChannel();
  port1.onmessage = ({data}) => resolve(String(data));
  setTimeout(() => resolve('unknown'), ANSWER_MS);
  worker.postMessage({type: 'WHICH_BUILD'}, [port2]);
});

/*
 * No build loads the page again twice, whatever the browser reports afterwards. Which ones did is written on the page's own
 * entry in the history of the tab: that survives exactly this, and is there where nothing may be stored. If it cannot be
 * written, the page is not loaded again.
 */
const written = (): string[] => {const {builds} = history.state ?? {}; return Array.isArray(builds) ? builds : []};
const applied = written();
function loadAgain(build: string) {
  applied.push(build);
  try { history.replaceState({builds: applied}, ''); } catch { return; }
  if (written().includes(build)) location.reload();
}

/** Called once. It also hears every touch, without which an iPhone does not show that a button is pressed (:active). */
export function keepUpToDate() {
  const finger = ({touches}: TouchEvent) => touched(touches.length);
  for (const name of ['touchstart', 'touchend', 'touchcancel'] as const) addEventListener(name, finger, {capture: true, passive: true});
  for (const name of ['pointerdown', 'pointerup', 'click', 'keydown', 'input', 'wheel'] as const) addEventListener(name, () => touched(), {capture: true, passive: true});
  addEventListener('pointermove', ({buttons}) => {if (buttons) touched()}, {capture: true, passive: true});
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;

  const workers = navigator.serviceWorker;
  let registration: ServiceWorkerRegistration | undefined, askedAt = 0, timer: ReturnType<typeof setInterval> | undefined;
  /** The new version has taken over, so this page is of the one before. */
  let old = false, trying = false;
  /** What was told to take over. A browser does that when it is ready, which can take it minutes. */
  const told = new Set<ServiceWorker>();
  const attempt = async () => {
    const ready = registration?.active ? registration.waiting : null, taken = old, next = taken ? workers.controller : ready && !told.has(ready) ? ready : null;
    if (!next) {clearInterval(timer); timer = undefined; return;}
    if (trying || !isFree(document.hidden)) return;
    trying = true;
    const build = await buildOf(next);
    trying = false;
    if (!taken) {
      told.add(next);
      if (!applied.includes(build)) next.postMessage({type: 'ACTIVATE_UPDATE'});
    } else if (applied.includes(build)) old = false;
    // Something may have begun meanwhile.
    else if (isFree(document.hidden)) loadAgain(build);
  };
  /** Never at once: a browser that is told to change the worker while the page is asking for things can take minutes over it. */
  const soon = () => {timer ??= setInterval(attempt, TRY_MS)};
  // Where there was none, the first worker takes over the page that brought it. That is no new version.
  let controlled = workers.controller !== null;
  workers.addEventListener('controllerchange', () => {
    old ||= controlled;
    controlled = true;
    soon();
  });
  const ask = () => {
    if (!registration || document.hidden || !navigator.onLine || Date.now() - askedAt < ASK_AGAIN_MS) return;
    askedAt = Date.now();
    registration.update().catch(() => {/* The next time asks again. */});
  };
  for (const name of ['focus', 'pageshow', 'online']) addEventListener(name, ask);
  setInterval(ask, ASK_MS);
  document.addEventListener('visibilitychange', () => {
    // Behind another app an iPhone stops the page before long. What could not be done there is done now.
    if (!document.hidden) cameBack();
    ask();
    soon();
  });
  workers.register('/sw.js', {updateViaCache: 'none'}).then(value => {
    registration = value;
    askedAt = Date.now(); // Opening the page has just made the browser ask.
    const watch = () => value.installing?.addEventListener('statechange', soon);
    value.addEventListener('updatefound', watch);
    // The browser may have found the new build before this code ran: it is then already waiting or installing.
    soon();
    watch();
  }).catch(() => {/* The app still works online without the worker. */});
}
