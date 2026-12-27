import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {device} from './device.ts';
import {countPerson, DeviceProblem, deleteEntry, editEntry, forgetPerson, keepExpense, listWaiting, type Outcome, openEntry, removeForm, restoreEntry, type Typed, type Waiting} from './waiting.ts';

/** What one tab tells the others: that the list changed, that something was saved, or that an entry was deleted. */
type News = 'changed' | 'saved' | {deleted: string};
export type WaitingList = {
  /** The person's expenses that are still on this device, in the order they were typed. */
  entries: Waiting[];
  /** Some were written by a newer version of the app, so they are not shown here. */
  newer: boolean;
  /** Rejects when the device did not keep it. */
  keep: (typed: Typed, state: 'waiting' | 'maybe') => Promise<void>;
  /** Looks whether the entry can be changed. From then on this tab does not send it, until it is released. */
  open: (transactionId: string) => Promise<Outcome>;
  release: (transactionId: string) => void;
  edit: (before: Waiting, after: Pick<Waiting, 'data' | 'labels'>) => Promise<Outcome>;
  remove: (entry: Waiting) => Promise<Outcome>;
  restore: (entry: Waiting) => Promise<void>;
  /** Deleted in another tab, as opposed to sent. */
  wasDeleted: (transactionId: string) => boolean;
  held: (transactionId: string) => boolean;
  /** Everything of this person on the device, as the question before signing out counts it. */
  count: () => Promise<Waiting[]>;
  /** Removes that and the form data. False when there is more, or something was sent, since it was counted. */
  forget: (counted: Waiting[]) => Promise<boolean>;
  look: () => Promise<Waiting[]>;
  tell: (news: News) => void;
};
const CHANNEL = 'mw-wallet';

/** The person's waiting expenses, as the device has them now. `saved`: another tab has sent some. */
export function useWaitingList(uid: string, saved: () => void): WaitingList {
  const [{entries, newer}, setList] = useState<{entries: Waiting[]; newer: boolean}>({entries: [], newer: false}), inHand = useRef(new Set<string>()), deleted = useRef(new Set<string>()), channel = useRef<BroadcastChannel | null>(null), heard = useRef(saved);
  heard.current = saved;
  const look = useCallback(async () => {
    try {
      const list = await listWaiting(device, uid);
      setList({entries: list.entries, newer: list.newer > 0});
      return list.entries;
    } catch (error) {
      setList({entries: [], newer: error instanceof DeviceProblem && error.code === 'newer'});
      return [];
    }
  }, [uid]);
  useEffect(() => {
    void look();
    const returned = () => {if (document.visibilityState === 'visible') void look()};
    document.addEventListener('visibilitychange', returned);
    // Without it, the other tabs see a change when the person returns to them.
    const others = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CHANNEL);
    channel.current = others;
    if (others) others.onmessage = ({data}: MessageEvent<News>) => {
      if (typeof data === 'object') deleted.current.add(data.deleted);
      void look();
      if (data === 'saved') heard.current();
    };
    return () => {document.removeEventListener('visibilitychange', returned); others?.close(); channel.current = null};
  }, [look]);
  const actions = useMemo(() => {
    const tell = (news: News) => {channel.current?.postMessage(news); void look()};
    const release = (transactionId: string) => {inHand.current.delete(transactionId)};
    return {
      look, tell, release, held: (transactionId: string) => inHand.current.has(transactionId), wasDeleted: (transactionId: string) => deleted.current.has(transactionId),
      keep: async (typed: Typed, state: 'waiting' | 'maybe') => {
        await keepExpense(device, uid, typed, state);
        // Where the browser has a say in what it clears away first, this asks to be left alone.
        void navigator.storage?.persist?.().catch(() => {});
        tell('changed');
      },
      open: async (transactionId: string) => {
        inHand.current.add(transactionId);
        const outcome = await openEntry(device, uid, transactionId).catch(error => {release(transactionId); throw error});
        if (!outcome.done) {release(transactionId); void look()}
        return outcome;
      },
      edit: async (before: Waiting, after: Pick<Waiting, 'data' | 'labels'>) => {const outcome = await editEntry(device, before, after); tell('changed'); return outcome},
      remove: async (entry: Waiting) => {const outcome = await deleteEntry(device, entry); tell(outcome.done ? {deleted: entry.transactionId} : 'changed'); return outcome},
      restore: async (entry: Waiting) => {await restoreEntry(device, entry); deleted.current.delete(entry.transactionId); tell('changed')},
      count: () => countPerson(device, uid),
      forget: async (counted: Waiting[]) => {const gone = await forgetPerson(device, uid, counted); tell('changed'); return gone},
    };
  }, [uid, look]);
  return {entries, newer, ...actions};
}

/** Takes the form data off the device, or that of everyone but one person. It is not needed for anything else, so nothing waits for it. */
export const dropForm = (except?: string): void => {removeForm(device, except).catch(() => {/* There is no storage, or it is tried again at the next start. */})};
