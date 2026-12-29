export type WebConfig = {apiOrigin: string; firebase: {apiKey: string; appId: string; projectId: string; authDomain: string} | null};

const FIREBASE = ['VITE_FIREBASE_API_KEY', 'VITE_FIREBASE_APP_ID', 'VITE_FIREBASE_PROJECT_ID', 'VITE_FIREBASE_AUTH_DOMAIN'];
const LOOPBACK = /^http:\/\/127\.0\.0\.1:\d{1,5}$/;

/**
 * The public addresses a build talks to, checked when it is built. A dev or prod build without any of them still builds
 * (as CI does), returns null here and says "not set up" when opened; one with only some, or with a wrong one, fails.
 * Each environment accepts only its own API. Only the test build may use the test sign-in, and only with an API on this machine.
 */
export function readWebConfig(mode: string, env: Record<string, string | undefined>): WebConfig | null {
  const names = mode === 'test' ? ['VITE_API_ORIGIN'] : ['VITE_API_ORIGIN', ...FIREBASE];
  if (mode !== 'test' && names.every(name => !env[name])) return null;
  const missing = names.filter(name => !env[name]);
  if (missing.length) throw new Error(`Missing build settings: ${missing.join(', ')}`);
  const [apiOrigin, apiKey, appId, projectId, authDomain] = names.map(name => env[name] as string);
  const allowed = mode === 'test' ? LOOPBACK : new RegExp(`^https://mw-pf-api-${mode}-[a-z0-9-]+(\\.[a-z0-9-]+)?\\.run\\.app$`);
  if (!allowed.test(apiOrigin)) throw new Error(`VITE_API_ORIGIN is not an API address of the ${mode} environment`);
  if (mode === 'test') return {apiOrigin, firebase: null};
  if (authDomain !== `${projectId}.firebaseapp.com`) throw new Error('VITE_FIREBASE_AUTH_DOMAIN does not belong to VITE_FIREBASE_PROJECT_ID');
  return {apiOrigin, firebase: {apiKey, appId, projectId, authDomain}};
}

/**
 * VITE_BUDGETS=on brings budgets back on the screens. Without it a build has none: people find the first release simpler that way.
 * The table, the API and the code stay as they are (src/features.ts).
 */
export function hasBudgets({VITE_BUDGETS = 'off'}: Record<string, string | undefined>): boolean {
  if (VITE_BUDGETS !== 'on' && VITE_BUDGETS !== 'off') throw new Error('VITE_BUDGETS is on or off');
  return VITE_BUDGETS === 'on';
}
