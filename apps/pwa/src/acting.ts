import {Problem} from './problem.ts';
import type {Changed, Command} from './records.ts';

/* How the app asks, and changes something, as the person whose app it is, although someone else is signed in. */

/** One call to the API. */
export type Call = <T>(path: string, command?: Command, within?: number) => Promise<T>;
export type Post = (command: Command, within?: number) => Promise<{record: Changed}>;
const about = (path: string, name: 'as' | 'for', userId: string) => {
  const [address, query = ''] = path.split('?');
  return `${address}?${new URLSearchParams([[name, userId], ...new URLSearchParams(query)])}`;
};
/**
 * Everything goes to this one person, and that cannot be changed afterwards. Without `control` there is no way to change
 * anything. An answer about anyone else, or without a name on it, is no answer.
 */
export function actingAs(call: Call, userId: string, control: boolean): {read: <T>(path: string) => Promise<T>; post: Post | null} {
  return {
    read: async <T,>(path: string) => {
      const answer = await call<T & {viewing?: {userId: string}}>(about(path, 'as', userId));
      if (answer?.viewing?.userId !== userId) throw new Problem(0, 'no_answer');
      return answer;
    },
    post: control ? (command, within) => call(about('/api/commands', 'for', userId), command, within) : null,
  };
}
