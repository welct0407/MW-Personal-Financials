import {useEffect, useState} from 'react';
import {localDay, untilMidnight} from './months.ts';

/** The date where the device is. It follows midnight, and is looked at again whenever the app comes back to the front. */
export function useToday(): string {
  const [today, setToday] = useState(() => localDay());
  useEffect(() => {
    let timer = 0;
    const look = () => {
      clearTimeout(timer);
      setToday(localDay());
      timer = window.setTimeout(look, untilMidnight());
    };
    const returned = () => {if (document.visibilityState === 'visible') look()};
    look();
    document.addEventListener('visibilitychange', returned);
    return () => {clearTimeout(timer); document.removeEventListener('visibilitychange', returned)};
  }, []);
  return today;
}
