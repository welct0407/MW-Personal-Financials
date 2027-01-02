import {BAHT} from './amount.ts';
import type {Account} from './api.ts';
import {percentOf} from './gold.ts';
import {marks, Spoken, useLedger} from './money.tsx';
import {useSay} from './wording.ts';

/** How far the gold that is held stands above or below what was paid for it, in green or red. Nothing where there is none, or no price. */
export function GoldGain({account: {balance: weight = 0, bahtValue, cost = 0}}: {account: Account}) {
  const say = useSay(), {baht, spoken} = useLedger();
  if (weight <= 0 || typeof bahtValue !== 'number') return null;
  const gain = bahtValue - cost, percent = percentOf(gain, cost), {text} = baht(gain), up = gain > 0 && !text.startsWith('0 '), down = gain < 0 && !text.startsWith('0 ');
  const part = percent === null ? null : `${up ? '+' : down ? '\u2212' : ''}${percent.toFixed(1).replace('.', marks.decimal)}%`;
  return <span className={up ? 'money-in' : down ? 'money-out' : undefined}><Spoken text={`${up ? '+' : ''}${text}${part ? ` (${part})` : ''}`} spoken={`${say(down ? 'lossOf' : 'profitOf', {amount: spoken(Math.abs(gain), BAHT)})}${percent === null ? '' : `, ${percent.toFixed(1)}%`}`}/></span>;
}
