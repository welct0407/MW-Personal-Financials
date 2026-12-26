import type {Identity, SignIn} from './sign-in.ts';

const KEY = 'test-sign-in';
/** Signs in with any typed email, for the test API only (services/test-support/synthetic-sign-in.ts). Never in a dev or prod build. */
export function start(): SignIn {
  let changed: (identity: Identity | null) => void = () => {};
  const report = () => {
    const email = localStorage.getItem(KEY);
    changed(email ? {id: email, email, token: async () => `synthetic:${email}`} : null);
  };
  return {
    watch: listener => {
      changed = listener;
      queueMicrotask(report);
      return () => {changed = () => {}};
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
