import {type RefObject, useRef, useState} from 'react';
import type {LoanProfit} from './worth.ts';

/* A person's own profit from loans, which the loan app knows. It is held in memory only and never kept on the device. */

type Answer = {status: 'ok'; unsettled: number} | {status: 'none' | 'off'};
/** What came of loading everything else just before: without a connection there is nothing to ask. */
export type Heard = 'loaded' | 'offline' | 'failed';

export type Loan = {
  profit: LoanProfit;
  /** The person asked again, and the answer is on its way. */
  busy: boolean;
  /** Asks again. Gives what is known now, or null when somebody else has asked since. */
  retry: () => Promise<LoanProfit | null>;
};
/** Comes apart from everything else, because the loan app can take seconds. `open` is false once nobody is looking any more. */
export function useLoan(read: <T>(path: string) => Promise<T>, open: RefObject<boolean>): Loan & {load: (after: Heard) => Promise<LoanProfit | null>} {
  const [profit, setProfit] = useState<LoanProfit>({status: 'loading'}), [busy, setBusy] = useState(false), turn = useRef(0);
  const load = async (after: Heard): Promise<LoanProfit | null> => {
    if (!open.current) return null;
    // Only the answer to the latest question counts. Offline, what is there stays, and the screen says from when it is.
    const mine = ++turn.current;
    if (after === 'offline') return null;
    let found: LoanProfit = {status: 'missing'};
    try {
      const answer = after === 'failed' ? null : await read<Answer>('/api/loan-profit');
      if (answer?.status === 'ok' && Number.isSafeInteger(answer.unsettled)) found = {status: 'ok', unsettled: answer.unsettled};
      else if (answer?.status === 'none' || answer?.status === 'off') found = {status: 'none'};
    } catch {/* An earlier figure would pass for a current one, so it goes. */}
    if (mine !== turn.current || !open.current) return null;
    setProfit(found);
    return found;
  };
  const retry = async () => {
    setBusy(true);
    try { return await load('loaded'); } finally { setBusy(false); }
  };
  return {profit, busy, retry, load};
}
