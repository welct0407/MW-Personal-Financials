import {type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState} from 'react';
import {deviceLanguage, type Language, LanguageContext, useLanguage} from './language.tsx';
import {SessionContext, useSessionData} from './session.tsx';
import {codeOf, type Identity, type SignIn, startSignIn} from './sign-in.ts';
import {usePwaUpdate} from './usePwaUpdate.ts';
import {Workspace} from './Workspace.tsx';

type Phase = 'starting' | 'unavailable' | 'signed_out' | 'sign_out_failed';

export function App() {
  const update = usePwaUpdate();
  const [phase, setPhase] = useState<Phase>('starting'), [identity, setIdentity] = useState<Identity | null>(null), [ended, setEnded] = useState(false);
  const [language, setLanguage] = useState<Language>(deviceLanguage);
  const signIn = useRef<SignIn>(null);
  useEffect(() => {
    if (!__WEB_CONFIG__) return;
    let stop: (() => void) | undefined, closed = false;
    startSignIn(__WEB_CONFIG__).then(started => {
      if (closed) return;
      signIn.current = started;
      stop = started.watch(next => {
        setIdentity(next);
        if (next) setEnded(false);
        else setPhase(now => now === 'sign_out_failed' ? now : 'signed_out');
      }, () => setPhase('unavailable'));
    }, () => {if (!closed) setPhase('unavailable')});
    return () => {closed = true; stop?.()};
  }, []);
  useLayoutEffect(() => {document.documentElement.lang = language}, [language]);
  /** Removing the identity takes the whole signed-in app, and what it holds in memory, away at once. */
  const signOut = useCallback((after: 'asked' | 'ended') => {
    setIdentity(null);
    setEnded(after === 'ended');
    setPhase('signed_out');
    signIn.current?.signOut().catch(() => setPhase('sign_out_failed'));
  }, []);

  const card = update && <UpdateCard update={update}/>;
  return <LanguageContext value={language}>
    {identity && __WEB_CONFIG__ ? <SignedIn key={identity.id} origin={__WEB_CONFIG__.apiOrigin} identity={identity} signOut={signOut} setLanguage={setLanguage} update={card}/>
      : <SignedOut phase={__WEB_CONFIG__ ? phase : 'not_configured'} ended={ended} signIn={() => signIn.current?.signIn() ?? Promise.reject(new Error('Not started'))} signOut={signOut} update={card}/>}
  </LanguageContext>;
}

function UpdateCard({update}: {update: () => void}) {
  const {t} = useLanguage();
  return <div className="card notice" role="status"><p>{t('A new version is ready.', 'มีเวอร์ชันใหม่พร้อมใช้งาน')}</p><button className="primary-button" type="button" onClick={update}>{t('Update Now', 'อัปเดตเลย')}</button></div>;
}

/** One message in the middle of the screen, for everyone who is not (yet) in the app. */
function Gate({title, children, update}: {title: string; children: ReactNode; update: ReactNode}) {
  const heading = useRef<HTMLHeadingElement>(null);
  // A new title is a new state, so it is read out.
  useEffect(() => {
    document.title = title === __APP_NAME__ ? title : `${title} · ${__APP_NAME__}`;
    heading.current?.focus({preventScroll: true});
  }, [title]);
  return <main className="gate">
    {update}
    <div className="card gate-card"><img className="app-icon" src="/icons/icon-192.png" alt=""/><h1 ref={heading} tabIndex={-1}>{title}</h1>{children}</div>
    <footer>{__APP_NAME__} · {__APP_VERSION__}</footer>
  </main>;
}

type SignedOutProps = {phase: Phase | 'not_configured'; ended: boolean; signIn: () => Promise<void>; signOut: (after: 'asked') => void; update: ReactNode};
function SignedOut({phase, ended, signIn, signOut, update}: SignedOutProps) {
  const {t} = useLanguage();
  const [waiting, setWaiting] = useState(false), [failed, setFailed] = useState<string | null>(null);
  if (phase === 'not_configured') return <Gate title={t('Sign-In Is Not Set Up', 'ยังไม่ได้ตั้งค่าการลงชื่อเข้าใช้')} update={update}><p>{t('This copy of the app was built without its settings. Open the app from its usual address.', 'แอปเวอร์ชันนี้สร้างขึ้นโดยไม่มีการตั้งค่า โปรดเปิดแอปจากที่อยู่เว็บที่ใช้ประจำ')}</p></Gate>;
  if (phase === 'unavailable') return <Outage retry={() => location.reload()} update={update}/>;
  if (phase === 'sign_out_failed') return <Gate title={t('Unable to Sign Out', 'ออกจากระบบไม่ได้')} update={update}>
    <p>{t('You may still be signed in on this device.', 'คุณอาจยังลงชื่อเข้าใช้บนอุปกรณ์นี้อยู่')}</p>
    <button className="primary-button" type="button" onClick={() => signOut('asked')}>{t('Try Again', 'ลองอีกครั้ง')}</button>
  </Gate>;
  if (phase === 'starting') return <Connecting update={update}/>;
  const start = () => {
    setWaiting(true);
    setFailed(null);
    signIn().catch(error => setFailed(codeOf(error) || 'unknown')).finally(() => setWaiting(false));
  };
  return <Gate title={__APP_NAME__} update={update}>
    <p>{t('Track accounts, spending and budgets together.', 'ดูบัญชี รายจ่าย และงบประมาณร่วมกัน')}</p>
    <div role="status">{ended && !failed && <p>{t('Your sign-in has ended. Sign in again.', 'การลงชื่อเข้าใช้สิ้นสุดแล้ว โปรดลงชื่อเข้าใช้อีกครั้ง')}</p>}</div>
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
function Connecting({update}: {update: ReactNode}) {
  const {t} = useLanguage();
  return <Gate title={__APP_NAME__} update={update}><p className="connecting" role="status"><span className="spinner" aria-hidden="true"/>{t('Connecting', 'กำลังเชื่อมต่อ')}</p></Gate>;
}
function Outage({retry, update}: {retry: () => void; update: ReactNode}) {
  const {t} = useLanguage();
  return <Gate title={t('Unable to Check Sign-In', 'ตรวจสอบการลงชื่อเข้าใช้ไม่ได้')} update={update}>
    <p>{t('Check your connection, then try again. You stay signed in.', 'ตรวจสอบการเชื่อมต่อแล้วลองอีกครั้ง คุณยังลงชื่อเข้าใช้อยู่')}</p>
    <button className="primary-button" type="button" onClick={retry}>{t('Try Again', 'ลองอีกครั้ง')}</button>
  </Gate>;
}

type SignedInProps = {origin: string; identity: Identity; signOut: (after: 'asked' | 'ended') => void; setLanguage: (language: Language) => void; update: ReactNode};
function SignedIn({origin, identity, signOut, setLanguage, update}: SignedInProps) {
  const {t} = useLanguage();
  const current = useSessionData(origin, identity, () => signOut('ended'));
  const language = current.state === 'ready' ? current.session.user.language : null;
  // Before the screen is painted, so it never appears in the wrong language first.
  useLayoutEffect(() => {
    if (!language) return;
    setLanguage(language);
    return () => setLanguage(deviceLanguage);
  }, [language, setLanguage]);
  if (current.state === 'ready') return <SessionContext value={{...current.session, signOut: () => signOut('asked')}}><Workspace update={update}/></SessionContext>;
  if (current.state === 'loading') return <Connecting update={update}/>;
  if (current.state === 'unavailable') return <Outage retry={current.reload} update={update}/>;
  return <Gate title={t('This Account Has No Access', 'บัญชีนี้ไม่มีสิทธิ์เข้าใช้')} update={update}>
    <p>{identity.email}</p>
    <button className="primary-button" type="button" onClick={() => signOut('asked')}>{t('Sign Out', 'ออกจากระบบ')}</button>
  </Gate>;
}
