import {categoryIcons, rowIcons} from './category-icons.ts';

const paths = {
  add: 'M12 5v14M5 12h14',
  back: 'M15 5l-7 7 7 7',
  next: 'M9 6l6 6-6 6',
  choose: 'M8 10l4-4 4 4M8 14l4 4 4-4',
  clear: 'M7 7l10 10M17 7L7 17',
  settings: 'M4 7h9M19 7h1M4 17h1M11 17h9M16 4.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM8 14.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  offline: 'M10.94 5.274A7 7 0 0 1 15.71 10h1.79a4.5 4.5 0 0 1 4.222 6.057M18.796 18.81A4.5 4.5 0 0 1 17.5 19H9A7 7 0 0 1 5.79 5.78M2 2l20 20',
  clock: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 7.5V12l3 2',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  edit: 'M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z',
  search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.3 15.3L20.5 20.5',
  // The minus is as wide as the plus. The arrows and the handle are from Lucide (licences.txt).
  minus: 'M5 12h14',
  transfer: 'm16 3 4 4-4 4M20 7H4m4 14-4-4 4-4M4 17h16',
  handle: 'M4 7h16M4 12h16M4 17h16',
  budgets: 'M21 12.5A9 9 0 1 1 11.5 3v9.5zM15.5 3.6a9 9 0 0 1 4.9 4.9h-4.9z',
  accounts: 'M4.5 5.5h15A1.5 1.5 0 0 1 21 7v10a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17V7a1.5 1.5 0 0 1 1.5-1.5zM3 10h18M15 14.5h2.5',
  categories: 'M5 3.5h7.6a2 2 0 0 1 1.4.6l6.5 6.5a2 2 0 0 1 0 2.8l-7.1 7.1a2 2 0 0 1-2.8 0L4.1 14a2 2 0 0 1-.6-1.4V5A1.5 1.5 0 0 1 5 3.5zM8 8h.01',
  view: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
} as const;
export type IconName = keyof typeof paths;
/** Decoration only: the control around it carries the name. */
export function Icon({name}: {name: IconName}) {
  return <svg className={`icon icon-${name}`} viewBox="0 0 24 24" aria-hidden="true"><path d={paths[name]}/></svg>;
}

/** The icon chosen for a category, or what a row without a category is about. */
export type TileProps = {category?: string; row?: keyof typeof rowIcons};
const chosen = (name = ''): name is keyof typeof categoryIcons => Object.hasOwn(categoryIcons, name);
/** The drawing alone. A category without an icon, or with one that this version does not know, has a plain one. */
export function Drawing({category, row = 'none'}: TileProps) {
  return <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={chosen(category) ? categoryIcons[category] : rowIcons[row]}/></svg>;
}
/** The drawing at the start of a row. The name is always beside it. */
export function Tile(props: TileProps) {
  return <span className={chosen(props.category) ? 'tile' : 'tile tile-plain'} aria-hidden="true"><Drawing {...props}/></span>;
}
