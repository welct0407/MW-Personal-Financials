import {log} from '../lib/log.ts';
import {Refusal} from '../lib/refusal.ts';

/* A person's own profit from loans that has not been paid out, from the loan app's page of partners. For one person, named in
   the settings, also what the business owes them: they paid for it with their own money. That is on its page of cash. Both
   pages are only for whoever is signed in there, so they are asked with the caller's own token. They list everybody; of the
   answers only these two figures are kept, for this one request. No part of them, no name, no email and no token goes to the
   log or into an error. */

/** `off`: this environment does not ask. `none`: the loan app does not know the person. In satang, below zero too. */
export type LoanProfit = {status: 'ok'; unsettled: number} | {status: 'none' | 'off'};
/** `none`: nothing is owed, or nobody asked, which is not told apart. `missing`: it is not known. In satang, above zero. */
export type LoanCash = {status: 'ok'; amount: number} | {status: 'none' | 'missing'};
/** The profit is only `missing` here where the cash still counts. Otherwise the whole answer is an error. */
export type LoanAnswer = (LoanProfit | {status: 'missing'}) & {owed: LoanCash};
/** The figures of this person, asked for with the caller's token. `own`: that person is the caller. */
export type LoanReader = (authorization: string, person: {userId: string; email: string}, own: boolean) => Promise<LoanAnswer>;

const PARTNERS = '/api/management/partners?limit=16', CASH = '/api/management/cash-position', TIMEOUT_MS = 4_000, MOST_BYTES = 65_536;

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
/** The one row of the person with this email, if there is exactly one. */
function rowOf(answer: unknown, email: string): Record<string, unknown> | null {
  // A list that goes on elsewhere may lack the person.
  if (!isObject(answer) || !Array.isArray(answer.items) || !answer.items.every(isObject) || (answer.nextCursor ?? null) !== null) throw new Unusable('answer');
  const wanted = email.trim().toLowerCase(), rows = answer.items.filter(({loginEmail}) => typeof loginEmail === 'string' && loginEmail.trim().toLowerCase() === wanted);
  return rows.length === 1 ? rows[0] : null;
}
/** Nobody, or more than one, is no figure. */
export function profitIn(answer: unknown, email: string): LoanProfit {
  const row = rowOf(answer, email);
  return row ? {status: 'ok', unsettled: unsettledOf(row.netProfitEarned, row.completedSettlement)} : {status: 'none'};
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

/** The label of that row, which is also the name of the person among those who hold cash. */
function nameIn(answer: unknown, email: string): string {
  const label = rowOf(answer, email)?.label;
  if (typeof label !== 'string' || !label.trim()) throw new Unusable('no_name');
  return label;
}
/** What the business owes the one holder with this name. Nobody, or more than one, is not known. */
export function owedIn(answer: unknown, name: string): LoanCash {
  if (!isObject(answer) || !Array.isArray(answer.holders) || !answer.holders.every(isObject)) throw new Unusable('answer');
  const plain = (label: unknown) => typeof label === 'string' ? label.normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase() : null, rows = answer.holders.filter(({label}) => plain(label) === plain(name));
  if (rows.length !== 1) throw new Unusable(rows.length ? 'many_holders' : 'no_holder');
  // Money that belongs to the business has no figure here: then this is 0, and not even that is said.
  const amount = unsettledOf(rows[0].reimbursementDue, '0');
  if (amount < 0) throw new Unusable('answer');
  return amount ? {status: 'ok', amount} : {status: 'none'};
}

/** What was said to one question: 200, or 403 with its reason. */
type Said = {status: number; body: unknown};
const used = ({status, body}: Said): unknown => {if (status !== 200) throw new Unusable('refused', status); return body};
/**
 * Reads from the service at `origin`, which the configuration has checked. Without one it asks nobody. `cashPerson` is the only
 * person for whom the page of cash is asked for, too, at the same time.
 */
export function createLoanReader(origin: string | null, cashPerson: string | null = null, timeoutMs = TIMEOUT_MS): LoanReader {
  if (origin === null) return async () => ({status: 'off', owed: {status: 'none'}});
  const ask = async (path: string, authorization: string): Promise<Said> => {
    try {
      // No Origin: the loan app answers only its own website when one is given. A redirect would take the token elsewhere.
      const response = await fetch(origin + path, {headers: {authorization}, redirect: 'manual', signal: AbortSignal.timeout(timeoutMs)}), {status} = response;
      if (status === 200 || status === 403) return {status, body: await bodyOf(response)};
      await response.body?.cancel();
      throw new Unusable('refused', status);
    } catch (error) { throw error instanceof Unusable ? error : new Unusable(error instanceof Error && error.name === 'TimeoutError' ? 'timeout' : 'no_answer'); }
  };
  /** Gives null for what is not to be had. In the log that is one word, and nothing of the answer. */
  const tried = async <T>(event: string, work: () => Promise<T>): Promise<T | null> => {
    try { return await work(); } catch (error) {
      const {outcome, status} = error instanceof Unusable ? error : new Unusable('answer');
      log('WARNING', event, {outcome, status});
      return null;
    }
  };
  return async (authorization, {userId, email}, own) => {
    const withCash = userId === cashPerson, partners = ask(PARTNERS, authorization), cash = withCash ? ask(CASH, authorization) : null;
    // Whichever fails is dealt with below, also when that is not at once.
    for (const question of [partners, cash]) question?.catch(() => {});
    const profit = await tried('loan_profit_failed', async (): Promise<LoanProfit> => {
      const said = await partners;
      // It is the caller who is not in the loan app. About anyone else that says nothing.
      if (own && said.status === 403 && isObject(said.body) && said.body.code === 'access_denied') return {status: 'none'};
      return profitIn(used(said), email);
    });
    if (!cash) {
      if (!profit) throw new Refusal(503, 'loan_unavailable');
      return {...profit, owed: {status: 'none'}};
    }
    const owed = await tried('loan_cash_failed', async () => {
      const answer = used(await cash), name = await partners.then(said => nameIn(used(said), email)).catch(() => {throw new Unusable('no_name')});
      return owedIn(answer, name);
    });
    return {...profit ?? {status: 'missing'}, owed: owed ?? {status: 'missing'}};
  };
}
