import {type RefObject, useRef, useState} from 'react';
import {flushSync} from 'react-dom';
import type {FromLoans, LoanCash} from './worth.ts';

/* A person's own profit from loans and what the loan business owes them, which the loan app knows. Both are held in memory only
   and never kept on the device. */

type Answer = ({status: 'ok'; unsettled: number} | {status: 'none' | 'off' | 'missing'}) & {owed?: LoanCash};
/** What came of loading everything else just before: without a connection there is nothing to ask. */
export type Heard = 'loaded' | 'offline' | 'failed';

export type Loan = FromLoans & {
  /** The person asked again, and the answer is on its way. */
  busy: boolean;
  /** Asks again. Gives what is known now, or null when somebody else has asked since. */
  retry: () => Promise<FromLoans | null>;
};
const cashIn = (owed: LoanCash | undefined): LoanCash => !owed || owed.status === 'none' ? {status: 'none'} : owed.status === 'ok' && Number.isSafeInteger(owed.amount) && owed.amount > 0 ? {status: 'ok', amount: owed.amount} : {status: 'missing'};
/** Comes apart from everything else, because the loan app can take seconds. `open` is false once nobody is looking any more. */
export function useLoan(read: <T>(path: string) => Promise<T>, open: RefObject<boolean>): Loan & {load: (after: Heard) => Promise<FromLoans | null>} {
  const [figures, setFigures] = useState<FromLoans>({profit: {status: 'loading'}, owed: {status: 'none'}}), latest = useRef(figures), [busy, setBusy] = useState(false), turn = useRef(0);
  const load = async (after: Heard, draw = (change: () => void) => change()): Promise<FromLoans | null> => {
    if (!open.current) return null;
    // Only the answer to the latest question counts. Offline, what is there stays, and the screen says from when it is.
    const mine = ++turn.current;
    if (after === 'offline') return null;
    // Without any answer, what is owed is missing where it was there before. Elsewhere nobody can know that it belongs here.
    const found: FromLoans = {profit: {status: 'missing'}, owed: {status: latest.current.owed.status === 'none' ? 'none' : 'missing'}};
    try {
      const answer = after === 'failed' ? null : await read<Answer>('/api/loan-profit');
      if (answer?.status === 'ok' && Number.isSafeInteger(answer.unsettled)) found.profit = {status: 'ok', unsettled: answer.unsettled};
      else if (answer?.status === 'none' || answer?.status === 'off') found.profit = {status: 'none'};
      if (answer) found.owed = cashIn(answer.owed);
    } catch {/* An earlier figure would pass for a current one, so it goes. */}
    if (mine !== turn.current || !open.current) return null;
    latest.current = found;
    draw(() => setFigures(found));
    return found;
  };
  const retry = async () => {
    setBusy(true);
    // Drawn at once: the button goes with what it was about, and the focus is moved after that, not before.
    try { return await load('loaded', flushSync); } finally { setBusy(false); }
  };
  return {...figures, busy, retry, load: after => load(after)};
}
