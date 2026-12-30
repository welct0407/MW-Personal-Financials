import type {RateSource} from '../api/online-rates.ts';

/** Stands in for the online source in the test environment. It knows one currency in 2003, away from every other test, and nothing else. */
export const syntheticRates: RateSource = async (currency, on) => currency === 'MYR' && on.startsWith('2003-') ? [{date: on, base: currency, quote: 'THB', rate: 11.2345}] : [];
