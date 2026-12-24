import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createDb } from './db/client.js';
import { seedDemo } from './seed.js';

const root = resolve(import.meta.dirname, '../../..');
const dataDir = process.env.DATA_DIR ?? join(root, 'data');
mkdirSync(dataDir, { recursive: true });
const dbPath = join(dataDir, 'task-factory.db');
const ctx = { ...createDb(dbPath), uploadsDir: join(dataDir, 'uploads') };

const reset = process.argv.includes('--reset');
if (reset) {
  ctx.sqlite.exec(`
    DELETE FROM attachments;
    DELETE FROM progress_entries;
    DELETE FROM task_repos;
    DELETE FROM task_members;
    DELETE FROM task_tags;
    DELETE FROM tags;
    DELETE FROM tasks;
    DELETE FROM api_tokens;
    DELETE FROM invites;
    DELETE FROM sessions;
    DELETE FROM users;
  `);
}

const seeded = seedDemo(ctx);
if (seeded) {
  console.log(`Seeded demo data into ${dbPath}`);
  console.log('默认管理员：admin / 1234（请登录后修改密码）');
  console.log('成员账号（密码均为 taskfactory）：linxiao, chenmo, sushan, wanghao');
} else {
  console.log('Database already has users; skipping. Use --reset to wipe and reseed.');
}
ctx.sqlite.close();
