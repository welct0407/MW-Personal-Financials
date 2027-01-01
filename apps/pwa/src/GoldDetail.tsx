import {useContext} from 'react';
import {AccountLogo} from './AccountLogo.tsx';
import {BAHT, GOLD} from './amount.ts';
import type {Account} from './api.ts';
import {Group} from './fields.tsx';
import {averageOf, percentOf} from './gold.ts';
import {useLanguage} from './language.tsx';
import {dayText, marks, Spoken, useLedger} from './money.tsx';
import {localDay} from './months.ts';
import {OfflineContext} from './offline.tsx';
import {isOld, rateOf} from './rates.ts';
import {useSession} from './session.tsx';
import {type Open, OwnTransactions} from './Transactions.tsx';
import {useSay} from './wording.ts';

/* An account that holds gold: what it weighs, what that is worth, and what was paid for it. */

/** What is there, and how far that is above or below its cost. Without a price it is only the weight. */
function GoldCard({account}: {account: Account}) {
  const say = useSay(), {balance, baht, money, spoken} = useLedger(), {cost = 0, bahtValue, rateOn, balance: weight = 0} = account, held = balance(account);
  if (typeof bahtValue !== 'number') return <div className="card balance"><div className="balance-of"><AccountLogo account={account}/><h2>{say('weight')}</h2></div><p><Spoken text={held.text} spoken={held.spoken}/></p></div>;
  const worth = baht(bahtValue), gain = bahtValue - cost, percent = percentOf(gain, cost), {text} = baht(gain), up = gain > 0 && !text.startsWith('0 '), down = gain < 0 && !text.startsWith('0 ');
  const part = percent === null ? null : `${up ? '+' : down ? '\u2212' : ''}${percent.toFixed(1).replace('.', marks.decimal)}%`;
  return <div className="card balance">
    <div className="balance-of"><AccountLogo account={account}/><h2>{say(rateOn && rateOn < localDay() ? 'worthThen' : 'worthToday')}</h2></div>
    <p><Spoken text={worth.text} spoken={worth.spoken}/></p>
    {weight > 0 && <p className="about"><b className={up ? 'money-in' : down ? 'money-out' : undefined}><Spoken text={`${up ? '+' : ''}${text}${part ? ` (${part})` : ''}`} spoken={`${say(down ? 'lossOf' : 'profitOf', {amount: spoken(Math.abs(gain), BAHT)})}${percent === null ? '' : `, ${percent.toFixed(1)}%`}`}/></b></p>}
    <small><Spoken text={money(weight, GOLD)} spoken={spoken(weight, GOLD)}/></small>
  </div>;
}
/** The account with what was bought and sold. */
export function GoldDetail({account, open}: {account: Account; open: Open}) {
  const say = useSay(), {language} = useLanguage(), {baht, rates} = useLedger(), {send, finding, copied} = useSession(), offline = useContext(OfflineContext), still = copied !== null || offline;
  const today = localDay(), weight = account.balance ?? 0, average = averageOf({weight, cost: account.cost ?? 0}), rate = rateOf(rates ?? [], GOLD, today), ofToday = rate?.rateOn === today, /** What was deleted does not count. */ unused = !account.hasOpening && !account.lastUsedAt;
  return <>
    <GoldCard account={account}/>
    {send && <div className="two-buttons">
      <button className="secondary-button" type="button" disabled={still} onClick={() => open({sheet: 'gold', mode: 'buy', account})}>{say('buy')}</button>
      <button className="secondary-button" type="button" disabled={still || weight <= 0} onClick={() => open({sheet: 'gold', mode: 'sell', account})}>{say('sell')}</button>
    </div>}
    {(average !== null || rate) && <Group note={say('goldPer')}>
      {average !== null && <div className="row fact gold-fact"><span className="row-text">{say('averageCost')}</span><span className="row-value figure"><Spoken text={baht(average).text} spoken={baht(average).spoken}/></span></div>}
      {rate && <div className="row fact gold-fact"><span className="row-text"><span>{say(ofToday ? 'goldPriceToday' : 'goldPriceLast')}</span>{!ofToday && <small className={isOld(rate.rateOn, today) ? 'old' : undefined}>{dayText(rate.rateOn, language)}</small>}</span><span className="row-value figure"><Spoken text={baht(rate.bahtAmount).text} spoken={baht(rate.bahtAmount).spoken}/></span></div>}
    </Group>}
    {send && (unused || (rates && !rate && !finding)) && <Group>
      {unused && <button className="row row-action" type="button" disabled={still} onClick={() => open({sheet: 'gold', mode: 'own', account})}>{say('goldOwned')}</button>}
      {rates && !rate && !finding && <button className="row row-action" type="button" disabled={still} onClick={() => open({sheet: 'rate', currency: GOLD})}>{say('addPrice')}</button>}
    </Group>}
    <OwnTransactions key={account.accountId} filter={{accountId: account.accountId}} inAccount={account.accountId} open={open} empty={<div className="card empty-state"><h2>{say('none')}</h2></div>}/>
  </>;
}
