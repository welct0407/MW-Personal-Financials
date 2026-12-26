import {createServer} from 'node:http';
import {log} from '../lib/log.ts';
import {createHandler, parseOrigins} from './handler.ts';

const port = Number(process.env.PORT ?? 8080);
const server = createServer(createHandler({origins: parseOrigins(process.env.WEB_ORIGINS)}));
server.requestTimeout = 30_000;
server.headersTimeout = 10_000;
server.listen(port, () => log('INFO', 'api_started', {port}));
process.on('SIGTERM', () => server.close());
