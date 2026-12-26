import {createServer} from 'node:http';
import {type Config, loadConfig} from '../lib/config.ts';
import {createDatabase} from '../lib/database.ts';
import {type VerifyIdToken, verifyFirebaseClaims} from '../lib/firebase-claims.ts';
import {log} from '../lib/log.ts';
import {createHandler} from './handler.ts';

async function tokenVerifier({authMode, projectId}: Config): Promise<VerifyIdToken> {
  if (authMode === 'synthetic') return (await import('../test-support/synthetic-sign-in.ts')).syntheticVerifyIdToken(projectId);
  const [{applicationDefault, initializeApp}, {getAuth}] = await Promise.all([import('firebase-admin/app'), import('firebase-admin/auth')]);
  const auth = getAuth(initializeApp({credential: applicationDefault(), projectId}));
  return (token, checkRevoked) => auth.verifyIdToken(token, checkRevoked);
}

try {
  const config = loadConfig();
  const verify = verifyFirebaseClaims({verifyIdToken: await tokenVerifier(config), projectId: config.projectId});
  const database = createDatabase(config.database);
  const server = createServer(createHandler({origins: config.origins, verify, database}));
  server.requestTimeout = 30_000;
  server.headersTimeout = 10_000;
  // In the test environment (where synthetic sign-in is possible) only this machine can connect.
  server.listen(config.port, config.appEnv === 'test' ? '127.0.0.1' : undefined, () => log('INFO', 'api_started', {port: config.port, appEnv: config.appEnv, authMode: config.authMode}));
  process.on('SIGTERM', () => server.close(() => {void database.end().finally(() => process.exit(0))}));
} catch (error) {
  // loadConfig's message names the settings that are wrong, never their values.
  log('ERROR', 'api_not_started', {reason: error instanceof Error ? error.message : 'unknown'});
  process.exitCode = 1;
}
