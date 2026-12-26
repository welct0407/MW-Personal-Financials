import {isAbsolute} from 'node:path';

export type Config = {
  appEnv: 'test' | 'dev' | 'prod'; port: number; origins: string[]; projectId: string; authMode: 'firebase' | 'synthetic';
  database: {host: string; port: number; database: string; user: string; password: string | undefined};
};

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

/**
 * Reads the whole configuration or throws, so a bad deploy never serves. The error lists setting names, never values.
 * The database must be reached on this machine (a loopback address or a socket directory): the Cloud SQL connector comes
 * with the first environment.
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
  const config: Config = {
    appEnv, origins,
    port: Number(read('PORT', isPort, '8080')),
    projectId: read('FIREBASE_PROJECT_ID', value => /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(value)),
    // Test sign-in, without Google: only in the test environment, never on Cloud Run (which sets K_SERVICE).
    authMode: read('AUTH_MODE', value => value === 'firebase' || (value === 'synthetic' && appEnv === 'test' && env.K_SERVICE === undefined), 'firebase') as Config['authMode'],
    database: {
      host: read('DB_HOST', value => ['127.0.0.1', '::1', 'localhost'].includes(value) || isAbsolute(value)),
      port: Number(read('DB_PORT', isPort, '5432')),
      // Each environment opens its own database only, so synthetic sign-in can never reach a live one.
      database: read('DB_NAME', value => value === `personal_financials_${appEnv}`),
      user: read('DB_USER', value => value !== ''),
      password: env.DB_PASSWORD,
    },
  };
  if (wrong.length) throw new Error(`Missing or invalid settings: ${wrong.join(', ')}`);
  return config;
}
