import {useRef, useState} from 'react';
import type {Command, Kind, Order} from './api.ts';
import {useHold} from './holds.ts';
import {useSession} from './session.tsx';

export type Orders = {
  /** What was set here and is not saved yet, or could not be. It is what the person sees meanwhile. */
  unsaved: Partial<Order>;
  set: (kind: Kind, categoryIds: string[]) => void; failed: boolean; busy: boolean; retry: () => void;
};
/**
 * Saves how a person sorts the categories, one request at a time. What changes meanwhile is sent after it, as one. The last
 * order that arrives counts, so a request without an answer is simply sent again: the same one while nothing has changed.
 */
export function useOrders(): Orders {
  const {send} = useSession(), wanted = useRef<Partial<Order>>({}), running = useRef(false), last = useRef<{kind: Kind; ids: string[]; command: Command} | null>(null), sender = useRef(send);
  sender.current = send;
  const [state, setState] = useState<Pick<Orders, 'unsaved' | 'failed' | 'busy'>>({unsaved: {}, failed: false, busy: false});
  useHold(Object.keys(state.unsaved).length > 0);
  const show = (failed: boolean) => setState({unsaved: {...wanted.current}, failed, busy: running.current});
  const run = async () => {
    if (running.current) return show(false);
    running.current = true;
    show(false);
    let failed = false;
    try {
      for (;;) {
        const [next] = Object.entries(wanted.current) as [Kind, string[]][];
        if (!next) break;
        const [kind, ids] = next, same = last.current?.kind === kind && last.current.ids === ids ? last.current : null;
        last.current = same ?? {kind, ids, command: {requestId: crypto.randomUUID(), operation: 'categoryOrder.set', data: {kind, categoryIds: ids}}};
        await sender.current?.(last.current.command);
        if (wanted.current[kind] === ids) delete wanted.current[kind];
      }
    } catch { failed = true; }
    running.current = false;
    show(failed);
  };
  return {...state, set: (kind, categoryIds) => {if (!send) return; wanted.current = {...wanted.current, [kind]: categoryIds}; void run()}, retry: () => void run()};
}
