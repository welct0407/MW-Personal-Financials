/* What a person typed or pasted, as it is saved. */

/** As the database counts: by characters, so an emoji is one although JavaScript counts two. */
export const lengthOf = (text: string): number => [...text].length;
/** What a field holds after typing: of what was put in, only as much as fits, and the rest of the text stays as it was. */
export function fitted(before: string, after: string, most: number): string {
  const [old, now] = [[...before], [...after]];
  if (now.length <= most) return after;
  let start = 0, end = 0;
  while (start < old.length && old[start] === now[start]) start++;
  while (end < old.length - start && old[old.length - 1 - end] === now[now.length - 1 - end]) end++;
  const rest = now.slice(now.length - end), room = Math.max(0, most - start - end);
  return [...now.slice(0, start), ...now.slice(start, now.length - end).slice(0, room), ...rest].join('');
}

/**
 * Characters nobody can see come along with copied text. The API refuses them, so they are left out here. Those that also
 * build emoji stay, and the API judges them: telling the two apart needs a regular expression that older Safari cannot read.
 */
export const cleanName = (value: string): string => value.replace(/(?![\u200D\uFE0F\u{E0020}-\u{E007F}])[\p{Cc}\p{Default_Ignorable_Code_Point}\u2028\u2029\u2800]/gu, '').trim();
/** A merchant as the API keeps it: without a second space in a row, because names are told apart by what they look like. */
export const cleanMerchant = (value: string): string => cleanName(value.normalize('NFC').replace(/[\p{Zs}\t\n]+/gu, ' '));
/** A note keeps its line breaks. The other characters nobody can see go from each line, as from a name. */
export const cleanNote = (value: string): string => value.replace(/\r\n?|[\u2028\u2029]/g, '\n').replace(/\t/g, ' ').split('\n').map(line => cleanName(`.${line}`).slice(1)).join('\n').replace(/\n{3,}/g, '\n\n').trim();
