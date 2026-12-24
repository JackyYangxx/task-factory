import { existsSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { buildApp } from './app.js';

const root = resolve(import.meta.dirname, '../../..');
const envFile = join(root, '.env');
if (existsSync(envFile)) {
  try {
    process.loadEnvFile(envFile);
  } catch (err) {
    console.warn(`无法加载 .env：${err instanceof Error ? err.message : String(err)}`);
  }
}

const PORT = Number(process.env.PORT || 3001);
const HOST = process.env.HOST || '0.0.0.0';
const dataDir = process.env.DATA_DIR ? resolve(root, process.env.DATA_DIR) : join(root, 'data');
const dbPath = join(dataDir, 'task-factory.db');
mkdirSync(dataDir, { recursive: true });

// In dev: apps/api/src -> ../../web/dist = apps/web/dist
// In prod build: apps/api/dist -> ../../web/dist = apps/web/dist
const staticDir = resolve(import.meta.dirname, '../../web/dist');

const app = await buildApp({
  dbPath,
  dataDir,
  staticDir,
  publicUrl: process.env.PUBLIC_URL || undefined,
  sessionSecret: process.env.SESSION_SECRET || undefined,
  logger: true,
  autoInitAdmin: true,
});

if (!process.env.SESSION_SECRET) {
  app.log.warn('SESSION_SECRET 未设置，正在使用开发默认值；生产环境请在 .env 中设置随机长字符串。');
}

await app.listen({ port: PORT, host: HOST });
app.log.info(`Task Factory API listening on http://localhost:${PORT}`);
app.log.info(`Data directory: ${dataDir}`);
