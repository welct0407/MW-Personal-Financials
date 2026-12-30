export const isUuid = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value);
export const isCurrency = (value: unknown): value is string => typeof value === 'string' && /^[A-Z]{3}$/.test(value);
/** A real calendar day from 2000 on, as YYYY-MM-DD. */
export function isDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^[2-9]\d{3}-\d\d-\d\d$/.test(value)) return false;
  const day = new Date(`${value}T00:00:00Z`);
  // A day that does not exist, such as 31 February, either fails or becomes another day.
  return !Number.isNaN(day.getTime()) && day.toISOString().startsWith(value);
}
/** A day that a rate can be of. One day ahead of UTC covers every place where that day has already begun, as for a transaction. */
export const isRateDay = (value: unknown): value is string => isDate(value) && value <= new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
/** A month as YYYY-MM, from 2000 to a year ahead. One day ahead of UTC covers every place where that month has already begun. */
export function isMonth(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-(?:0[1-9]|1[0-2])$/.test(value)) return false;
  const latest = new Date(Date.now() + 86_400_000);
  return value >= '2000-01' && value <= `${latest.getUTCFullYear() + 1}-${String(latest.getUTCMonth() + 1).padStart(2, '0')}`;
}
