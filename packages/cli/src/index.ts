#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';

interface Config {
  server: string;
  token: string;
}

interface TaskLite {
  id: string;
  title: string;
  status: string;
  priority: string;
  ownerId: string | null;
  dueDate: string | null;
  tags: string[];
  description: string;
}

const CONFIG_DIR = join(homedir(), '.tfactory');
const CONFIG_PATH = join(CONFIG_DIR, 'config.json');

function readConfig(): Config | null {
  try {
    const raw = readFileSync(CONFIG_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<Config>;
    if (!parsed.server || !parsed.token) return null;
    return { server: parsed.server, token: parsed.token };
  } catch {
    return null;
  }
}

function resolveConfig(): Config {
  const file = readConfig();
  const server = process.env.TASKFACTORY_API_URL || file?.server;
  const token = process.env.TASKFACTORY_TOKEN || file?.token;
  if (!server || !token) {
    throw new Error(
      '未配置访问令牌。请先运行 `tfactory login --server <url> --token <token>`，或设置 TASKFACTORY_API_URL / TASKFACTORY_TOKEN 环境变量。',
    );
  }
  return { server: server.replace(/\/+$/, ''), token };
}

async function api<T>(cfg: Config, method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${cfg.server}/api/v1${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error(`无法连接服务器 ${cfg.server}，请确认服务已启动。`);
  }
  if (res.status === 204) return undefined as T;
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    // ignore
  }
  if (!res.ok) {
    const err = (data as { error?: { message?: string; code?: string } } | null)?.error;
    throw new Error(err?.message ?? `请求失败（${res.status}）`);
  }
  return data as T;
}

function parseArgs(args: string[]): { positional: string[]; flags: Record<string, string | boolean> } {
  const positional: string[] = [];
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const next = args[i + 1];
      if (next !== undefined && !next.startsWith('--')) {
        flags[key] = next;
        i += 1;
      } else {
        flags[key] = true;
      }
    } else {
      positional.push(arg);
    }
  }
  return { positional, flags };
}

function readStdin(): string {
  return readFileSync(0, 'utf8');
}

const STATUS_LABEL: Record<string, string> = {
  open: '待认领',
  forming: '组队中',
  in_progress: '进行中',
  in_review: '待验收',
  done: '已完成',
  cancelled: '已取消',
};

function printHelp() {
  console.log(`Task Factory CLI

用法:
  tfactory login --server <url> --token <token>
  tfactory whoami
  tfactory tasks list [--mine] [--status <status>] [--owner <id|me>] [--json]
  tfactory tasks show <task-id> [--json]
  tfactory progress add <task-id> --type progress|block|milestone --message <text|-> [--file <path>] [--json]

环境变量:
  TASKFACTORY_API_URL   覆盖服务器地址
  TASKFACTORY_TOKEN     覆盖访问令牌`);
}

async function main() {
  const argv = process.argv.slice(2);
  if (argv.length === 0 || argv[0] === '--help' || argv[0] === 'help') {
    printHelp();
    return;
  }
  const [command, subcommand, ...rest] = argv;

  if (command === 'login') {
    const { flags } = parseArgs([subcommand ?? '', ...rest].filter(Boolean));
    const server = typeof flags.server === 'string' ? flags.server.replace(/\/+$/, '') : '';
    const token = typeof flags.token === 'string' ? flags.token : '';
    if (!server || !token) throw new Error('用法：tfactory login --server <url> --token <token>');
    const cfg: Config = { server, token };
    const me = await api<{ user: { name: string; username: string; systemRole: string } }>(
      cfg,
      'GET',
      '/auth/me',
    );
    mkdirSync(CONFIG_DIR, { recursive: true });
    writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2), { mode: 0o600 });
    console.log(
      `已登录 ${server}：${me.user.name} (${me.user.username} · ${me.user.systemRole})`,
    );
    return;
  }

  const cfg = resolveConfig();

  if (command === 'whoami') {
    const me = await api<{ user: { name: string; username: string; systemRole: string } }>(
      cfg,
      'GET',
      '/auth/me',
    );
    console.log(`${me.user.name} (${me.user.username} · ${me.user.systemRole}) @ ${cfg.server}`);
    return;
  }

  if (command === 'tasks' && subcommand === 'list') {
    const { flags } = parseArgs(rest);
    const params = new URLSearchParams();
    if (typeof flags.status === 'string') params.set('status', flags.status);
    const query = params.toString();
    let meId = '';
    const wantMine = flags.mine === true || flags.owner === 'me';
    if (wantMine || typeof flags.owner === 'string') {
      const me = await api<{ user: { id: string } }>(cfg, 'GET', '/auth/me');
      meId = me.user.id;
    }
    const data = await api<{ tasks: TaskLite[] }>(cfg, 'GET', `/tasks${query ? `?${query}` : ''}`);
    let tasks = data.tasks;
    if (wantMine) tasks = tasks.filter((t) => t.ownerId === meId);
    else if (typeof flags.owner === 'string') tasks = tasks.filter((t) => t.ownerId === flags.owner);
    if (flags.json) {
      console.log(JSON.stringify(tasks, null, 2));
      return;
    }
    if (tasks.length === 0) {
      console.log('没有匹配的 Task。');
      return;
    }
    for (const t of tasks) {
      console.log(
        `${t.id.padEnd(7)} ${(STATUS_LABEL[t.status] ?? t.status).padEnd(4)} ${t.priority.padEnd(6)} ${t.title}`,
      );
    }
    return;
  }

  if (command === 'tasks' && subcommand === 'show') {
    const { positional, flags } = parseArgs(rest);
    const id = positional[0];
    if (!id) throw new Error('用法：tfactory tasks show <task-id>');
    const [taskRes, entriesRes] = await Promise.all([
      api<{ task: TaskLite & Record<string, unknown> }>(cfg, 'GET', `/tasks/${encodeURIComponent(id)}`),
      api<{ entries: Array<Record<string, unknown>> }>(
        cfg,
        'GET',
        `/tasks/${encodeURIComponent(id)}/entries?limit=20`,
      ),
    ]);
    if (flags.json) {
      console.log(JSON.stringify({ task: taskRes.task, entries: entriesRes.entries }, null, 2));
      return;
    }
    const t = taskRes.task;
    console.log(`${t.id}  ${t.title}`);
    console.log(`状态: ${STATUS_LABEL[t.status] ?? t.status} · 优先级: ${t.priority} · 截止: ${t.dueDate ?? '—'}`);
    console.log(`标签: ${(t.tags ?? []).join(', ') || '—'}`);
    if (t.description) {
      console.log('\n需求描述:\n' + t.description);
    }
    console.log('\n最近进展:');
    for (const e of entriesRes.entries.slice(0, 10)) {
      console.log(`- [${String(e.type)} · ${String(e.source)}] ${String(e.content).replace(/\n/g, ' ')} (${String(e.createdAt).slice(0, 16).replace('T', ' ')})`);
    }
    return;
  }

  if (command === 'progress' && subcommand === 'add') {
    const { positional, flags } = parseArgs(rest);
    const taskId = positional[0];
    if (!taskId) {
      throw new Error(
        '用法：tfactory progress add <task-id> --type progress|block|milestone --message <text|->',
      );
    }
    const type = typeof flags.type === 'string' ? flags.type : 'progress';
    if (!['progress', 'block', 'milestone'].includes(type)) {
      throw new Error('--type 必须是 progress / block / milestone 之一。');
    }
    let content = typeof flags.message === 'string' ? flags.message : '';
    if (content === '-') content = readStdin();
    const attachmentName = typeof flags.file === 'string' ? basename(flags.file) : null;
    if (!content.trim() && attachmentName) content = `上传附件：${attachmentName}`;
    if (!content.trim()) {
      throw new Error('请通过 --message <text|-> 提供进展内容。');
    }
    const res = await api<{ entry: Record<string, unknown> }>(
      cfg,
      'POST',
      `/tasks/${encodeURIComponent(taskId)}/entries`,
      { type, content: content.trim(), source: 'cli', attachmentName },
    );
    if (flags.json) {
      console.log(JSON.stringify(res.entry, null, 2));
    } else {
      console.log(`已提交进展 ${String(res.entry.id)} → ${taskId}（${type}）`);
    }
    return;
  }

  printHelp();
  process.exitCode = 1;
}

main().catch((err: unknown) => {
  console.error(`错误：${err instanceof Error ? err.message : String(err)}`);
  process.exitCode = 1;
});
