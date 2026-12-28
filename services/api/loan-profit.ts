import {log} from '../lib/log.ts';
import {Refusal} from '../lib/refusal.ts';

/* A person's own profit from loans that has not been paid out, from the loan app's page of partners. That page is only for
   whoever is signed in there, so it is asked with the caller's own token. It lists every partner; of the answer only the
   one figure is kept, for this one request. No part of it, no email and no token goes to the log or into an error. */

/** `off`: this environment does not ask. `none`: the loan app does not know the person. In satang, below zero too. */
export type LoanProfit = {status: 'ok'; unsettled: number} | {status: 'none' | 'off'};
/** The profit of the person with this email, asked for with the caller's token. `own`: that person is the caller. */
export type LoanReader = (authorization: string, email: string, own: boolean) => Promise<LoanProfit>;

const PATH = '/api/management/partners?limit=16', TIMEOUT_MS = 4_000, MOST_BYTES = 65_536;

/** Why there is no figure, in one word of ours, with the status when that was the reason. */
class Unusable extends Error {
  readonly outcome: string;
  readonly status: number | undefined;
  constructor(outcome: string, status?: number) {
    super(outcome);
    this.outcome = outcome;
    this.status = status;
  }
}
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Baht as they are written, "-12.3456", as a whole number of the unit that `scale` digits after the point make. */
function decimal(value: unknown): {digits: bigint; scale: number} {
  const [, sign, whole, decimals = ''] = (typeof value === 'string' && value.length <= 60 ? /^(-?)(\d+)(?:\.(\d+))?$/.exec(value) : null) ?? [];
  if (whole === undefined) throw new Unusable('answer');
  return {digits: BigInt(`${sign}${whole}${decimals}`), scale: decimals.length};
}
/** Earned less paid out, in satang. It is rounded once, half away from zero. */
export function unsettledOf(earned: unknown, paid: unknown): number {
  const a = decimal(earned), b = decimal(paid), scale = Math.max(a.scale, b.scale, 2);
  const exact = a.digits * 10n ** BigInt(scale - a.scale) - b.digits * 10n ** BigInt(scale - b.scale), unit = 10n ** BigInt(scale - 2);
  const size = ((exact < 0n ? -exact : exact) * 2n + unit) / (2n * unit), satang = Number(exact < 0n ? -size : size);
  if (!Number.isSafeInteger(satang)) throw new Unusable('answer');
  return satang === 0 ? 0 : satang;
}
/** The one row of the person with this email. Nobody, or more than one, is no figure. */
export function profitIn(answer: unknown, email: string): LoanProfit {
  // A list that goes on elsewhere may lack the person.
  if (!isObject(answer) || !Array.isArray(answer.items) || !answer.items.every(isObject) || (answer.nextCursor ?? null) !== null) throw new Unusable('answer');
  const wanted = email.trim().toLowerCase(), rows = answer.items.filter(({loginEmail}) => typeof loginEmail === 'string' && loginEmail.trim().toLowerCase() === wanted);
  return rows.length === 1 ? {status: 'ok', unsettled: unsettledOf(rows[0].netProfitEarned, rows[0].completedSettlement)} : {status: 'none'};
}

/** What was said, or null when it is not JSON. What is too long is not read to its end. */
async function bodyOf(response: Response): Promise<unknown> {
  const parts: Uint8Array[] = [];
  let bytes = 0;
  for await (const part of response.body ?? []) {
    bytes += part.length;
    if (bytes > MOST_BYTES) throw new Unusable('too_long');
    parts.push(part);
  }
  try { return JSON.parse(Buffer.concat(parts).toString()); } catch { return null; }
}

/** Reads from the service at `origin`, which the configuration has checked. Without one it asks nobody. */
export function createLoanReader(origin: string | null, timeoutMs = TIMEOUT_MS): LoanReader {
  if (origin === null) return async () => ({status: 'off'});
  return async (authorization, email, own) => {
    try {
      // No Origin: the loan app answers only its own website when one is given. A redirect would take the token elsewhere.
      const response = await fetch(origin + PATH, {headers: {authorization}, redirect: 'manual', signal: AbortSignal.timeout(timeoutMs)});
      if (response.status === 200) return profitIn(await bodyOf(response), email);
      if (response.status === 403) {
        const refused = await bodyOf(response);
        // It is the caller who is not in the loan app. About anyone else that says nothing.
        if (own && isObject(refused) && refused.code === 'access_denied') return {status: 'none'};
      } else await response.body?.cancel();
      throw new Unusable('refused', response.status);
    } catch (error) {
      const timedOut = error instanceof Error && error.name === 'TimeoutError';
      log('WARNING', 'loan_profit_failed', error instanceof Unusable ? {outcome: error.outcome, status: error.status} : {outcome: timedOut ? 'timeout' : 'no_answer'});
      throw new Refusal(503, 'loan_unavailable');
    }
  };
}
