import {categoryIcons, rowIcons} from './category-icons.ts';

const paths = {
  add: 'M12 5v14M5 12h14',
  back: 'M15 5l-7 7 7 7',
  next: 'M9 6l6 6-6 6',
  choose: 'M8 10l4-4 4 4M8 14l4 4 4-4',
  clear: 'M7 7l10 10M17 7L7 17',
  settings: 'M4 7h9M19 7h1M4 17h1M11 17h9M16 4.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM8 14.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  offline: 'M10.94 5.274A7 7 0 0 1 15.71 10h1.79a4.5 4.5 0 0 1 4.222 6.057M18.796 18.81A4.5 4.5 0 0 1 17.5 19H9A7 7 0 0 1 5.79 5.78M2 2l20 20',
  view: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
} as const;
/** Decoration only: the control around it carries the name. */
export function Icon({name}: {name: keyof typeof paths}) {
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
