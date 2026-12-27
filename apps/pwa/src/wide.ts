import {useSyncExternalStore} from 'react';

/** From here on the sidebar stands beside the screen, and what is under More on a phone is in it (style.css has the same width). */
const query = matchMedia('(min-width: 1051px)');
const watch = (changed: () => void) => {query.addEventListener('change', changed); return () => query.removeEventListener('change', changed)};
export const useWide = (): boolean => useSyncExternalStore(watch, () => query.matches);
