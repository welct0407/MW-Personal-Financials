import {initializeApp} from 'firebase/app';
import {browserLocalPersistence, browserPopupRedirectResolver, GoogleAuthProvider, initializeAuth, inMemoryPersistence, onAuthStateChanged, signInWithPopup, signOut} from 'firebase/auth';
import type {WebConfig} from '../web-config.ts';
import type {SignIn} from './sign-in.ts';

/** The same Google accounts as the loan app, through its Firebase project. The sign-in stays on this device until signing out. */
export function start({firebase}: WebConfig): SignIn {
  if (!firebase) throw new Error('No Firebase settings');
  const auth = initializeAuth(initializeApp(firebase), {persistence: [browserLocalPersistence, inMemoryPersistence], popupRedirectResolver: browserPopupRedirectResolver});
  // A "signed in" that arrives during sign-out is late news and must not open the app again.
  let signingOut = false;
  return {
    watch: (changed, failed) => onAuthStateChanged(auth, user => {if (!(signingOut && user)) changed(user && {id: user.uid, email: user.email, token: () => user.getIdToken()})}, failed),
    signIn: async () => {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({prompt: 'select_account'});
      await signInWithPopup(auth, provider);
    },
    signOut: async () => {
      signingOut = true;
      await signOut(auth);
      signingOut = false;
    },
  };
}
