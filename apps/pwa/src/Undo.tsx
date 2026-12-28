import {useHold} from './holds.ts';
import {useLanguage} from './language.tsx';

/** So long the person can look something up in another app first. */
const KEPT_MS = 5 * 60_000;
/** Takes back what was just done. It is only on offer as long as it stands there. */
export function Undo({busy, act}: {busy?: boolean; act: () => void}) {
  const {t} = useLanguage();
  useHold(true, 'seen', KEPT_MS);
  return <button className="secondary-button" type="button" aria-busy={busy} onClick={act}>{t('Undo', 'เลิกทำ')}</button>;
}
