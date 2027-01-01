import {type RefObject, useRef, useState} from 'react';
import type {Post} from './acting.ts';
import {type Changed, type Command, type Merchant, Problem, type Rate, worksOf} from './api.ts';
import {type Data, merge, newer, rateId, withLoaded, withRecord} from './data.ts';

/* What is known of one person's money, held in memory only: one's own or, apart from it, that of another person. */

/** Hears of a record that was saved or found changed, or null when anything may have changed. */
export type Listener = (record: Changed | null) => void;

/** `open` is false once nobody is looking any more. */
export function useBook(read: <T>(path: string) => Promise<T>, open: RefObject<boolean>) {
  const [data, setData] = useState<Data | null>(null), [rates, setRates] = useState<{list: Rate[] | null; failures: number}>({list: null, failures: 0}), [merchants, setMerchants] = useState<Merchant[] | null>(null);
  const latestRates = useRef(0), latestMerchants = useRef(0), sorted = useRef(0), listeners = useRef(new Set<Listener>());
  const tell: Listener = record => {for (const listener of listeners.current) listener(record)};
  /** The list decides which rates there are; of one that is there, a later version is already known here at times. */
  const loadRates = async () => {
    if (!open.current) return;
    const turn = ++latestRates.current;
    try {
      const {rates: money, gold = []} = await read<{rates: Rate[]; gold?: Rate[]}>('/api/rates'), list = [...money, ...gold];
      if (turn === latestRates.current) setRates(known => ({list: list.map(rate => newer(known.list?.find(item => item.rateId === rate.rateId) ?? rate, rate)), failures: 0}));
    } catch { if (turn === latestRates.current) setRates(known => ({...known, failures: known.failures + 1})); }
  };
  const loadMerchants = async () => {
    if (!open.current) return;
    const turn = ++latestMerchants.current;
    try {
      const {merchants: list} = await read<{merchants: Merchant[]}>('/api/merchants');
      if (turn === latestMerchants.current) setMerchants(list);
    } catch { /* The ones that are known stay. */ }
  };
  const hearRate = (record: Changed) => {if ('rateId' in record) setRates(known => ({...known, list: known.list && merge(known.list, [record], rateId)}))};
  /** Takes in rates that were found. The list is asked for again after that, because one that is on its way may be without them. */
  const takeRates = async (found: Rate[]) => {
    if (rates.list && found.every(({rateId: id, version}) => rates.list?.some(item => item.rateId === id && item.version >= version))) return;
    for (const rate of found) hearRate(rate);
    await loadRates();
  };
  /** Sends a change and takes in what came of it. `reload` is for everything that has no version, such as balances. */
  const sending = (post: Post, reload: (afterSaving: boolean) => void) => async (command: Command, within?: number): Promise<Changed> => {
    try {
      const {record} = await post(command, within);
      if ('categoryIds' in record) sorted.current++;
      setData(known => known && withRecord(known, record));
      tell(record);
      hearRate(record);
      if ('rateId' in record) void loadRates();
      if ('transactionId' in record) void loadMerchants();
      // A rate changes no balance, only what it is worth. An account that is back may be the default again.
      if ('transactionId' in record || worksOf(record).length || 'rateId' in record || command.operation === 'account.restore') reload(true);
      return record;
    } catch (error) {
      // What was to be changed is out of reach, perhaps because a role has gone.
      if (error instanceof Problem && error.status === 404) reload(false);
      if (error instanceof Problem && error.current) {
        const {current} = error;
        setData(known => known && withRecord(known, current));
        hearRate(current);
        tell(current);
      }
      throw error;
    }
  };
  return {
    data, rates, merchants, tell, loadRates, takeRates, loadMerchants, sending, clear: () => setData(null),
    /** How often an order was set here, to be handed to `take` with what was asked for then. */
    orders: () => sorted.current, take: (loaded: Data, orders: number) => setData(known => withLoaded(known, loaded, orders !== sorted.current)),
    watch: (listener: Listener) => {listeners.current.add(listener); return () => {listeners.current.delete(listener)}},
  };
}
