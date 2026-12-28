import {isAbsolute} from 'node:path';
import {isUuid} from '../api/formats.ts';
import {LOAN_READ_DEV} from './loan-address.ts';

export type Config = {
  appEnv: 'test' | 'dev' | 'prod'; port: number; origins: string[]; projectId: string; authMode: 'firebase' | 'synthetic';
  database: DatabaseSettings;
  /** The loan app's service that has its page of partners, for a person's own loan profit. Null: the API never asks for it. */
  loanReadOrigin: string | null;
  /** The one person for whom it also asks what the business there owes them. Null: for nobody. */
  loanCashPerson: string | null;
};
/** Either the shared Cloud SQL server (project:region:instance), with this service's own account, or a server on this machine. */
export type DatabaseSettings = {database: string; user: string} & ({instance: string} | {instance?: undefined; host: string; port: number; password: string | undefined});

/** Only exact https origins (or a loopback address for local work) may call the API from a browser. */
export function parseOrigins(value = ''): string[] {
  const origins = value.split(',').map(item => item.trim()).filter(Boolean);
  for (const origin of origins) {
    if (!URL.canParse(origin)) throw new Error('Invalid WEB_ORIGINS');
    const url = new URL(origin);
    if (url.origin !== origin || !(url.protocol === 'https:' || url.hostname === '127.0.0.1')) throw new Error('Invalid WEB_ORIGINS');
  }
  return origins;
}

/** People's sign-in tokens go to the loan app, so each environment has a fixed address or none. In a test it is on this machine. */
function isLoanOrigin(value: string, appEnv: Config['appEnv']): boolean {
  if (appEnv !== 'test') return appEnv === 'dev' && value === LOAN_READ_DEV;
  return /^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(value) && URL.canParse(value);
}

/**
 * Reads the whole configuration or throws, so a bad deploy never serves. The error lists setting names, never values.
 * Exactly one way to the database must be set: DB_INSTANCE, which has no password and is never for tests, or DB_HOST with
 * DB_PORT and DB_PASSWORD, which must be on this machine (a loopback address or a socket directory).
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const wrong: string[] = [];
  const read = (name: string, valid: (value: string) => boolean, fallback = ''): string => {
    const value = env[name] ?? fallback;
    if (!valid(value)) wrong.push(name);
    return value;
  };
  const isPort = (value: string) => /^\d{1,5}$/.test(value) && Number(value) >= 1 && Number(value) <= 65535;
  const appEnv = read('APP_ENV', value => ['test', 'dev', 'prod'].includes(value)) as Config['appEnv'];
  let origins: string[] = [];
  read('WEB_ORIGINS', value => {
    try { origins = parseOrigins(value); } catch { return false; }
    return origins.length > 0;
  });
  const isSet = (name: string) => env[name] !== undefined, shared = isSet('DB_INSTANCE');
  if (shared === isSet('DB_HOST')) wrong.push('DB_INSTANCE', 'DB_HOST');
  if (shared) wrong.push(...['DB_PORT', 'DB_PASSWORD'].filter(isSet));
  const config: Config = {
    appEnv, origins,
    port: Number(read('PORT', isPort, '8080')),
    projectId: read('FIREBASE_PROJECT_ID', value => /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(value)),
    // Test sign-in, without Google: only in the test environment, never on Cloud Run (which sets K_SERVICE).
    authMode: read('AUTH_MODE', value => value === 'firebase' || (value === 'synthetic' && appEnv === 'test' && env.K_SERVICE === undefined), 'firebase') as Config['authMode'],
    database: {
      // Each environment opens its own database only, so synthetic sign-in can never reach a live one.
      database: read('DB_NAME', value => value === `personal_financials_${appEnv}`),
      // An account's login is its email address without ".gserviceaccount.com".
      user: read('DB_USER', value => shared ? /^[^@\s]+@[^@\s]+\.iam$/.test(value) : value !== ''),
      ...(shared ? {instance: read('DB_INSTANCE', value => appEnv !== 'test' && /^[a-z][a-z0-9-]+:[a-z]+-[a-z]+\d+:[a-z][a-z0-9-]*$/.test(value))} : {
        host: read('DB_HOST', value => ['127.0.0.1', '::1', 'localhost'].includes(value) || isAbsolute(value)),
        port: Number(read('DB_PORT', isPort, '5432')),
        password: env.DB_PASSWORD,
      }),
    },
    // Without it the loan profit is off. Set to anything else, also to nothing, the API does not start.
    loanReadOrigin: isSet('LOAN_READ_ORIGIN') ? read('LOAN_READ_ORIGIN', value => isLoanOrigin(value, appEnv)) : null,
    // In dev and test only, as an address of the loan app is.
    loanCashPerson: isSet('LOAN_CASH_PERSON') ? read('LOAN_CASH_PERSON', value => isUuid(value) && isSet('LOAN_READ_ORIGIN') && appEnv !== 'prod') : null,
  };
  if (wrong.length) throw new Error(`Missing or invalid settings: ${[...new Set(wrong)].join(', ')}`);
  return config;
}
