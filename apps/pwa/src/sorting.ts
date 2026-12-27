import {CHIPS} from './choices.ts';

/* Where the rows of a list stand while one of them is dragged. Rows can differ in height. */

export type Rows = {/** From the top of the list to the bottom, as they stood when the drag began. */ ids: readonly string[]; heights: readonly number[]; /** Height of the line under the fifth place, or 0 without one. */ line: number};
export const moved = (ids: readonly string[], id: string, to: number): string[] => {const others = ids.filter(item => item !== id); return [...others.slice(0, to), id, ...others.slice(to)]};
/** How far each row, and the line, has to move so that they stand in this order. The line keeps its place among the rows. */
export function shifts({ids, heights, line}: Rows, order: readonly string[]): {rows: Map<string, number>; line: number} {
  const tops = (list: readonly string[]) => {
    const all = new Map<string, number>();
    let top = 0, lineAt = 0;
    list.forEach((id, index) => {
      if (index === CHIPS) {lineAt = top; top += line}
      all.set(id, top);
      top += heights[ids.indexOf(id)];
    });
    return {all, lineAt};
  };
  const before = tops(ids), after = tops(order);
  return {rows: new Map(ids.map(id => [id, (after.all.get(id) ?? 0) - (before.all.get(id) ?? 0)])), line: after.lineAt - before.lineAt};
}
/** The place that a row belongs to once it was dragged this far: the one whose top is nearest. */
export function placeAt(rows: Rows, id: string, by: number): number {
  const far = rows.ids.map((_, to) => Math.abs((shifts(rows, moved(rows.ids, id, to)).rows.get(id) ?? 0) - by));
  return far.indexOf(Math.min(...far));
}
