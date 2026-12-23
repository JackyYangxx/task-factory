import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { buildApp } from './app.js';

const PORT = Number(process.env.PORT ?? 3001);
const HOST = process.env.HOST ?? '0.0.0.0';
const root = resolve(import.meta.dirname, '../../..');
const dataDir = process.env.DATA_DIR ?? join(root, 'data');
const dbPath = join(dataDir, 'task-factory.db');
mkdirSync(dataDir, { recursive: true });

// In dev: apps/api/src -> ../../web/dist = apps/web/dist
// In prod build: apps/api/dist -> ../../web/dist = apps/web/dist
const staticDir = resolve(import.meta.dirname, '../../web/dist');

const app = await buildApp({
  dbPath,
  staticDir,
  sessionSecret: process.env.SESSION_SECRET,
  logger: true,
});

await app.listen({ port: PORT, host: HOST });
app.log.info(`Task Factory API listening on http://localhost:${PORT}`);
app.log.info(`Data directory: ${dataDir}`);
