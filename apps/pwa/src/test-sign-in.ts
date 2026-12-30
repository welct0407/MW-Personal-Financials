import type {Identity, SignIn} from './sign-in.ts';

const KEY = 'test-sign-in';
/** Signs in with any typed email, for the test API only (services/test-support/synthetic-sign-in.ts). Never in a dev or prod build. */
export function start(): SignIn {
  let changed: (identity: Identity | null) => void = () => {};
  const report = () => {
    const email = localStorage.getItem(KEY);
    changed(email ? {id: email, email, token: async () => `synthetic:${email}`} : null);
  };
  const elsewhere = ({key}: StorageEvent) => {if (key === KEY) report()};
  return {
    watch: (listener, failed) => {
      changed = listener;
      // A test can keep the first answer back, as a slow network does, or let it fail.
      Promise.resolve((window as {signInHeld?: Promise<void>}).signInHeld).then(() => {
        report();
        // Every tab hears of it, as with Google's.
        addEventListener('storage', elsewhere);
      }, failed);
      return () => {changed = () => {}; removeEventListener('storage', elsewhere)};
    },
    signIn: async () => {
      const email = window.prompt('Test email');
      if (!email) throw Object.assign(new Error('Closed'), {code: 'auth/popup-closed-by-user'});
      localStorage.setItem(KEY, email);
      report();
    },
    signOut: async () => {
      localStorage.removeItem(KEY);
      report();
    },
  };
}
