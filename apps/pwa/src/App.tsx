import {type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState} from 'react';
import {device} from './device.ts';
import {BUDGETS} from './features.ts';
import {holdWhile, useHold} from './holds.ts';
import {deviceLanguage, type Language, LanguageContext, useLanguage, usePageLanguage} from './language.tsx';
import {useLeaving} from './leaving.tsx';
import {SessionContext, useSessionData} from './session.tsx';
import {codeOf, type Identity, rememberedId, type SignIn, startSignIn} from './sign-in.ts';
import {dropCopy, type FormRecord, listWaiting, type Opening, readForm, usableCopy} from './waiting.ts';
import {dropForm, type WaitingList} from './waiting-list.ts';
import {useSay} from './wording.ts';
import {Workspace} from './Workspace.tsx';

type Phase = 'starting' | 'unavailable' | 'signed_out' | 'sign_out_failed';

/** How long someone who may type an entry waits for the first load, how long the device may take to say what it keeps, and how long signing out may take. */
const OPEN_AFTER_MS = 5_000, READ_WITHIN_MS = 2_000, SIGN_OUT_WITHIN_MS = 8_000;
const later = <T,>(ms: number, value: T) => new Promise<T>(resolve => {setTimeout(() => resolve(value), ms)});

/**
 * The person as the device knows them, for as long as the sign-in has not said who is there. On an iPhone that can take
 * minutes when requests hang. It shows the figures of the last time, and opens the forms for expenses and income: without a
 * token nothing can be asked or sent.
 */
const asKnown = new Map<string, Identity>();
function knownPerson(id: string): Identity {
  const known = asKnown.get(id) ?? {id, email: null, token: () => Promise.reject(new Error('Not signed in yet'))};
  asKnown.set(id, known);
  return known;
}

export function App() {
  const [phase, setPhase] = useState<Phase>('starting'), [identity, setIdentity] = useState<Identity | null>(null), [ended, setEnded] = useState<'plain' | 'waiting' | null>(null);
  const [language, setLanguage] = useState<Language>(deviceLanguage);
  // What the device keeps, read once. Undefined until then. With a copy of the figures nobody waits for the sign-in to see them.
  const [{form, copy}, setKept] = useState<Kept>(UNREAD), [hurry, setHurry] = useState(false), online = useOnline();
  const signIn = useRef<SignIn>(null), starting = useRef<Promise<SignIn>>(null), leaving = useRef(0), /** Whoever it was about has gone, so what the device still says comes too late. */ over = useRef(false);
  useEffect(() => {
    const config = __WEB_CONFIG__;
    if (!config) return;
    let stop: (() => void) | undefined, closed = false;
    const read = readForm(device).catch(() => null);
    const take = (form: FormRecord | null) => {
      if (closed || over.current) return;
      // Whom the sign-in left here is looked at in the same moment, so nobody sees the figures of someone else.
      const next = {form, copy: copyFor(form, rememberedId(config))};
      setKept(now => now.form ? now : next);
    };
    void Promise.race([read, later(READ_WITHIN_MS, null)]).then(take);
    // A slow device still gets it, only later. Whose it is, is looked at wherever it is used.
    void read.then(form => {if (form) take(form)});
    void read.then(() => dropCopy(device)).catch(() => {/* It is not shown, and is tried again at the next start. */});
    const timer = setTimeout(() => setHurry(true), OPEN_AFTER_MS), started = startSignIn(config);
    starting.current = started;
    started.then(started => {
      if (closed) return;
      signIn.current = started;
      stop = started.watch(next => {
        setIdentity(next);
        // What the device keeps belongs to who is signed in, and goes with the sign-in.
        dropForm(next?.id);
        setKept(now => now.form && now.form.uid !== next?.id ? GONE : now);
        if (next) setEnded(null);
        else {
          over.current = true;
          setKept(GONE);
          setPhase(now => now === 'sign_out_failed' ? now : 'signed_out');
        }
      }, () => setPhase('unavailable'));
    }, () => {if (!closed) setPhase('unavailable')});
    return () => {closed = true; clearTimeout(timer); stop?.()};
  }, []);
  /** Removing the identity takes the whole signed-in app, and what it holds in memory, away at once. */
  const signOut = useCallback((after: 'asked' | 'ended', id?: string) => {
    over.current = true;
    setIdentity(null);
    setKept(GONE);
    dropForm();
    setPhase('signed_out');
    setEnded(after === 'ended' ? 'plain' : null);
    // What waits stays for this person. That it does is said without a name.
    if (after === 'ended' && id) listWaiting(device, id).then(({entries}) => {if (entries.length) setEnded(now => now && 'waiting')}, () => {});
    const mine = ++leaving.current, signedOut = holdWhile((starting.current ?? Promise.reject(new Error('Not started'))).then(started => started.signOut()));
    // Without a network the sign-in may not even have started. Then the person is told, and not signed out in name only.
    Promise.race([signedOut, later(SIGN_OUT_WITHIN_MS, null).then(() => {throw new Error('Too late')})]).catch(() => {if (mine === leaving.current) setPhase('sign_out_failed')});
    signedOut.then(() => {if (mine === leaving.current) setPhase('signed_out')}, () => {});
  }, []);

  // While the sign-in is still looking, the form data says whose device this is: it is removed whenever that person leaves.
  const person = identity ?? (form && (phase === 'unavailable' || (phase === 'starting' && (copy || !online || hurry))) ? knownPerson(form.uid) : null);
  return <LanguageContext value={language}>
    {person && __WEB_CONFIG__ ? <SignedIn key={person.id} origin={__WEB_CONFIG__.apiOrigin} identity={person} known={identity !== null} broken={phase === 'unavailable'} form={form} copy={form?.uid === person.id ? copy : null} hurry={hurry} signOut={signOut} setLanguage={setLanguage}/>
      : <SignedOut phase={__WEB_CONFIG__ ? phase : 'not_configured'} ended={ended} online={online} signIn={() => signIn.current?.signIn() ?? Promise.reject(new Error('Not started'))} signOut={signOut}/>}
  </LanguageContext>;
}
type Kept = {form: FormRecord | null | undefined; /** Only of the person whom the sign-in remembers. */ copy: Opening | null};
const UNREAD: Kept = {form: undefined, copy: null}, GONE: Kept = {form: null, copy: null};
/** Nothing in it may keep the app from opening as it does without one. */
function copyFor(form: FormRecord | null, remembered: string | null): Opening | null {
  try { return usableCopy(form, remembered); } catch { return null; }
}
/** Whether the browser thinks that there is a network. It can be wrong when it says yes. */
function useOnline(): boolean {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const look = () => setOnline(navigator.onLine);
    addEventListener('online', look);
    addEventListener('offline', look);
    return () => {removeEventListener('online', look); removeEventListener('offline', look)};
  }, []);
  return online;
}

/** One message in the middle of the screen, for everyone who is not (yet) in the app. */
function Gate({title, children}: {title: string; children: ReactNode}) {
  const heading = useRef<HTMLHeadingElement>(null);
  usePageLanguage(useLanguage().language);
  // A new title is a new state, so it is read out.
  useEffect(() => {
    document.title = title === __APP_NAME__ ? title : `${title} · ${__APP_NAME__}`;
    heading.current?.focus({preventScroll: true});
  }, [title]);
  return <main className="gate">
    <div className="card gate-card"><img className="app-icon" src="/icons/icon-192.png" alt=""/><h1 ref={heading} tabIndex={-1}>{title}</h1>{children}</div>
    <footer>{__APP_NAME__} · {__APP_VERSION__}</footer>
  </main>;
}

type SignedOutProps = {phase: Phase | 'not_configured'; ended: 'plain' | 'waiting' | null; online: boolean; signIn: () => Promise<void>; signOut: (after: 'asked') => void};
function SignedOut({phase, ended, online, signIn, signOut}: SignedOutProps) {
  const {t} = useLanguage(), say = useSay();
  const [waiting, setWaiting] = useState(false), [failed, setFailed] = useState<string | null>(null);
  // The Google window is open, and answers this page.
  useHold(waiting);
  if (phase === 'not_configured') return <Gate title={t('Sign-In Is Not Set Up', 'ยังไม่ได้ตั้งค่าการลงชื่อเข้าใช้')}><p>{t('This copy of the app was built without its settings. Open the app from its usual address.', 'แอปเวอร์ชันนี้สร้างขึ้นโดยไม่มีการตั้งค่า โปรดเปิดแอปจากที่อยู่เว็บที่ใช้ประจำ')}</p></Gate>;
  if (phase === 'unavailable') return <Outage retry={() => location.reload()}/>;
  if (phase === 'sign_out_failed') return <Gate title={t('Unable to Sign Out', 'ออกจากระบบไม่ได้')}>
    <p>{t('You may still be signed in on this device.', 'คุณอาจยังลงชื่อเข้าใช้บนอุปกรณ์นี้อยู่')}</p>
    <button className="primary-button" type="button" onClick={() => signOut('asked')}>{t('Try Again', 'ลองอีกครั้ง')}</button>
  </Gate>;
  if (phase === 'starting') return <Connecting/>;
  if (!online && !ended) return <First text={say('firstText')} retry={() => location.reload()}/>;
  const start = () => {
    setWaiting(true);
    setFailed(null);
    signIn().catch(error => setFailed(codeOf(error) || 'unknown')).finally(() => setWaiting(false));
  };
  return <Gate title={__APP_NAME__}>
    <p>{BUDGETS ? t('Track accounts, spending and budgets together.', 'ดูบัญชี รายจ่าย และงบประมาณร่วมกัน') : t('Track accounts, spending and income together.', 'ดูบัญชี รายจ่าย และรายรับร่วมกัน')}</p>
    <div role="status">{ended && !failed && <p>{ended === 'waiting' ? say('endedWaiting') : t('Your sign-in has ended. Sign in again.', 'การลงชื่อเข้าใช้สิ้นสุดแล้ว โปรดลงชื่อเข้าใช้อีกครั้ง')}</p>}</div>
    <button className="google-button" type="button" aria-disabled={waiting} aria-describedby={failed ? 'sign-in-problem' : undefined} onClick={() => {if (!waiting) start()}}>
      <svg viewBox="0 0 48 48" aria-hidden="true">
        <path fill="#ea4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
        <path fill="#4285f4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
        <path fill="#fbbc05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
        <path fill="#34a853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
      </svg>{t('Sign in with Google', 'ลงชื่อเข้าใช้ด้วย Google')}
    </button>
    {failed && <p className="gate-problem" id="sign-in-problem" role="alert">{signInProblem(failed, t)}</p>}
  </Gate>;
}
function signInProblem(code: string, t: ReturnType<typeof useLanguage>['t']): string {
  if (['auth/popup-blocked', 'auth/popup-closed-by-user', 'auth/cancelled-popup-request'].includes(code)) return t('The Google window was closed or blocked. Allow pop-ups for this app, then try again.', 'หน้าต่าง Google ถูกปิดหรือถูกบล็อก อนุญาตป๊อปอัปสำหรับแอปนี้แล้วลองอีกครั้ง');
  if (code === 'auth/network-request-failed') return t('There is no connection. Connect to the internet, then try again.', 'ไม่มีการเชื่อมต่อ เชื่อมต่ออินเทอร์เน็ตแล้วลองอีกครั้ง');
  return t(`Sign-in did not finish. Try again. (${code})`, `ลงชื่อเข้าใช้ไม่สำเร็จ ลองอีกครั้ง (${code})`);
}
function Busy({children}: {children: ReactNode}) {
  return <Gate title={__APP_NAME__}><p className="connecting" role="status"><span className="spinner" aria-hidden="true"/>{children}</p></Gate>;
}
function Connecting() {
  const {t} = useLanguage();
  return <Busy>{t('Connecting', 'กำลังเชื่อมต่อ')}</Busy>;
}
/** In place of the app, while a new version is on its way. */
export function Updating() {
  return <LanguageContext value={deviceLanguage}><Busy>{deviceLanguage === 'th' ? 'กำลังอัปเดต' : 'Updating'}</Busy></LanguageContext>;
}
function Outage({retry}: {retry: () => void}) {
  const {t} = useLanguage();
  return <Gate title={t('Unable to Check Sign-In', 'ตรวจสอบการลงชื่อเข้าใช้ไม่ได้')}>
    <p>{t('Check your connection, then try again. You stay signed in.', 'ตรวจสอบการเชื่อมต่อแล้วลองอีกครั้ง คุณยังลงชื่อเข้าใช้อยู่')}</p>
    <button className="primary-button" type="button" onClick={retry}>{t('Try Again', 'ลองอีกครั้ง')}</button>
  </Gate>;
}

/** Nothing can be typed yet: this device has to be online once. The app goes on by itself when it is. */
function First({text, retry}: {text: string; retry: () => void}) {
  const {t} = useLanguage(), say = useSay();
  return <Gate title={say('firstTitle')}><p>{text}</p><button className="primary-button" type="button" onClick={retry}>{t('Try Again', 'ลองอีกครั้ง')}</button></Gate>;
}

type SignedInProps = {origin: string; identity: Identity; /** The sign-in has said so. */ known: boolean; /** It could not be asked. */ broken: boolean; form: FormRecord | null | undefined; copy: Opening | null; hurry: boolean; signOut: (after: 'asked' | 'ended', id?: string) => void; setLanguage: (language: Language) => void};
function SignedIn({origin, identity, known, broken, form, copy, hurry, signOut, setLanguage}: SignedInProps) {
  const say = useSay();
  const current = useSessionData({origin, identity, known, broken, form, copy, hurry, ended: () => signOut('ended', identity.id)});
  const language = current.state === 'ready' ? current.session.user.language : null;
  // Before the screen is painted, so it never appears in the wrong language first.
  useLayoutEffect(() => {
    if (!language) return;
    setLanguage(language);
    return () => setLanguage(deviceLanguage);
  }, [language, setLanguage]);
  if (current.state === 'ready') return <SessionContext value={{...current.session, signOut: () => signOut('asked')}}><Workspace call={current.call}/></SessionContext>;
  if (current.state === 'loading') return <Connecting/>;
  if (current.state === 'offline') return <First text={say('firstLoad')} retry={current.reload}/>;
  if (current.state === 'unavailable') return <Outage retry={current.reload}/>;
  return <NoAccess email={identity.email} waiting={current.waiting} signOut={() => signOut('asked')}/>;
}
/** What was typed stays here until the person signs out, which asks about it. */
function NoAccess({email, waiting, signOut}: {email: string | null; waiting: WaitingList; signOut: () => void}) {
  const {t} = useLanguage(), say = useSay(), {ask, failed, question} = useLeaving({waiting, offline: false, plainly: true, signOut}), count = waiting.entries.length;
  return <Gate title={t('This Account Has No Access', 'บัญชีนี้ไม่มีสิทธิ์เข้าใช้')}>
    <p>{email}</p>
    {count > 0 && <p>{say(count === 1 ? 'noAccessOne' : 'noAccessMany', {count: String(count)})}</p>}
    <button className="primary-button" type="button" onClick={ask}>{t('Sign Out', 'ออกจากระบบ')}</button>
    {failed && <p className="gate-problem" role="alert">{say('notRemoved')}</p>}
    {question}
  </Gate>;
}
