import {useEffect, useRef, useState} from 'react';
import {FIND_WITHIN_MS} from './rates.ts';
import {useSession} from './session.tsx';

/** Whether the rates of these currencies for a day are still on their way. Nobody waits for them longer than a few seconds, and one that comes later is still taken in. */
export function useFinding(day: string, currencies: string[]): boolean {
  const {find} = useSession(), latest = useRef(find), wanted = find && currencies.length ? [day, ...currencies].join(' ') : '', [settled, setSettled] = useState('');
  latest.current = find;
  useEffect(() => {
    const [on, ...codes] = wanted.split(' ');
    if (!on || !latest.current) return;
    let left = false;
    const done = () => {if (!left) setSettled(wanted)}, late = setTimeout(done, FIND_WITHIN_MS);
    latest.current(codes, on).then(done, done);
    return () => {left = true; clearTimeout(late)};
  }, [wanted]);
  return wanted !== '' && settled !== wanted;
}
