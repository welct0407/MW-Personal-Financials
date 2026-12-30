import type {Locator, Page} from '@playwright/test';
import {type Person, unique} from './people.ts';
import {monthName, seed} from './seed.ts';
import {localDay, workDay} from '../../apps/pwa/src/months.ts';

/* What the tests about work share. All names and figures are made up. */

export const unpaid = (page: Page) => page.locator('section.unpaid'), paid = (page: Page) => page.locator('section.paid');
export const item = (page: Page, text: string) => unpaid(page).getByRole('listitem').filter({hasText: text}), got = (page: Page, text: string) => paid(page).getByRole('listitem').filter({hasText: text});
export const works = (person: Person) => seed(person, at => at.works());
export const lastMonth = () => monthName(workDay().slice(0, 7)), day = (back: number) => workDay(new Date(Date.now() - back * 86_400_000));
/** The heading over what moved on a day, in English. */
export const dayName = (day: string) => day === localDay() ? 'Today' : day === localDay(new Date(), -1) ? 'Yesterday' : shortDay(day);
export const shortDay = (day: string) => new Intl.DateTimeFormat('en-GB', {day: 'numeric', month: 'short', timeZone: 'UTC', ...(day.slice(0, 4) !== localDay().slice(0, 4) && {year: 'numeric'})}).format(new Date(`${day}T00:00:00Z`));
/** An account in baht with 1,000 in it, a category for work, and what else is asked for. */
export async function begun(person: Person, use: (at: Parameters<Parameters<typeof seed>[1]>[0], bank: string, category: string) => Promise<unknown> = async () => {}) {
  const name = unique('Work one');
  await seed(person, async at => {const bank = await at.account('Bank', {opening: 100_000}), category = await at.category(name, {work: true, icon: 'door'}); await use(at, bank, category)});
  return name;
}
/** A finger on a row that goes through these points, from where it came down, and is lifted at the last one. */
export async function drag(what: Locator, points: [right: number, down: number][], lift = true) {
  await what.evaluate(async (node, [points, lift]) => {
    const box = node.getBoundingClientRect(), from = {x: box.right - 30, y: box.top + box.height / 2};
    const send = (type: string, [right, down]: [number, number]) => node.dispatchEvent(new PointerEvent(type, {bubbles: true, cancelable: true, isPrimary: true, pointerId: 7, pointerType: 'touch', clientX: from.x + right, clientY: from.y + down}));
    const drawn = () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    send('pointerdown', [0, 0]);
    for (const point of points) {send('pointermove', point); await drawn()}
    if (lift) {send('pointerup', points[points.length - 1]); await drawn()}
  }, [points, lift] as const);
}
export const left = (...steps: number[]): [number, number][] => steps.map(step => [-step, 1]);
/** The texts among these that are hard to read on what is behind them. */
export const faint = (page: Page, texts: string) => page.evaluate(texts => {
  const context = document.createElement('canvas').getContext('2d', {willReadFrequently: true}) as CanvasRenderingContext2D;
  const read = (color: string) => {context.clearRect(0, 0, 1, 1); context.fillStyle = color; context.fillRect(0, 0, 1, 1); return [...context.getImageData(0, 0, 1, 1).data]};
  const light = ([red, green, blue]: number[]) => {const [r, g, b] = [red, green, blue].map(part => {const x = part / 255; return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4}); return .2126 * r + .7152 * g + .0722 * b};
  return [...document.querySelectorAll(texts)].map(node => {
    let ground: Element | null = node;
    while (ground && read(getComputedStyle(ground).backgroundColor)[3] < 255) ground = ground.parentElement;
    const behind = read(getComputedStyle(ground ?? document.body).backgroundColor), text = read(getComputedStyle(node).color), alpha = text[3] / 255, front = text.map((part, at) => part * alpha + behind[at] * (1 - alpha));
    const [high, lower] = [light(front), light(behind)].sort((a, b) => b - a), ratio = (high + .05) / (lower + .05);
    return {what: `${node.className || node.tagName} in ${node.parentElement?.className}`, ratio};
  }).filter(({ratio}) => ratio < 4.5);
}, texts);
