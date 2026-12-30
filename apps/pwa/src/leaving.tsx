import {type ReactNode, useContext, useState} from 'react';
import {ActionSheet} from './dialogs.tsx';
import {useLanguage} from './language.tsx';
import {OfflineContext} from './offline.tsx';
import type {Waiting} from './waiting.ts';
import type {WaitingList} from './waiting-list.ts';
import {useSay} from './wording.ts';

const SEND_FIRST_MS = 8_000;
const pause = (ms: number) => new Promise<void>(resolve => {setTimeout(resolve, ms)});
type Leaving = {/** Offers to sign out. */ ask: () => void; /** What waits is being sent first. */ busy: boolean; failed: boolean; question: ReactNode};
/**
 * Signing out takes what waits on this device with it, so it asks about that first. What goes is what the question counted:
 * if that has changed since, it asks again. The person is signed out only once it is gone. `send` tries to send it before.
 * `plainly`: with nothing waiting there is nothing to ask.
 */
export function useLeaving({waiting, offline, send, plainly, signOut}: {waiting: WaitingList; offline: boolean; send?: () => Promise<unknown>; plainly?: boolean; signOut: () => void}): Leaving {
  const {t} = useLanguage(), say = useSay(), [counted, setCounted] = useState<Waiting[] | null>(null), [busy, setBusy] = useState(false), [failed, setFailed] = useState(false);
  const count = async () => {
    const found = await waiting.count().catch(() => []);
    if (plainly && !found.length) await leave(found); else setCounted(found);
  };
  const ask = async () => {
    if (busy) return;
    setFailed(false);
    if (send && !offline && waiting.entries.some(({state}) => state !== 'refused')) {
      setBusy(true);
      await Promise.race([send(), pause(SEND_FIRST_MS)]);
      setBusy(false);
    }
    await count();
  };
  const leave = async (asked: Waiting[]) => {
    try {
      if (!await waiting.forget(asked)) return await count();
    } catch {
      // Without any storage there is nothing to remove. Where something was found before, it has to go first.
      if (asked.length) return setFailed(true);
    }
    signOut();
  };
  const waits = counted?.length ?? 0, second = useContext(OfflineContext) ? ` ${say('leaveOffline')}` : '';
  return {ask: () => void ask(), busy, failed, question: counted && <ActionSheet key={waits} title={(waits ? say(waits === 1 ? 'leaveOne' : 'leaveMany', {count: String(waits)}) : t('Sign out on this device?', 'ออกจากระบบบนอุปกรณ์นี้ใช่ไหม')) + second}
    action={waits ? say('deleteAndLeave') : t('Sign Out', 'ออกจากระบบ')} cancel={t('Cancel', 'ยกเลิก')} close={() => setCounted(null)} choose={() => void leave(counted)}/>};
}
