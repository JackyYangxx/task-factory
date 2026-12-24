#!/usr/bin/env node
/**
 * Browser-free end-to-end smoke test for Task Factory.
 *
 * Starts the built API on a random localhost port with a temporary DATA_DIR,
 * then drives the real REST API, CLI (`tfactory`) and MCP server over stdio:
 *   auto-init default admin -> invite registration (single name) -> create task -> claim -> team ->
 *   API progress + attachment -> CLI stdin/file/block -> MCP list/add_progress ->
 *   member leave -> submit review -> accept -> archive -> token revocation.
 *
 * Everything runs in a temp directory; `data/` in the repo is never touched.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const apiEntry = join(root, 'apps/api/dist/index.js');
const cliEntry = join(root, 'packages/cli/dist/index.js');
const mcpEntry = join(root, 'packages/mcp/dist/index.js');

for (const [label, entry] of [
  ['API', apiEntry],
  ['CLI', cliEntry],
  ['MCP', mcpEntry],
]) {
  if (!existsSync(entry)) {
    console.error(`缺少构建产物：${entry}。请先运行 pnpm build 或使用 pnpm test:e2e。`);
    process.exit(1);
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function freePort() {
  return new Promise((resolvePort, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolvePort(port));
    });
  });
}

const tempDir = mkdtempSync(join(tmpdir(), 'tf-e2e-'));
const dataDir = join(tempDir, 'data');
const homeDir = join(tempDir, 'home');
mkdirSync(dataDir, { recursive: true });
mkdirSync(homeDir, { recursive: true });

let apiChild = null;
let apiLogs = '';
let mcpClient = null;

function logStep(message) {
  console.log(`[e2e] ${message}`);
}

function startApi(port) {
  const child = spawn(process.execPath, [apiEntry], {
    cwd: root,
    env: {
      ...process.env,
      HOST: '127.0.0.1',
      PORT: String(port),
      DATA_DIR: dataDir,
      SESSION_SECRET: 'e2e-session-secret',
      PUBLIC_URL: `http://127.0.0.1:${port}`,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (d) => {
    apiLogs += d.toString();
  });
  child.stderr.on('data', (d) => {
    apiLogs += d.toString();
  });
  return child;
}

async function waitForApi(base) {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    if (apiChild.exitCode !== null) {
      throw new Error(`API 提前退出（code=${apiChild.exitCode}）\n${apiLogs}`);
    }
    try {
      const res = await fetch(`${base}/api/v1/auth/status`);
      if (res.ok) return;
    } catch {
      // not ready yet
    }
    await sleep(150);
  }
  throw new Error(`等待 API 启动超时\n${apiLogs}`);
}

function makeClient(base) {
  async function request(method, path, opts = {}) {
    const headers = { ...(opts.headers ?? {}) };
    if (opts.cookie) headers.Cookie = opts.cookie;
    if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
    let body;
    if (opts.body instanceof FormData) {
      body = opts.body;
    } else if (opts.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(opts.body);
    }
    const res = await fetch(`${base}/api/v1${path}`, { method, headers, body });
    const buf = Buffer.from(await res.arrayBuffer());
    const ct = res.headers.get('content-type') ?? '';
    let data = null;
    if (buf.length > 0 && ct.includes('application/json')) {
      try {
        data = JSON.parse(buf.toString('utf8'));
      } catch {
        data = null;
      }
    }
    const setCookies =
      typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
    return {
      status: res.status,
      ok: res.ok,
      data,
      buf,
      text: buf.toString('utf8'),
      headers: res.headers,
      setCookies,
    };
  }

  function sessionCookie(res) {
    const raw = res.setCookies.find((c) => c.startsWith('tf_session='));
    assert.ok(raw, '响应缺少 tf_session Cookie');
    return raw.split(';')[0];
  }

  function uploadFile(cookie, taskId, filename, mime, content) {
    const form = new FormData();
    form.append('file', new Blob([content], { type: mime }), filename);
    return request('POST', `/tasks/${taskId}/attachments`, { cookie, body: form });
  }

  return { request, sessionCookie, uploadFile };
}

function runCli(args, opts = {}) {
  return new Promise((resolveRun) => {
    const child = spawn(process.execPath, [cliEntry, ...args], {
      cwd: root,
      env: {
        ...process.env,
        HOME: homeDir,
        USERPROFILE: homeDir,
        TASKFACTORY_API_URL: '',
        TASKFACTORY_TOKEN: '',
        ...(opts.env ?? {}),
      },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => {
      stdout += d.toString();
    });
    child.stderr.on('data', (d) => {
      stderr += d.toString();
    });
    if (opts.input !== undefined) child.stdin.write(opts.input);
    child.stdin.end();
    child.on('close', (code) => resolveRun({ code, stdout, stderr }));
  });
}

async function runCliOk(args, opts) {
  const res = await runCli(args, opts);
  assert.equal(
    res.code,
    0,
    `CLI 失败：${args.join(' ')}\nstdout:\n${res.stdout}\nstderr:\n${res.stderr}`,
  );
  return res;
}

function startMcp(env) {
  const child = spawn(process.execPath, [mcpEntry], {
    cwd: root,
    env: {
      ...process.env,
      ...env,
    },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let buffer = '';
  let stderr = '';
  let nextId = 1;
  const pending = new Map();
  const rawLines = [];

  child.stderr.on('data', (d) => {
    stderr += d.toString();
  });
  child.stdout.on('data', (chunk) => {
    buffer += chunk.toString('utf8');
    for (;;) {
      const idx = buffer.indexOf('\n');
      if (idx === -1) break;
      const line = buffer.slice(0, idx).replace(/\r$/, '').trim();
      buffer = buffer.slice(idx + 1);
      if (!line) continue;
      rawLines.push(line);
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        continue;
      }
      if (msg.id !== undefined && pending.has(msg.id)) {
        const { resolve: done, timer } = pending.get(msg.id);
        pending.delete(msg.id);
        clearTimeout(timer);
        done(msg);
      }
    }
  });

  function rpc(method, params, notification = false) {
    const id = nextId++;
    const payload = {
      jsonrpc: '2.0',
      ...(notification ? {} : { id }),
      method,
      ...(params !== undefined ? { params } : {}),
    };
    if (notification) {
      child.stdin.write(JSON.stringify(payload) + '\n');
      return Promise.resolve(null);
    }
    return new Promise((resolveMsg, rejectMsg) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        rejectMsg(
          new Error(`MCP ${method} 超时\nstdout 原始消息：\n${rawLines.join('\n')}\nstderr:\n${stderr}`),
        );
      }, 15_000);
      pending.set(id, { resolve: resolveMsg, timer });
      child.stdin.write(JSON.stringify(payload) + '\n');
    });
  }

  async function tool(name, args) {
    const res = await rpc('tools/call', { name, arguments: args });
    assert.ok(!res.error, `MCP tools/call ${name} JSON-RPC 错误：${JSON.stringify(res.error)}`);
    assert.ok(res.result, `MCP tools/call ${name} 缺少 result`);
    assert.ok(
      !res.result.isError,
      `MCP 工具 ${name} 失败：${res.result.content?.[0]?.text ?? JSON.stringify(res.result)}`,
    );
    const text = res.result.content?.[0]?.text;
    assert.ok(text, `MCP 工具 ${name} 缺少文本内容`);
    return JSON.parse(text);
  }

  async function close() {
    if (child.exitCode !== null) return;
    child.kill('SIGTERM');
    await Promise.race([
      new Promise((r) => child.once('exit', r)),
      sleep(2000).then(() => {
        child.kill('SIGKILL');
      }),
    ]);
  }

  return { rpc, tool, close, getStderr: () => stderr, getRaw: () => rawLines.join('\n') };
}

async function runFlow() {
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  apiChild = startApi(port);
  await waitForApi(base);
  const { request, sessionCookie, uploadFile } = makeClient(base);
  logStep(`API 已启动：${base}，临时 DATA_DIR=${dataDir}`);

  // 1. Startup auto-creates the default admin; no manual setup needed.
  const statusBefore = await request('GET', '/auth/status');
  assert.equal(statusBefore.status, 200);
  assert.deepEqual(statusBefore.data, { initialized: true });

  const adminLogin = await request('POST', '/auth/login', {
    body: { username: 'admin', password: '1234' },
  });
  assert.equal(adminLogin.status, 200, JSON.stringify(adminLogin.data));
  assert.equal(adminLogin.data.user.systemRole, 'admin');
  assert.equal(adminLogin.data.user.name, '管理员');
  const adminCookie = sessionCookie(adminLogin);

  const statusAfter = await request('GET', '/auth/status');
  assert.deepEqual(statusAfter.data, { initialized: true });

  // CSRF sanity check against the live server.
  const evil = await request('POST', '/tasks', {
    cookie: adminCookie,
    headers: { Origin: 'http://evil.example' },
    body: { title: '跨站请求' },
  });
  assert.equal(evil.status, 403);
  assert.equal(evil.data.error.code, 'CSRF_FORBIDDEN');

  // 2. Invite registration creates the first member/initiator.
  const invite = await request('POST', '/invites', {
    cookie: adminCookie,
    body: { expiresInDays: 30 },
  });
  assert.equal(invite.status, 201, JSON.stringify(invite.data));
  assert.ok(invite.data.url.startsWith(`${base}/invite?code=`), invite.data.url);
  const register = await request('POST', '/auth/register', {
    body: {
      code: invite.data.invite.code,
      name: '林晓',
      password: 'password123',
    },
  });
  assert.equal(register.status, 201, JSON.stringify(register.data));
  assert.equal(register.data.user.systemRole, 'member');
  assert.equal(register.data.user.name, '林晓');
  assert.equal(register.data.user.username, '林晓');
  const lin = register.data.user;

  // Single-name login: log in with the display name (no username supplied).
  const linLogin = await request('POST', '/auth/login', {
    body: { username: '林晓', password: 'password123' },
  });
  assert.equal(linLogin.status, 200, JSON.stringify(linLogin.data));
  const linCookie = sessionCookie(linLogin);

  // Admin creates a collaborator account directly with only a name.
  const chenRes = await request('POST', '/users', {
    cookie: adminCookie,
    body: { name: '陈默', password: 'password123' },
  });
  assert.equal(chenRes.status, 201, JSON.stringify(chenRes.data));
  const chen = chenRes.data.user;
  assert.equal(chen.name, '陈默');
  assert.equal(chen.username, '陈默');
  const chenLogin = await request('POST', '/auth/login', {
    body: { username: '陈默', password: 'password123' },
  });
  assert.equal(chenLogin.status, 200, JSON.stringify(chenLogin.data));
  const chenCookie = sessionCookie(chenLogin);

  // 3. Member creates task, claims it and builds a team.
  const created = await request('POST', '/tasks', {
    cookie: linCookie,
    body: {
      title: '全链路 E2E 任务',
      description: '## 目标\n- 跑通 API / CLI / MCP',
      priority: 'high',
      tags: ['e2e', 'mcp'],
      repos: [{ name: 'task-factory', url: 'https://github.com/acme/task-factory' }],
    },
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const task = created.data.task;
  assert.equal(task.id, 'TF-101');
  assert.equal(task.status, 'open');
  assert.equal(task.initiatorId, lin.id);
  assert.deepEqual(task.tags, ['e2e', 'mcp']);
  const taskId = task.id;

  const claimed = await request('POST', `/tasks/${taskId}/claim`, {
    cookie: linCookie,
    body: { teamSizeTarget: 3, teamNeeds: 'MCP 联调' },
  });
  assert.equal(claimed.status, 200, JSON.stringify(claimed.data));
  assert.equal(claimed.data.task.status, 'forming');
  assert.equal(claimed.data.task.ownerId, lin.id);

  const addMember = await request('POST', `/tasks/${taskId}/members`, {
    cookie: linCookie,
    body: { userId: chen.id, responsibility: 'CLI / MCP 联调' },
  });
  assert.equal(addMember.status, 200, JSON.stringify(addMember.data));
  assert.equal(addMember.data.task.members.length, 1);

  const started = await request('POST', `/tasks/${taskId}/status`, {
    cookie: linCookie,
    body: { status: 'in_progress' },
  });
  assert.equal(started.status, 200, JSON.stringify(started.data));
  assert.equal(started.data.task.status, 'in_progress');

  const tokenRes = await request('POST', '/tokens', {
    cookie: linCookie,
    body: { name: 'E2E CLI / MCP' },
  });
  assert.equal(tokenRes.status, 201, JSON.stringify(tokenRes.data));
  const token = tokenRes.data.plainText;
  const tokenId = tokenRes.data.token.id;
  assert.match(token, /^tf_live_/);

  // 4. API progress + attachment binding + authenticated download.
  const apiUpload = await uploadFile(
    linCookie,
    taskId,
    'api-note.txt',
    'text/plain',
    'api attachment body',
  );
  assert.equal(apiUpload.status, 201, JSON.stringify(apiUpload.data));
  const apiAttId = apiUpload.data.attachment.id;
  const apiEntry = await request('POST', `/tasks/${taskId}/entries`, {
    cookie: linCookie,
    body: { type: 'progress', content: 'API 带附件进展', attachmentIds: [apiAttId] },
  });
  assert.equal(apiEntry.status, 201, JSON.stringify(apiEntry.data));
  assert.equal(apiEntry.data.entry.source, 'web');
  assert.equal(apiEntry.data.entry.attachments.length, 1);
  const apiDownload = await request('GET', `/attachments/${apiAttId}`, { cookie: linCookie });
  assert.equal(apiDownload.status, 200);
  assert.equal(apiDownload.text, 'api attachment body');
  logStep('API 建任务 / 认领 / 组队 / 进展 / 附件通过');

  // 5. CLI: login (writes temp HOME config), whoami, list, show, stdin progress, file upload, block.
  const cliLogin = await runCliOk([
    'login',
    '--server',
    base,
    '--token',
    token,
  ]);
  assert.match(cliLogin.stdout, /已登录/);
  assert.ok(existsSync(join(homeDir, '.tfactory', 'config.json')), 'CLI 配置未写入临时 HOME');

  const whoami = await runCliOk(['whoami']);
  assert.match(whoami.stdout, /林晓/);
  assert.match(whoami.stdout, new RegExp(base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));

  // Environment variables can configure the CLI without a config file.
  const envWhoami = await runCliOk(['whoami'], {
    env: {
      HOME: join(tempDir, 'env-home'),
      USERPROFILE: join(tempDir, 'env-home'),
      TASKFACTORY_API_URL: base,
      TASKFACTORY_TOKEN: token,
    },
  });
  assert.match(envWhoami.stdout, /林晓/);

  const listRes = await runCliOk(['tasks', 'list', '--mine', '--json']);
  const listed = JSON.parse(listRes.stdout);
  assert.ok(Array.isArray(listed));
  assert.ok(listed.some((t) => t.id === taskId));

  const showRes = await runCliOk(['tasks', 'show', taskId, '--json']);
  const shown = JSON.parse(showRes.stdout);
  assert.equal(shown.task.id, taskId);
  assert.ok(Array.isArray(shown.entries));

  const stdinProgress = await runCliOk(
    ['progress', 'add', taskId, '--type', 'progress', '--message', '-', '--json'],
    { input: 'CLI stdin 进展\n' },
  );
  const cliEntry = JSON.parse(stdinProgress.stdout);
  assert.equal(cliEntry.source, 'cli');
  assert.equal(cliEntry.type, 'progress');
  assert.equal(cliEntry.content, 'CLI stdin 进展');

  const cliFile = join(tempDir, 'cli-report.md');
  writeFileSync(cliFile, '# CLI Report\n\n附件内容\n');
  const fileProgress = await runCliOk([
    'progress',
    'add',
    taskId,
    '--type',
    'progress',
    '--message',
    'CLI 上传附件',
    '--file',
    cliFile,
    '--json',
  ]);
  const cliFileEntry = JSON.parse(fileProgress.stdout);
  assert.equal(cliFileEntry.source, 'cli');
  assert.equal(cliFileEntry.attachments.length, 1);
  assert.equal(cliFileEntry.attachments[0].originalName, 'cli-report.md');
  const cliDownload = await request('GET', `/attachments/${cliFileEntry.attachments[0].id}`, {
    cookie: linCookie,
  });
  assert.equal(cliDownload.status, 200);
  assert.deepEqual(cliDownload.buf, readFileSync(cliFile));

  const blockProgress = await runCliOk([
    'progress',
    'add',
    taskId,
    '--type',
    'block',
    '--message',
    '等待外部依赖',
    '--json',
  ]);
  assert.equal(JSON.parse(blockProgress.stdout).type, 'block');
  let taskState = await request('GET', `/tasks/${taskId}`, { cookie: linCookie });
  assert.equal(taskState.data.task.blocked, true);
  assert.equal(taskState.data.task.blockedReason, '等待外部依赖');
  const unblock = await request('POST', `/tasks/${taskId}/unblock`, { cookie: linCookie });
  assert.equal(unblock.status, 200);
  assert.equal(unblock.data.task.blocked, false);
  logStep('CLI 登录 / 查询 / stdin 进展 / --file 附件 / 阻塞通过');

  // 6. MCP server over stdio: list tools, list_tasks, add_progress (with file), get_task, list_progress.
  mcpClient = startMcp({
    TASKFACTORY_API_URL: base,
    TASKFACTORY_TOKEN: token,
  });
  const init = await mcpClient.rpc('initialize', {
    protocolVersion: '2024-11-05',
    capabilities: {},
    clientInfo: { name: 'tf-e2e', version: '1.0.0' },
  });
  assert.ok(init.result, `MCP initialize 失败：${JSON.stringify(init)}`);
  await mcpClient.rpc('notifications/initialized', undefined, true);

  const toolsList = await mcpClient.rpc('tools/list', {});
  const toolNames = (toolsList.result?.tools ?? []).map((t) => t.name).sort();
  for (const expected of ['add_progress', 'get_task', 'list_progress', 'list_tasks']) {
    assert.ok(toolNames.includes(expected), `MCP 缺少工具 ${expected}，实际：${toolNames}`);
  }

  const mcpList = await mcpClient.tool('list_tasks', { mine: true });
  assert.ok(mcpList.tasks.some((t) => t.id === taskId));

  const mcpFile = join(tempDir, 'mcp-summary.md');
  writeFileSync(mcpFile, '# MCP Summary\n\n周进展总结\n');
  const mcpProgress = await mcpClient.tool('add_progress', {
    taskId,
    type: 'progress',
    content: 'MCP 总结进展',
    filePath: mcpFile,
  });
  assert.equal(mcpProgress.entry.source, 'mcp');
  assert.equal(mcpProgress.entry.content, 'MCP 总结进展');
  assert.equal(mcpProgress.entry.attachments.length, 1);
  assert.equal(mcpProgress.entry.attachments[0].originalName, 'mcp-summary.md');
  const mcpDownload = await request('GET', `/attachments/${mcpProgress.entry.attachments[0].id}`, {
    cookie: linCookie,
  });
  assert.equal(mcpDownload.status, 200);
  assert.deepEqual(mcpDownload.buf, readFileSync(mcpFile));

  const mcpTask = await mcpClient.tool('get_task', { taskId, entryLimit: 20 });
  assert.equal(mcpTask.task.id, taskId);
  assert.equal(mcpTask.task.ownerId, lin.id);
  assert.ok(mcpTask.entries.some((e) => e.content === 'CLI stdin 进展'));
  assert.ok(mcpTask.entries.some((e) => e.content === 'MCP 总结进展'));

  const mcpProgressPage = await mcpClient.tool('list_progress', { taskId, limit: 2, offset: 0 });
  assert.ok(mcpProgressPage.entries.length <= 2);
  assert.equal(mcpProgressPage.entries[0].content, 'MCP 总结进展');
  await mcpClient.close();
  mcpClient = null;
  logStep('MCP initialize / tools / list_tasks / add_progress --filePath / get_task / list_progress 通过');

  // 7. Member leaves; owner submits review; admin accepts; archive; list visibility.
  const leave = await request('POST', `/tasks/${taskId}/leave`, { cookie: chenCookie });
  assert.equal(leave.status, 200, JSON.stringify(leave.data));
  assert.deepEqual(leave.data.task.members, []);

  const submit = await request('POST', `/tasks/${taskId}/status`, {
    cookie: linCookie,
    body: { status: 'in_review' },
  });
  assert.equal(submit.status, 200, JSON.stringify(submit.data));
  assert.equal(submit.data.task.status, 'in_review');

  const accept = await request('POST', `/tasks/${taskId}/status`, {
    cookie: adminCookie,
    body: { status: 'done' },
  });
  assert.equal(accept.status, 200, JSON.stringify(accept.data));
  assert.equal(accept.data.task.status, 'done');

  const entries = await request('GET', `/tasks/${taskId}/entries?limit=100`, {
    cookie: adminCookie,
  });
  assert.equal(entries.status, 200);
  const systemContents = entries.data.entries
    .filter((e) => e.type === 'system')
    .map((e) => e.content);
  assert.ok(systemContents.some((c) => c.includes('创建了 Task')));
  assert.ok(systemContents.some((c) => c.includes('认领了 Task')));
  assert.ok(systemContents.some((c) => c.includes('添加为协作 Member')));
  assert.ok(systemContents.some((c) => c.includes('退出了协作 Member')));
  assert.ok(systemContents.some((c) => c.includes('解除了阻塞')));
  assert.ok(systemContents.some((c) => c.includes('验收通过')));

  const archive = await request('POST', `/tasks/${taskId}/archive`, { cookie: adminCookie });
  assert.equal(archive.status, 200, JSON.stringify(archive.data));
  assert.ok(archive.data.task.archivedAt);

  const defaultList = await request('GET', '/tasks', { cookie: adminCookie });
  assert.ok(!defaultList.data.tasks.some((t) => t.id === taskId));
  const withArchived = await request('GET', '/tasks?includeArchived=1', { cookie: adminCookie });
  assert.ok(withArchived.data.tasks.some((t) => t.id === taskId));
  logStep('成员退出 / 提交验收 / 验收通过 / 归档 / 列表可见性通过');

  // 8. Revoke token and confirm CLI can no longer authenticate.
  const revoke = await request('DELETE', `/tokens/${tokenId}`, { cookie: linCookie });
  assert.equal(revoke.status, 204);
  const revokedWhoami = await runCli(['whoami']);
  assert.notEqual(revokedWhoami.code, 0, '吊销后的 Token 不应继续可用');
  assert.match(revokedWhoami.stderr + revokedWhoami.stdout, /错误|登录|失效|401/);
  logStep('Token 吊销后 CLI 鉴权失败符合预期');

  console.log('[e2e] 全链路 E2E 通过');
}

try {
  await runFlow();
} catch (err) {
  console.error(`\n[e2e] 全链路 E2E 失败：${err instanceof Error ? err.stack : String(err)}`);
  if (mcpClient) {
    console.error(`\n--- MCP stderr ---\n${mcpClient.getStderr()}`);
    console.error(`\n--- MCP raw stdout ---\n${mcpClient.getRaw()}`);
  }
  console.error(`\n--- API logs ---\n${apiLogs}`);
  process.exitCode = 1;
} finally {
  if (mcpClient) {
    try {
      await mcpClient.close();
    } catch {
      // ignore
    }
  }
  if (apiChild && apiChild.exitCode === null) {
    apiChild.kill('SIGTERM');
    await Promise.race([
      new Promise((r) => apiChild.once('exit', r)),
      sleep(2000).then(() => {
        apiChild.kill('SIGKILL');
      }),
    ]);
  }
  rmSync(tempDir, { recursive: true, force: true });
}
