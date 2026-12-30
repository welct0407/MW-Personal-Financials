import type {WebConfig} from '../web-config.ts';
import {rememberedBy} from './remembered.ts';

/** The signed-in Google identity. Whether this person may use the app is the API's decision. */
export type Identity = {id: string; email: string | null; token: () => Promise<string>};
export type SignIn = {
  watch: (changed: (identity: Identity | null) => void, failed: () => void) => () => void;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
};
export const codeOf = (error: unknown): string => typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';

/** Whom the sign-in of this build left on this device, if anybody. It asks nobody, so it is there at once. */
export function rememberedId({firebase}: WebConfig): string | null {
  try { return import.meta.env.MODE === 'test' ? localStorage.getItem('test-sign-in') : firebase && rememberedBy(firebase.apiKey, localStorage); } catch { return null; }
}

let started: Promise<SignIn> | undefined;
/** Google sign-in, or the test sign-in in a test build only: the other branch is left out of the build. */
export function startSignIn(config: WebConfig): Promise<SignIn> {
  started ??= import.meta.env.MODE === 'test'
    ? import('./test-sign-in.ts').then(module => module.start())
    : import('./google-sign-in.ts').then(module => module.start(config));
  return started;
}
