import type {GoldSource} from '../api/gold-price.ts';

/** Stands in for the association in the test environment: every day the same price, so that it says nothing new to the tests that share it. */
export const syntheticGold: GoldSource = async () => {
  const now = new Date(), two = (part: number) => String(part).padStart(2, '0');
  return {asTime: `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}T00:00:00`, bL_BuyPrice: 57600, bL_SellPrice: 57800};
};
