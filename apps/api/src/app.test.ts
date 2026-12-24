import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { buildApp } from './app.js';

let app: FastifyInstance;
let dataDir: string;

beforeEach(async () => {
  dataDir = mkdtempSync(join(tmpdir(), 'tf-api-test-'));
  app = await buildApp({ dbPath: ':memory:', dataDir, sessionSecret: 'test-secret' });
});

afterEach(async () => {
  await app.close();
  rmSync(dataDir, { recursive: true, force: true });
});

function cookieFrom(res: LightMyRequestResponse): string {
  const c = res.cookies.find((x) => x.name === 'tf_session');
  if (!c || !c.value) throw new Error('missing session cookie');
  return `tf_session=${c.value}`;
}

async function setupAdmin() {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/setup',
    payload: { name: '张伟', username: 'zhangwei', password: 'taskfactory' },
  });
  expect(res.statusCode).toBe(201);
  return { cookie: cookieFrom(res), user: res.json().user };
}

async function createMember(cookie: string, name: string, username: string) {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/users',
    headers: { cookie },
    payload: { name, username, password: 'password123' },
  });
  expect(res.statusCode).toBe(201);
  return res.json().user;
}

async function login(username: string, password = 'password123') {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { username, password },
  });
  expect(res.statusCode).toBe(200);
  return cookieFrom(res);
}

describe('auth', () => {
  it('sets up the first admin once and returns current user', async () => {
    const { cookie, user } = await setupAdmin();
    expect(user.systemRole).toBe('admin');
    expect(user.passwordHash).toBeUndefined();

    const me = await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { cookie } });
    expect(me.statusCode).toBe(200);
    expect(me.json().user.username).toBe('zhangwei');

    const again = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/setup',
      payload: { name: 'x', username: 'x', password: 'password123' },
    });
    expect(again.statusCode).toBe(409);
    expect(again.json().error.code).toBe('ALREADY_INITIALIZED');
  });

  it('rejects unauthenticated access with unified error shape', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/auth/me' });
    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual({
      error: { code: 'UNAUTHENTICATED', message: expect.any(String) },
    });

    for (const [method, url] of [
      ['GET', '/api/v1/tasks'],
      ['POST', '/api/v1/tasks'],
      ['GET', '/api/v1/users'],
      ['GET', '/api/v1/tokens'],
      ['GET', '/api/v1/tasks/TF-101/entries'],
    ] as const) {
      const protectedRes = await app.inject({
        method,
        url,
        ...(method === 'POST' ? { payload: { title: '匿名任务' } } : {}),
      });
      expect(protectedRes.statusCode, `${method} ${url}`).toBe(401);
      expect(protectedRes.json().error.code).toBe('UNAUTHENTICATED');
    }
  });

  it('logs in, logs out and invalidates the session', async () => {
    await setupAdmin();
    const bad = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { username: 'zhangwei', password: 'wrong' },
    });
    expect(bad.statusCode).toBe(401);
    expect(bad.json().error.code).toBe('INVALID_CREDENTIALS');

    const cookie = await login('zhangwei', 'taskfactory');
    const out = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: { cookie },
    });
    expect(out.statusCode).toBe(204);
    const me = await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { cookie } });
    expect(me.statusCode).toBe(401);
  });

  it('registers a member through an invite link exactly once', async () => {
    const { cookie } = await setupAdmin();
    const inv = await app.inject({
      method: 'POST',
      url: '/api/v1/invites',
      headers: { cookie },
      payload: {},
    });
    expect(inv.statusCode).toBe(201);
    const code = inv.json().invite.code;

    const reg = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: { code, name: '林晓', username: 'linxiao', password: 'password123' },
    });
    expect(reg.statusCode).toBe(201);
    expect(reg.json().user.systemRole).toBe('member');
    const memberCookie = cookieFrom(reg);

    const me = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { cookie: memberCookie },
    });
    expect(me.json().user.name).toBe('林晓');

    const reuse = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: { code, name: '另一人', username: 'other', password: 'password123' },
    });
    expect(reuse.statusCode).toBeGreaterThanOrEqual(400);
    expect(['INVITE_USED', 'INVALID_INVITE']).toContain(reuse.json().error.code);

    const noInvite = await app.inject({
      method: 'POST',
      url: '/api/v1/invites',
      headers: { cookie: memberCookie },
      payload: {},
    });
    expect(noInvite.statusCode).toBe(403);
  });

  it('updates profile and changes password only with correct current password', async () => {
    const { cookie } = await setupAdmin();
    const profile = await app.inject({
      method: 'PATCH',
      url: '/api/v1/auth/profile',
      headers: { cookie },
      payload: { name: '张伟（Admin）' },
    });
    expect(profile.statusCode).toBe(200);
    expect(profile.json().user.name).toBe('张伟（Admin）');

    const wrong = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/change-password',
      headers: { cookie },
      payload: { currentPassword: 'bad', newPassword: 'newpassword' },
    });
    expect(wrong.statusCode).toBe(400);
    expect(wrong.json().error.code).toBe('WRONG_PASSWORD');

    const ok = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/change-password',
      headers: { cookie },
      payload: { currentPassword: 'taskfactory', newPassword: 'newpassword' },
    });
    expect(ok.statusCode).toBe(204);
    await login('zhangwei', 'newpassword');
  });
});

describe('tasks, team & permissions', () => {
  async function setupTeam() {
    const admin = await setupAdmin();
    const lin = await createMember(admin.cookie, '林晓', 'linxiao');
    const chen = await createMember(admin.cookie, '陈默', 'chenmo');
    const su = await createMember(admin.cookie, '苏珊', 'sushan');
    const linCookie = await login('linxiao');
    const chenCookie = await login('chenmo');
    const suCookie = await login('sushan');
    return { admin, lin, chen, su, linCookie, chenCookie, suCookie };
  }

  it('creates a task as open with initiator and system entry', async () => {
    const { admin, lin, linCookie, chenCookie } = await setupTeam();
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/tasks',
      headers: { cookie: linCookie },
      payload: {
        title: '接入 MCP Server',
        description: '## 目标\n- 支持 Agent 提交进展',
        priority: 'high',
        tags: ['AI', '后端'],
        repos: [{ name: 'task-factory-mcp', url: 'https://github.com/acme/task-factory-mcp' }],
      },
    });
    expect(created.statusCode).toBe(201);
    const task = created.json().task;
    expect(task.id).toBe('TF-101');
    expect(task.status).toBe('open');
    expect(task.initiatorId).toBe(lin.id);
    expect(task.ownerId).toBeNull();
    expect(task.tags).toEqual(['AI', '后端']);
    expect(task.repos).toHaveLength(1);
    expect(task.members).toEqual([]);
    expect(admin.user.name).toBe('张伟');

    const entries = await app.inject({
      method: 'GET',
      url: `/api/v1/tasks/${task.id}/entries`,
      headers: { cookie: chenCookie },
    });
    expect(entries.statusCode).toBe(200);
    expect(entries.json().entries[0].type).toBe('system');
    expect(entries.json().entries[0].content).toContain('创建了 Task');
  });

  it('lets a member claim an open task, add members and record progress', async () => {
    const { linCookie, chenCookie, suCookie, su } = await setupTeam();
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/tasks',
      headers: { cookie: linCookie },
      payload: { title: '看板拖拽', priority: 'medium' },
    });
    const id = created.json().task.id;

    const claimed = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${id}/claim`,
      headers: { cookie: chenCookie },
      payload: { teamSizeTarget: 3, teamNeeds: '熟悉 dnd-kit' },
    });
    expect(claimed.statusCode).toBe(200);
    expect(claimed.json().task.status).toBe('forming');
    expect(claimed.json().task.teamSizeTarget).toBe(3);

    const doubleClaim = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${id}/claim`,
      headers: { cookie: suCookie },
      payload: {},
    });
    expect(doubleClaim.statusCode).toBe(409);
    expect(doubleClaim.json().error.code).toBe('STATE_CONFLICT');

    const add = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${id}/members`,
      headers: { cookie: chenCookie },
      payload: { userId: su.id, responsibility: '键盘移动菜单' },
    });
    expect(add.statusCode).toBe(200);
    expect(add.json().task.members).toEqual([{ userId: su.id, responsibility: '键盘移动菜单' }]);

    const forbidden = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${id}/members`,
      headers: { cookie: suCookie },
      payload: { userId: su.id, responsibility: 'x' },
    });
    expect(forbidden.statusCode).toBe(403);

    const entry = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${id}/entries`,
      headers: { cookie: suCookie },
      payload: { type: 'progress', content: '完成键盘菜单初版', source: 'mcp' },
    });
    expect(entry.statusCode).toBe(201);
    // Cookie sessions always produce source='web'; a body-supplied source is ignored.
    expect(entry.json().entry.source).toBe('web');
    expect(entry.json().entry.authorId).toBe(su.id);

    const editForbidden = await app.inject({
      method: 'PATCH',
      url: `/api/v1/tasks/${id}`,
      headers: { cookie: suCookie },
      payload: { title: '改标题' },
    });
    expect(editForbidden.statusCode).toBe(403);

    const editOk = await app.inject({
      method: 'PATCH',
      url: `/api/v1/tasks/${id}`,
      headers: { cookie: chenCookie },
      payload: { techSolution: '## 方案\n使用 dnd-kit', priority: 'high' },
    });
    expect(editOk.statusCode).toBe(200);
    expect(editOk.json().task.techSolution).toBe('## 方案\n使用 dnd-kit');
    expect(editOk.json().task.priority).toBe('high');
  });

  it('enforces status transitions and acceptance permissions', async () => {
    const { linCookie, chenCookie, suCookie, su, admin } = await setupTeam();
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/tasks',
      headers: { cookie: linCookie },
      payload: { title: '交付流程', priority: 'medium' },
    });
    const id = created.json().task.id;
    await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${id}/claim`,
      headers: { cookie: chenCookie },
      payload: {},
    });

    // start + submit review as owner
    let res = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${id}/status`,
      headers: { cookie: chenCookie },
      payload: { status: 'in_progress' },
    });
    expect(res.json().task.status).toBe('in_progress');
    res = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${id}/status`,
      headers: { cookie: chenCookie },
      payload: { status: 'in_review' },
    });
    expect(res.json().task.status).toBe('in_review');

    // owner cannot accept
    const ownerAccept = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${id}/status`,
      headers: { cookie: chenCookie },
      payload: { status: 'done' },
    });
    expect(ownerAccept.statusCode).toBe(403);

    // unrelated member cannot move
    const suMove = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${id}/status`,
      headers: { cookie: suCookie },
      payload: { status: 'in_progress' },
    });
    expect(suMove.statusCode).toBe(403);

    // initiator can reject and accept
    const reject = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${id}/status`,
      headers: { cookie: linCookie },
      payload: { status: 'in_progress' },
    });
    expect(reject.statusCode).toBe(200);
    expect(reject.json().task.status).toBe('in_progress');

    // cannot skip directly from in_progress to done
    const skip = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${id}/status`,
      headers: { cookie: admin.cookie },
      payload: { status: 'done' },
    });
    expect(skip.statusCode).toBe(409);

    await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${id}/status`,
      headers: { cookie: chenCookie },
      payload: { status: 'in_review' },
    });
    const accept = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${id}/status`,
      headers: { cookie: admin.cookie },
      payload: { status: 'done' },
    });
    expect(accept.statusCode).toBe(200);
    expect(accept.json().task.status).toBe('done');

    const entries = await app.inject({
      method: 'GET',
      url: `/api/v1/tasks/${id}/entries`,
      headers: { cookie: admin.cookie },
    });
    const system = entries.json().entries.filter((e: { type: string }) => e.type === 'system');
    expect(system.some((e: { content: string }) => e.content.includes('验收通过'))).toBe(true);
    expect(su.id).toBeTruthy();
  });

  it('lets admin reassign owner and cancel/archive tasks', async () => {
    const { linCookie, chenCookie, suCookie, su, admin } = await setupTeam();
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/tasks',
      headers: { cookie: linCookie },
      payload: { title: '待取消' },
    });
    const id = created.json().task.id;
    await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${id}/claim`,
      headers: { cookie: chenCookie },
      payload: {},
    });
    const reassign = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${id}/owner`,
      headers: { cookie: admin.cookie },
      payload: { ownerId: su.id },
    });
    expect(reassign.statusCode).toBe(200);
    expect(reassign.json().task.ownerId).toBe(su.id);

    const nonAdmin = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${id}/owner`,
      headers: { cookie: suCookie },
      payload: { ownerId: su.id },
    });
    expect(nonAdmin.statusCode).toBe(403);

    const cancel = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${id}/cancel`,
      headers: { cookie: suCookie },
    });
    expect(cancel.statusCode).toBe(200);
    expect(cancel.json().task.status).toBe('cancelled');

    const defaultList = await app.inject({
      method: 'GET',
      url: '/api/v1/tasks',
      headers: { cookie: admin.cookie },
    });
    expect(defaultList.json().tasks.some((t: { id: string }) => t.id === id)).toBe(false);

    const archivedList = await app.inject({
      method: 'GET',
      url: '/api/v1/tasks?includeArchived=1',
      headers: { cookie: admin.cookie },
    });
    expect(archivedList.json().tasks.some((t: { id: string }) => t.id === id)).toBe(true);
  });
});

describe('timeline entries', () => {
  it('blocks/unblocks a task and protects entry ownership', async () => {
    await setupAdmin();
    const adminCookie = await login('zhangwei', 'taskfactory');
    const lin = await createMember(adminCookie, '林晓', 'linxiao');
    const su = await createMember(adminCookie, '苏珊', 'sushan');
    const linCookie = await login('linxiao');
    const suCookie = await login('sushan');
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/tasks',
      headers: { cookie: linCookie },
      payload: { title: '阻塞测试' },
    });
    const id = created.json().task.id;
    await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${id}/claim`,
      headers: { cookie: linCookie },
      payload: {},
    });
    await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${id}/members`,
      headers: { cookie: linCookie },
      payload: { userId: su.id, responsibility: '测试' },
    });

    const block = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${id}/entries`,
      headers: { cookie: suCookie },
      payload: { type: 'block', content: '等待接口联调' },
    });
    expect(block.statusCode).toBe(201);
    const detail = await app.inject({
      method: 'GET',
      url: `/api/v1/tasks/${id}`,
      headers: { cookie: linCookie },
    });
    expect(detail.json().task.blocked).toBe(true);
    expect(detail.json().task.blockedReason).toContain('等待接口联调');

    const memberUnblock = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${id}/unblock`,
      headers: { cookie: suCookie },
    });
    expect(memberUnblock.statusCode).toBe(403);
    const unblock = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${id}/unblock`,
      headers: { cookie: linCookie },
    });
    expect(unblock.statusCode).toBe(200);
    expect(unblock.json().task.blocked).toBe(false);

    const entryId = block.json().entry.id;
    const editByOther = await app.inject({
      method: 'PATCH',
      url: `/api/v1/entries/${entryId}`,
      headers: { cookie: linCookie },
      payload: { content: '篡改' },
    });
    expect(editByOther.statusCode).toBe(403);
    const editOwn = await app.inject({
      method: 'PATCH',
      url: `/api/v1/entries/${entryId}`,
      headers: { cookie: suCookie },
      payload: { content: '等待接口联调（已更新）' },
    });
    expect(editOwn.statusCode).toBe(200);
    expect(editOwn.json().entry.editedAt).toBeTruthy();

    const delOwn = await app.inject({
      method: 'DELETE',
      url: `/api/v1/entries/${entryId}`,
      headers: { cookie: suCookie },
    });
    expect(delOwn.statusCode).toBe(204);
    const entries = await app.inject({
      method: 'GET',
      url: `/api/v1/tasks/${id}/entries`,
      headers: { cookie: linCookie },
    });
    expect(entries.json().entries.some((e: { id: string }) => e.id === entryId)).toBe(false);
  });
});

describe('API tokens & admin audit', () => {
  it('authenticates via bearer token and respects revocation', async () => {
    const { cookie } = await setupAdmin();
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/tokens',
      headers: { cookie },
      payload: { name: 'Claude Code MCP' },
    });
    expect(created.statusCode).toBe(201);
    const { token, plainText } = created.json();
    expect(plainText).toMatch(/^tf_live_/);
    expect(token.prefix).toMatch(/^tf_live_/);
    expect(token.prefix.endsWith('...')).toBe(true);

    const me = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${plainText}` },
    });
    expect(me.statusCode).toBe(200);
    expect(me.json().user.username).toBe('zhangwei');

    const list = await app.inject({
      method: 'GET',
      url: '/api/v1/tasks',
      headers: { authorization: `Bearer ${plainText}` },
    });
    expect(list.statusCode).toBe(200);

    const revoke = await app.inject({
      method: 'DELETE',
      url: `/api/v1/tokens/${token.id}`,
      headers: { cookie },
    });
    expect(revoke.statusCode).toBe(204);

    const after = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${plainText}` },
    });
    expect(after.statusCode).toBe(401);
  });

  it('lets admin audit all tokens and non-admin cannot access admin endpoints', async () => {
    const adminCookie = (await setupAdmin()).cookie;
    const lin = await createMember(adminCookie, '林晓', 'linxiao');
    const linCookie = await login('linxiao');
    await app.inject({
      method: 'POST',
      url: '/api/v1/tokens',
      headers: { cookie: linCookie },
      payload: { name: 'CLI' },
    });
    const audit = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/tokens',
      headers: { cookie: adminCookie },
    });
    expect(audit.statusCode).toBe(200);
    expect(audit.json().tokens[0].name).toBe('CLI');
    expect(audit.json().tokens[0].userId).toBe(lin.id);
    expect(audit.json().tokens[0].tokenHash).toBeUndefined();

    const forbidden = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/tokens',
      headers: { cookie: linCookie },
    });
    expect(forbidden.statusCode).toBe(403);
  });

  it('lets admin create, disable and reset member accounts', async () => {
    const adminCookie = (await setupAdmin()).cookie;
    const lin = await createMember(adminCookie, '林晓', 'linxiao');
    const linCookie = await login('linxiao');
    const disable = await app.inject({
      method: 'PATCH',
      url: `/api/v1/users/${lin.id}`,
      headers: { cookie: adminCookie },
      payload: { isActive: false },
    });
    expect(disable.statusCode).toBe(200);
    const blocked = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { cookie: linCookie },
    });
    expect(blocked.statusCode).toBe(401);

    const relogin = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { username: 'linxiao', password: 'password123' },
    });
    expect(relogin.statusCode).toBe(403);
    expect(relogin.json().error.code).toBe('ACCOUNT_DISABLED');

    const reset = await app.inject({
      method: 'POST',
      url: `/api/v1/users/${lin.id}/reset-password`,
      headers: { cookie: adminCookie },
    });
    expect(reset.statusCode).toBe(200);
    expect(reset.json().tempPassword).toBeTruthy();
  });
});

describe('task listing', () => {
  it('filters tasks and returns aggregated tags/repos/members', async () => {
    const adminCookie = (await setupAdmin()).cookie;
    const lin = await createMember(adminCookie, '林晓', 'linxiao');
    const linCookie = await login('linxiao');
    const t1 = await app.inject({
      method: 'POST',
      url: '/api/v1/tasks',
      headers: { cookie: linCookie },
      payload: {
        title: 'MCP Server',
        priority: 'high',
        tags: ['AI', '后端'],
        repos: [{ name: 'repo-a', url: 'https://github.com/acme/repo-a' }],
      },
    });
    expect(t1.statusCode).toBe(201);
    await app.inject({
      method: 'POST',
      url: '/api/v1/tasks',
      headers: { cookie: linCookie },
      payload: { title: '文档编写', priority: 'low', tags: ['文档'] },
    });

    const list = await app.inject({
      method: 'GET',
      url: '/api/v1/tasks',
      headers: { cookie: adminCookie },
    });
    expect(list.statusCode).toBe(200);
    expect(list.json().tasks).toHaveLength(2);

    const filtered = await app.inject({
      method: 'GET',
      url: `/api/v1/tasks?q=MCP&priority=high&tag=AI&ownerId=${lin.id}`,
      headers: { cookie: adminCookie },
    });
    // ownerId filter should exclude open task with no owner; q+priority+tag match
    expect(filtered.json().tasks).toHaveLength(0);

    const search = await app.inject({
      method: 'GET',
      url: '/api/v1/tasks?q=MCP&priority=high&tag=AI',
      headers: { cookie: adminCookie },
    });
    expect(search.json().tasks).toHaveLength(1);
    expect(search.json().tasks[0].title).toBe('MCP Server');
    expect(search.json().tasks[0].repos[0].name).toBe('repo-a');
    expect(Array.isArray(search.json().tasks[0].members)).toBe(true);

    const bad = await app.inject({
      method: 'POST',
      url: '/api/v1/tasks',
      headers: { cookie: linCookie },
      payload: { title: '' },
    });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error.code).toBe('VALIDATION');
  });
});

// ---------------------------------------------------------------- helpers

function multipartPayload(filename: string, contentType: string, content: Buffer | string) {
  const boundary = '----taskfactorytestboundary';
  const body = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${contentType}\r\n\r\n`,
    ),
    Buffer.isBuffer(content) ? content : Buffer.from(content),
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  return { body, headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } };
}

async function uploadAttachment(
  cookie: string,
  taskId: string,
  filename: string,
  contentType: string,
  content: Buffer | string,
) {
  const { body, headers } = multipartPayload(filename, contentType, content);
  return app.inject({
    method: 'POST',
    url: `/api/v1/tasks/${taskId}/attachments`,
    headers: { cookie, ...headers },
    payload: body,
  });
}

async function createBearerToken(cookie: string, name = 'test-token'): Promise<string> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/tokens',
    headers: { cookie },
    payload: { name },
  });
  expect(res.statusCode).toBe(201);
  return res.json().plainText;
}

async function createTaskAs(cookie: string, title = '测试 Task'): Promise<string> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/tasks',
    headers: { cookie },
    payload: { title },
  });
  expect(res.statusCode).toBe(201);
  return res.json().task.id;
}

describe('attachments', () => {
  it('uploads, downloads, enforces mime whitelist, size limit and login', async () => {
    const { cookie: adminCookie } = await setupAdmin();
    const lin = await createMember(adminCookie, '林晓', 'linxiao');
    const linCookie = await login('linxiao');
    const taskId = await createTaskAs(linCookie, '附件测试');
    expect(lin.id).toBeTruthy();

    const png = await uploadAttachment(
      linCookie,
      taskId,
      '设计稿.png',
      'image/png',
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]),
    );
    expect(png.statusCode).toBe(201);
    const att = png.json().attachment;
    expect(att.taskId).toBe(taskId);
    expect(att.originalName).toBe('设计稿.png');
    expect(att.mimeType).toBe('image/png');
    expect(att.size).toBe(6);
    expect(att.createdAt).toBeTruthy();
    expect(att.storagePath).toBeUndefined();
    expect(readdirSync(join(dataDir, 'uploads')).length).toBe(1);

    // Login required to download.
    const noAuth = await app.inject({ method: 'GET', url: `/api/v1/attachments/${att.id}` });
    expect(noAuth.statusCode).toBe(401);

    const download = await app.inject({
      method: 'GET',
      url: `/api/v1/attachments/${att.id}`,
      headers: { cookie: linCookie },
    });
    expect(download.statusCode).toBe(200);
    expect(download.headers['content-type']).toContain('image/png');
    expect(String(download.headers['content-disposition'])).toMatch(/^inline;/);
    expect(download.rawPayload.equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]))).toBe(true);

    const txt = await uploadAttachment(linCookie, taskId, '报告 1.txt', 'text/plain', 'hello');
    expect(txt.statusCode).toBe(201);
    const txtDownload = await app.inject({
      method: 'GET',
      url: `/api/v1/attachments/${txt.json().attachment.id}`,
      headers: { cookie: linCookie },
    });
    expect(txtDownload.statusCode).toBe(200);
    const disposition = String(txtDownload.headers['content-disposition']);
    expect(disposition).toMatch(/^attachment; filename="/);
    expect(disposition).toContain(`filename*=UTF-8''${encodeURIComponent('报告 1.txt')}`);
    expect(txtDownload.body).toBe('hello');

    // Whitelist rejection.
    const bad = await uploadAttachment(
      linCookie,
      taskId,
      'evil.exe',
      'application/x-msdownload',
      'MZ',
    );
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error.code).toBe('VALIDATION');

    // Nonexistent task.
    const missingTask = await uploadAttachment(linCookie, 'TF-999', 'a.txt', 'text/plain', 'x');
    expect(missingTask.statusCode).toBe(404);

    // Size limit (20MB + 1 byte).
    const tooBig = Buffer.alloc(20 * 1024 * 1024 + 1, 0x61);
    const tooBigRes = await uploadAttachment(linCookie, taskId, 'big.txt', 'text/plain', tooBig);
    expect(tooBigRes.statusCode).toBe(413);
    expect(tooBigRes.json().error.code).toBe('PAYLOAD_TOO_LARGE');

    // Bearer token can also upload (and download).
    const bearer = await createBearerToken(linCookie);
    const { body, headers } = multipartPayload('api.md', 'text/markdown', '# hi');
    const byBearer = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/attachments`,
      headers: { authorization: `Bearer ${bearer}`, ...headers },
      payload: body,
    });
    expect(byBearer.statusCode).toBe(201);
    const bearerDownload = await app.inject({
      method: 'GET',
      url: `/api/v1/attachments/${byBearer.json().attachment.id}`,
      headers: { authorization: `Bearer ${bearer}` },
    });
    expect(bearerDownload.statusCode).toBe(200);
    expect(bearerDownload.body).toBe('# hi');
  });

  it('binds attachments to entries, returns them in lists and soft-deletes with the entry', async () => {
    const { cookie: adminCookie } = await setupAdmin();
    await createMember(adminCookie, '林晓', 'linxiao');
    const linCookie = await login('linxiao');
    const taskId = await createTaskAs(linCookie, '附件绑定');
    const otherTaskId = await createTaskAs(linCookie, '另一个 Task');

    const a1 = (await uploadAttachment(linCookie, taskId, 'a1.txt', 'text/plain', 'one')).json()
      .attachment;
    const a2 = (await uploadAttachment(linCookie, taskId, 'a2.pdf', 'application/pdf', '%PDF-1.4'))
      .json().attachment;
    const foreign = (await uploadAttachment(linCookie, otherTaskId, 'x.txt', 'text/plain', 'x')).json()
      .attachment;
    const filesBefore = readdirSync(join(dataDir, 'uploads')).length;

    // Foreign task attachment cannot be bound.
    const foreignBind = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/entries`,
      headers: { cookie: linCookie },
      payload: { type: 'progress', content: '绑定外任务附件', attachmentIds: [foreign.id] },
    });
    expect(foreignBind.statusCode).toBe(400);
    expect(foreignBind.json().error.code).toBe('VALIDATION');

    const created = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/entries`,
      headers: { cookie: linCookie },
      payload: {
        type: 'progress',
        content: '带附件的进展',
        attachmentIds: [a2.id, a1.id],
      },
    });
    expect(created.statusCode).toBe(201);
    const entry = created.json().entry;
    expect(entry.attachments).toHaveLength(2);
    expect(entry.attachments.map((a: { id: string }) => a.id)).toEqual([a2.id, a1.id]);
    expect(entry.attachments[0].originalName).toBe('a2.pdf');

    // Re-binding an already bound attachment fails.
    const rebind = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/entries`,
      headers: { cookie: linCookie },
      payload: { type: 'progress', content: '重复绑定', attachmentIds: [a1.id] },
    });
    expect(rebind.statusCode).toBe(400);

    const list = await app.inject({
      method: 'GET',
      url: `/api/v1/tasks/${taskId}/entries`,
      headers: { cookie: linCookie },
    });
    expect(list.statusCode).toBe(200);
    const listed = list.json().entries.find((e: { id: string }) => e.id === entry.id);
    expect(
      new Set(listed.attachments.map((a: { id: string }) => a.id)),
    ).toEqual(new Set([a2.id, a1.id]));
    const systemEntry = list.json().entries.find((e: { type: string }) => e.type === 'system');
    expect(systemEntry.attachments).toEqual([]);

    const del = await app.inject({
      method: 'DELETE',
      url: `/api/v1/entries/${entry.id}`,
      headers: { cookie: linCookie },
    });
    expect(del.statusCode).toBe(204);

    const afterDel = await app.inject({
      method: 'GET',
      url: `/api/v1/attachments/${a1.id}`,
      headers: { cookie: linCookie },
    });
    expect(afterDel.statusCode).toBe(404);
    // Files remain on disk for audit.
    expect(readdirSync(join(dataDir, 'uploads')).length).toBe(filesBefore);
  });

  it('defaults entry listing limit to 20 and supports offset', async () => {
    const { cookie: adminCookie } = await setupAdmin();
    await createMember(adminCookie, '林晓', 'linxiao');
    const linCookie = await login('linxiao');
    const taskId = await createTaskAs(linCookie, '分页');
    for (let i = 0; i < 21; i += 1) {
      const res = await app.inject({
        method: 'POST',
        url: `/api/v1/tasks/${taskId}/entries`,
        headers: { cookie: linCookie },
        payload: { type: 'progress', content: `进展 ${i}` },
      });
      expect(res.statusCode).toBe(201);
    }
    // 1 system entry + 21 progress entries = 22
    const first = await app.inject({
      method: 'GET',
      url: `/api/v1/tasks/${taskId}/entries`,
      headers: { cookie: linCookie },
    });
    expect(first.statusCode).toBe(200);
    expect(first.json().entries).toHaveLength(20);

    const second = await app.inject({
      method: 'GET',
      url: `/api/v1/tasks/${taskId}/entries?offset=20`,
      headers: { cookie: linCookie },
    });
    expect(second.json().entries).toHaveLength(2);
    expect(
      second.json().entries.some((e: { type: string }) => e.type === 'system'),
    ).toBe(true);

    const capped = await app.inject({
      method: 'GET',
      url: `/api/v1/tasks/${taskId}/entries?limit=999`,
      headers: { cookie: linCookie },
    });
    expect(capped.json().entries).toHaveLength(22);
  });
});

describe('entry source derivation', () => {
  it('forces web for cookie sessions and derives cli/mcp/api for bearer tokens', async () => {
    const { cookie: adminCookie } = await setupAdmin();
    const lin = await createMember(adminCookie, '林晓', 'linxiao');
    const linCookie = await login('linxiao');
    const taskId = await createTaskAs(linCookie, '来源推导');
    const bearer = await createBearerToken(linCookie);

    const viaCookie = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/entries`,
      headers: { cookie: linCookie },
      payload: { type: 'progress', content: 'cookie mcp', source: 'mcp' },
    });
    expect(viaCookie.statusCode).toBe(201);
    expect(viaCookie.json().entry.source).toBe('web');

    const viaCookieCli = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/entries`,
      headers: { cookie: linCookie },
      payload: { type: 'progress', content: 'cookie cli', source: 'cli' },
    });
    expect(viaCookieCli.json().entry.source).toBe('web');

    const viaMcp = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/entries`,
      headers: { authorization: `Bearer ${bearer}` },
      payload: { type: 'progress', content: 'bearer mcp', source: 'mcp' },
    });
    expect(viaMcp.statusCode).toBe(201);
    expect(viaMcp.json().entry.source).toBe('mcp');
    expect(viaMcp.json().entry.authorId).toBe(lin.id);

    const viaCli = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/entries`,
      headers: { authorization: `Bearer ${bearer}` },
      payload: { type: 'progress', content: 'bearer cli', source: 'cli' },
    });
    expect(viaCli.statusCode).toBe(201);
    expect(viaCli.json().entry.source).toBe('cli');

    const viaApiDefault = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/entries`,
      headers: { authorization: `Bearer ${bearer}` },
      payload: { type: 'progress', content: 'bearer default' },
    });
    expect(viaApiDefault.statusCode).toBe(201);
    expect(viaApiDefault.json().entry.source).toBe('api');

    // Spoofed system/web are rejected by schema validation.
    for (const forged of ['system', 'web']) {
      const res = await app.inject({
        method: 'POST',
        url: `/api/v1/tasks/${taskId}/entries`,
        headers: { authorization: `Bearer ${bearer}` },
        payload: { type: 'progress', content: 'forged', source: forged },
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('VALIDATION');
    }

    const list = await app.inject({
      method: 'GET',
      url: `/api/v1/tasks/${taskId}/entries`,
      headers: { authorization: `Bearer ${bearer}` },
    });
    const sources = new Map<string, string>(
      list.json().entries.map((e: { content: string; source: string }) => [e.content, e.source]),
    );
    expect(sources.get('cookie mcp')).toBe('web');
    expect(sources.get('bearer mcp')).toBe('mcp');
    expect(sources.get('bearer cli')).toBe('cli');
    expect(sources.get('bearer default')).toBe('api');
  });
});

describe('permissions and state rules', () => {
  it('only initiator or admin can reject in_review, owner cannot', async () => {
    const { cookie: adminCookie } = await setupAdmin();
    await createMember(adminCookie, '林晓', 'linxiao');
    const chen = await createMember(adminCookie, '陈默', 'chenmo');
    const linCookie = await login('linxiao');
    const chenCookie = await login('chenmo');
    const taskId = await createTaskAs(linCookie, '打回权限');
    expect(chen.id).toBeTruthy();
    await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/claim`,
      headers: { cookie: chenCookie },
      payload: {},
    });
    await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/status`,
      headers: { cookie: chenCookie },
      payload: { status: 'in_progress' },
    });
    await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/status`,
      headers: { cookie: chenCookie },
      payload: { status: 'in_review' },
    });

    const ownerReject = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/status`,
      headers: { cookie: chenCookie },
      payload: { status: 'in_progress' },
    });
    expect(ownerReject.statusCode).toBe(403);
    expect(ownerReject.json().error.message).toContain('发起人');

    const initiatorReject = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/status`,
      headers: { cookie: linCookie },
      payload: { status: 'in_progress' },
    });
    expect(initiatorReject.statusCode).toBe(200);
    expect(initiatorReject.json().task.status).toBe('in_progress');

    // Owner can still roll back to forming and restart.
    const toForming = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/status`,
      headers: { cookie: chenCookie },
      payload: { status: 'forming' },
    });
    expect(toForming.statusCode).toBe(200);
    expect(toForming.json().task.status).toBe('forming');
    const startAgain = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/status`,
      headers: { cookie: chenCookie },
      payload: { status: 'in_progress' },
    });
    expect(startAgain.statusCode).toBe(200);

    await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/status`,
      headers: { cookie: chenCookie },
      payload: { status: 'in_review' },
    });
    const adminReject = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/status`,
      headers: { cookie: adminCookie },
      payload: { status: 'in_progress' },
    });
    expect(adminReject.statusCode).toBe(200);
  });

  it('archives only done or cancelled tasks and is idempotent', async () => {
    const { cookie: adminCookie } = await setupAdmin();
    await createMember(adminCookie, '林晓', 'linxiao');
    const chen = await createMember(adminCookie, '陈默', 'chenmo');
    await createMember(adminCookie, '苏珊', 'sushan');
    const linCookie = await login('linxiao');
    const chenCookie = await login('chenmo');
    const suCookie = await login('sushan');

    const taskId = await createTaskAs(linCookie, '归档规则');
    expect(chen.id).toBeTruthy();
    await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/claim`,
      headers: { cookie: chenCookie },
      payload: {},
    });
    await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/status`,
      headers: { cookie: chenCookie },
      payload: { status: 'in_progress' },
    });

    const early = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/archive`,
      headers: { cookie: chenCookie },
    });
    expect(early.statusCode).toBe(409);
    expect(early.json().error.code).toBe('STATE_CONFLICT');

    const noPerm = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/archive`,
      headers: { cookie: suCookie },
    });
    expect(noPerm.statusCode).toBe(403);

    await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/cancel`,
      headers: { cookie: chenCookie },
    });
    const archived = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/archive`,
      headers: { cookie: chenCookie },
    });
    expect(archived.statusCode).toBe(200);
    expect(archived.json().task.archivedAt).toBeTruthy();
    const archivedAt = archived.json().task.archivedAt;

    const again = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/archive`,
      headers: { cookie: chenCookie },
    });
    expect(again.statusCode).toBe(200);
    expect(again.json().task.archivedAt).toBe(archivedAt);

    // done tasks can be archived too.
    const doneId = await createTaskAs(linCookie, '已完成归档');
    await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${doneId}/claim`,
      headers: { cookie: chenCookie },
      payload: {},
    });
    for (const status of ['in_progress', 'in_review']) {
      await app.inject({
        method: 'POST',
        url: `/api/v1/tasks/${doneId}/status`,
        headers: { cookie: chenCookie },
        payload: { status },
      });
    }
    await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${doneId}/status`,
      headers: { cookie: linCookie },
      payload: { status: 'done' },
    });
    const archiveDone = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${doneId}/archive`,
      headers: { cookie: linCookie },
    });
    expect(archiveDone.statusCode).toBe(200);
    expect(archiveDone.json().task.archivedAt).toBeTruthy();
  });

  it('lets members leave but rejects owner and non-members', async () => {
    const { cookie: adminCookie } = await setupAdmin();
    await createMember(adminCookie, '林晓', 'linxiao');
    const chen = await createMember(adminCookie, '陈默', 'chenmo');
    const su = await createMember(adminCookie, '苏珊', 'sushan');
    await createMember(adminCookie, '王浩', 'wanghao');
    const linCookie = await login('linxiao');
    const chenCookie = await login('chenmo');
    const suCookie = await login('sushan');
    const wangCookie = await login('wanghao');

    const taskId = await createTaskAs(linCookie, '退出协作');
    expect(chen.id).toBeTruthy();
    await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/claim`,
      headers: { cookie: chenCookie },
      payload: {},
    });
    await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/members`,
      headers: { cookie: chenCookie },
      payload: { userId: su.id, responsibility: '测试' },
    });

    const ownerLeave = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/leave`,
      headers: { cookie: chenCookie },
    });
    expect(ownerLeave.statusCode).toBe(409);
    expect(ownerLeave.json().error.code).toBe('STATE_CONFLICT');

    const nonMemberLeave = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/leave`,
      headers: { cookie: wangCookie },
    });
    expect(nonMemberLeave.statusCode).toBe(403);

    const memberLeave = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/leave`,
      headers: { cookie: suCookie },
    });
    expect(memberLeave.statusCode).toBe(200);
    expect(memberLeave.json().task.members).toEqual([]);

    const entries = await app.inject({
      method: 'GET',
      url: `/api/v1/tasks/${taskId}/entries`,
      headers: { cookie: linCookie },
    });
    const joinedSystem = entries
      .json()
      .entries.filter(
        (e: { type: string; content: string }) =>
          e.type === 'system' && e.content.includes('苏珊 退出了协作 Member'),
      );
    expect(joinedSystem.length).toBe(1);

    const leaveAgain = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/leave`,
      headers: { cookie: suCookie },
    });
    expect(leaveAgain.statusCode).toBe(403);
  });

  it('removes a member from task_members when promoted to owner', async () => {
    const { cookie: adminCookie } = await setupAdmin();
    await createMember(adminCookie, '林晓', 'linxiao');
    await createMember(adminCookie, '陈默', 'chenmo');
    const su = await createMember(adminCookie, '苏珊', 'sushan');
    const linCookie = await login('linxiao');
    const chenCookie = await login('chenmo');
    const taskId = await createTaskAs(linCookie, 'Owner 提升');

    await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/claim`,
      headers: { cookie: chenCookie },
      payload: {},
    });
    await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/members`,
      headers: { cookie: chenCookie },
      payload: { userId: su.id, responsibility: '开发' },
    });

    const promoted = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/owner`,
      headers: { cookie: adminCookie },
      payload: { ownerId: su.id },
    });
    expect(promoted.statusCode).toBe(200);
    expect(promoted.json().task.ownerId).toBe(su.id);
    expect(promoted.json().task.members).toEqual([]);

    // Adding the owner as a member is rejected.
    const addOwner = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/members`,
      headers: { cookie: adminCookie },
      payload: { userId: su.id, responsibility: 'x' },
    });
    expect(addOwner.statusCode).toBe(409);

    const detail = await app.inject({
      method: 'GET',
      url: `/api/v1/tasks/${taskId}`,
      headers: { cookie: adminCookie },
    });
    expect(detail.json().task.members.some((m: { userId: string }) => m.userId === su.id)).toBe(
      false,
    );
  });
});

describe('auth status, CSRF, cookies and invite urls', () => {
  it('reports initialization status before and after setup', async () => {
    const before = await app.inject({ method: 'GET', url: '/api/v1/auth/status' });
    expect(before.statusCode).toBe(200);
    expect(before.json()).toEqual({ initialized: false });

    await setupAdmin();
    const after = await app.inject({ method: 'GET', url: '/api/v1/auth/status' });
    expect(after.statusCode).toBe(200);
    expect(after.json()).toEqual({ initialized: true });
  });

  it('rejects cross-origin writes and allows same-origin or non-browser requests', async () => {
    const { cookie } = await setupAdmin();
    const payload = { title: 'CSRF 测试' };

    const evilOrigin = await app.inject({
      method: 'POST',
      url: '/api/v1/tasks',
      headers: { cookie, origin: 'http://evil.example' },
      payload,
    });
    expect(evilOrigin.statusCode).toBe(403);
    expect(evilOrigin.json().error.code).toBe('CSRF_FORBIDDEN');

    const evilReferer = await app.inject({
      method: 'POST',
      url: '/api/v1/tasks',
      headers: { cookie, referer: 'http://evil.example/page' },
      payload,
    });
    expect(evilReferer.statusCode).toBe(403);
    expect(evilReferer.json().error.code).toBe('CSRF_FORBIDDEN');

    // Origin takes priority over Referer.
    const evilOriginGoodReferer = await app.inject({
      method: 'POST',
      url: '/api/v1/tasks',
      headers: {
        cookie,
        host: 'tf.local',
        origin: 'http://evil.example',
        referer: 'http://tf.local/board',
      },
      payload,
    });
    expect(evilOriginGoodReferer.statusCode).toBe(403);

    const sameOrigin = await app.inject({
      method: 'POST',
      url: '/api/v1/tasks',
      headers: { cookie, host: 'tf.local', origin: 'http://tf.local' },
      payload,
    });
    expect(sameOrigin.statusCode).toBe(201);

    const sameReferer = await app.inject({
      method: 'POST',
      url: '/api/v1/tasks',
      headers: { cookie, host: 'tf.local', referer: 'http://tf.local/board' },
      payload,
    });
    expect(sameReferer.statusCode).toBe(201);

    // No Origin/Referer (curl/CLI/tests) is allowed.
    const noOrigin = await app.inject({
      method: 'POST',
      url: '/api/v1/tasks',
      headers: { cookie },
      payload,
    });
    expect(noOrigin.statusCode).toBe(201);

    // Public write endpoints also validate Origin.
    const evilLogin = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { origin: 'http://evil.example' },
      payload: { username: 'zhangwei', password: 'taskfactory' },
    });
    expect(evilLogin.statusCode).toBe(403);
    expect(evilLogin.json().error.code).toBe('CSRF_FORBIDDEN');

    // Safe methods are not origin-checked.
    const getWithEvilOrigin = await app.inject({
      method: 'GET',
      url: '/api/v1/tasks',
      headers: { cookie, origin: 'http://evil.example' },
    });
    expect(getWithEvilOrigin.statusCode).toBe(200);
  });

  it('checks origin on PATCH/DELETE and rejects malformed origins', async () => {
    const { cookie } = await setupAdmin();
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/tasks',
      headers: { cookie },
      payload: { title: 'CSRF 方法覆盖' },
    });
    const taskId = created.json().task.id as string;
    const entry = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/entries`,
      headers: { cookie },
      payload: { type: 'progress', content: '可删除条目' },
    });
    const entryId = entry.json().entry.id as string;

    const evilPatch = await app.inject({
      method: 'PATCH',
      url: `/api/v1/tasks/${taskId}`,
      headers: { cookie, origin: 'http://evil.example' },
      payload: { title: '篡改' },
    });
    expect(evilPatch.statusCode).toBe(403);
    expect(evilPatch.json().error.code).toBe('CSRF_FORBIDDEN');

    const evilDelete = await app.inject({
      method: 'DELETE',
      url: `/api/v1/entries/${entryId}`,
      headers: { cookie, referer: 'http://evil.example/tasks' },
    });
    expect(evilDelete.statusCode).toBe(403);
    expect(evilDelete.json().error.code).toBe('CSRF_FORBIDDEN');

    const nullOrigin = await app.inject({
      method: 'POST',
      url: '/api/v1/tasks',
      headers: { cookie, origin: 'null' },
      payload: { title: 'null origin' },
    });
    expect(nullOrigin.statusCode).toBe(403);
    expect(nullOrigin.json().error.code).toBe('CSRF_FORBIDDEN');

    const sameOriginPatch = await app.inject({
      method: 'PATCH',
      url: `/api/v1/tasks/${taskId}`,
      headers: { cookie, host: 'tf.local', origin: 'http://tf.local' },
      payload: { title: '合法更新' },
    });
    expect(sameOriginPatch.statusCode).toBe(200);
    expect(sameOriginPatch.json().task.title).toBe('合法更新');

    const sameOriginDelete = await app.inject({
      method: 'DELETE',
      url: `/api/v1/entries/${entryId}`,
      headers: { cookie, host: 'tf.local', referer: 'http://tf.local/tasks/TF-101' },
    });
    expect(sameOriginDelete.statusCode).toBe(204);

    // Public POST endpoints are checked before setup as well.
    const evilSetup = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/setup',
      headers: { origin: 'http://evil.example' },
      payload: { name: 'x', username: 'xx', password: 'password123' },
    });
    expect(evilSetup.statusCode).toBe(403);
    expect(evilSetup.json().error.code).toBe('CSRF_FORBIDDEN');
  });

  it('signs sessions, rejects tampered cookies, returns invite url and honors publicUrl', async () => {
    const { cookie } = await setupAdmin();

    // Tampered signature is treated as unauthenticated.
    const value = cookie.slice('tf_session='.length);
    const tampered = `${value.slice(0, -2)}xx`;
    const me = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { cookie: `tf_session=${tampered}` },
    });
    expect(me.statusCode).toBe(401);

    const inv = await app.inject({
      method: 'POST',
      url: '/api/v1/invites',
      headers: { cookie, host: 'tf.local' },
      payload: { expiresInDays: 7 },
    });
    expect(inv.statusCode).toBe(201);
    expect(inv.json().url).toBe(`http://tf.local/invite?code=${inv.json().invite.code}`);

    // Separate app configured with publicUrl: secure cookie + public invite url.
    const pubDir = mkdtempSync(join(tmpdir(), 'tf-api-test-pub-'));
    const pubApp = await buildApp({
      dbPath: ':memory:',
      dataDir: pubDir,
      publicUrl: 'https://tf.example.com/',
      sessionSecret: 'pub-secret',
    });
    try {
      const setup = await pubApp.inject({
        method: 'POST',
        url: '/api/v1/auth/setup',
        payload: { name: '张伟', username: 'zhangwei', password: 'taskfactory' },
      });
      expect(setup.statusCode).toBe(201);
      const setCookie = String(setup.headers['set-cookie']);
      expect(setCookie).toContain('tf_session=');
      expect(setCookie).toContain('HttpOnly');
      expect(setCookie).toContain('Secure');
      expect(setCookie).toContain('SameSite=Lax');
      const pubCookie = cookieFrom(setup);

      const pubInv = await pubApp.inject({
        method: 'POST',
        url: '/api/v1/invites',
        headers: { cookie: pubCookie, host: 'internal:3001' },
        payload: {},
      });
      expect(pubInv.statusCode).toBe(201);
      expect(pubInv.json().url).toBe(
        `https://tf.example.com/invite?code=${pubInv.json().invite.code}`,
      );

      // Public URL origin is allowed even when Host differs.
      const pubOriginWrite = await pubApp.inject({
        method: 'POST',
        url: '/api/v1/tasks',
        headers: { cookie: pubCookie, host: 'internal:3001', origin: 'https://tf.example.com' },
        payload: { title: '公网来源' },
      });
      expect(pubOriginWrite.statusCode).toBe(201);

      const pubEvilOrigin = await pubApp.inject({
        method: 'POST',
        url: '/api/v1/tasks',
        headers: { cookie: pubCookie, host: 'internal:3001', origin: 'https://evil.example.com' },
        payload: { title: '跨站来源' },
      });
      expect(pubEvilOrigin.statusCode).toBe(403);
      expect(pubEvilOrigin.json().error.code).toBe('CSRF_FORBIDDEN');
    } finally {
      await pubApp.close();
      rmSync(pubDir, { recursive: true, force: true });
    }
  });
});

describe('openapi docs', () => {
  it('requires login for /openapi.json and /docs, then serves spec and Swagger UI', async () => {
    const anonymousSpec = await app.inject({ method: 'GET', url: '/api/v1/openapi.json' });
    expect(anonymousSpec.statusCode).toBe(401);
    const anonymousDocs = await app.inject({ method: 'GET', url: '/api/v1/docs' });
    expect(anonymousDocs.statusCode).toBe(401);

    const { cookie } = await setupAdmin();
    const spec = await app.inject({
      method: 'GET',
      url: '/api/v1/openapi.json',
      headers: { cookie },
    });
    expect(spec.statusCode).toBe(200);
    const body = spec.json();
    expect(body.openapi).toBe('3.0.3');
    expect(Object.keys(body.paths).length).toBeGreaterThan(20);
    expect(body.components.securitySchemes.cookieAuth.name).toBe('tf_session');
    expect(body.components.securitySchemes.bearerAuth.scheme).toBe('bearer');
    expect(body.paths['/api/v1/tasks/{id}/leave']).toBeTruthy();
    expect(body.paths['/api/v1/tasks/{id}/attachments']).toBeTruthy();
    expect(body.paths['/api/v1/attachments/{id}']).toBeTruthy();
    expect(body.paths['/api/v1/auth/status']).toBeTruthy();

    const bearer = await createBearerToken(cookie);
    const specByBearer = await app.inject({
      method: 'GET',
      url: '/api/v1/openapi.json',
      headers: { authorization: `Bearer ${bearer}` },
    });
    expect(specByBearer.statusCode).toBe(200);
    expect(specByBearer.json().openapi).toBe('3.0.3');

    const docs = await app.inject({
      method: 'GET',
      url: '/api/v1/docs',
      headers: { cookie },
    });
    expect([200, 302]).toContain(docs.statusCode);
    if (docs.statusCode === 302) {
      const location = String(docs.headers.location);
      const followed = await app.inject({
        method: 'GET',
        url: location,
        headers: { cookie },
      });
      expect(followed.statusCode).toBe(200);
      expect(followed.body.toLowerCase()).toContain('swagger');
    } else {
      expect(docs.body.toLowerCase()).toContain('swagger');
    }
  });
});

describe('auth edge cases', () => {
  it('validates setup/profile/password inputs and protects admin-only user management', async () => {
    const shortSetup = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/setup',
      payload: { name: '张伟', username: 'zhangwei', password: 'short' },
    });
    expect(shortSetup.statusCode).toBe(400);
    expect(shortSetup.json().error.code).toBe('VALIDATION');

    const { cookie: adminCookie } = await setupAdmin();
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/users',
      headers: { cookie: adminCookie },
      payload: { name: '林晓', username: 'LinXiao', password: 'password123' },
    });
    expect(created.statusCode).toBe(201);
    const lin = created.json().user;
    expect(lin.username).toBe('linxiao');

    const duplicate = await app.inject({
      method: 'POST',
      url: '/api/v1/users',
      headers: { cookie: adminCookie },
      payload: { name: '重复', username: 'linxiao', password: 'password123' },
    });
    expect(duplicate.statusCode).toBe(409);
    expect(duplicate.json().error.code).toBe('USERNAME_TAKEN');

    const badUser = await app.inject({
      method: 'POST',
      url: '/api/v1/users',
      headers: { cookie: adminCookie },
      payload: { name: '太短', username: 'a', password: 'short' },
    });
    expect(badUser.statusCode).toBe(400);
    expect(badUser.json().error.code).toBe('VALIDATION');

    const selfDisable = await app.inject({
      method: 'PATCH',
      url: `/api/v1/users/${(await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { cookie: adminCookie } })).json().user.id}`,
      headers: { cookie: adminCookie },
      payload: { isActive: false },
    });
    expect(selfDisable.statusCode).toBe(409);
    expect(selfDisable.json().error.code).toBe('STATE_CONFLICT');

    const linCookie = await login('linxiao');
    const usersAsMember = await app.inject({
      method: 'GET',
      url: '/api/v1/users',
      headers: { cookie: linCookie },
    });
    expect(usersAsMember.statusCode).toBe(200);
    expect(usersAsMember.json().users.map((u: { username: string }) => u.username)).toEqual(
      expect.arrayContaining(['zhangwei', 'linxiao']),
    );

    const patchOwnByMember = await app.inject({
      method: 'PATCH',
      url: `/api/v1/users/${lin.id}`,
      headers: { cookie: linCookie },
      payload: { name: '越权' },
    });
    expect(patchOwnByMember.statusCode).toBe(403);
    const resetByMember = await app.inject({
      method: 'POST',
      url: `/api/v1/users/${lin.id}/reset-password`,
      headers: { cookie: linCookie },
    });
    expect(resetByMember.statusCode).toBe(403);

    const rename = await app.inject({
      method: 'PATCH',
      url: `/api/v1/users/${lin.id}`,
      headers: { cookie: adminCookie },
      payload: { name: '林晓（新）' },
    });
    expect(rename.statusCode).toBe(200);
    expect(rename.json().user.name).toBe('林晓（新）');

    const resetMissing = await app.inject({
      method: 'POST',
      url: '/api/v1/users/u-does-not-exist/reset-password',
      headers: { cookie: adminCookie },
    });
    expect(resetMissing.statusCode).toBe(404);

    const badProfile = await app.inject({
      method: 'PATCH',
      url: '/api/v1/auth/profile',
      headers: { cookie: linCookie },
      payload: { name: '   ' },
    });
    expect(badProfile.statusCode).toBe(400);
    expect(badProfile.json().error.code).toBe('VALIDATION');

    const badNewPassword = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/change-password',
      headers: { cookie: linCookie },
      payload: { currentPassword: 'password123', newPassword: 'short' },
    });
    expect(badNewPassword.statusCode).toBe(400);
    expect(badNewPassword.json().error.code).toBe('VALIDATION');

    const unknownUserLogin = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { username: 'nobody', password: 'password123' },
    });
    expect(unknownUserLogin.statusCode).toBe(401);
    expect(unknownUserLogin.json().error.code).toBe('INVALID_CREDENTIALS');
  });

  it('sets session cookie flags for plain HTTP without Secure', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/setup',
      payload: { name: '张伟', username: 'zhangwei', password: 'taskfactory' },
    });
    expect(res.statusCode).toBe(201);
    const setCookie = String(res.headers['set-cookie']);
    expect(setCookie).toContain('tf_session=');
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Lax');
    expect(setCookie).not.toContain('Secure');
  });

  it('validates invites, custom validity, expiry and duplicate usernames', async () => {
    // Expiry needs a file-backed database so the test can age the invite row.
    const dir = mkdtempSync(join(tmpdir(), 'tf-api-expiry-'));
    const dbPath = join(dir, 'test.db');
    const fileApp = await buildApp({ dbPath, dataDir: dir, sessionSecret: 'file-secret' });
    try {
      const setup = await fileApp.inject({
        method: 'POST',
        url: '/api/v1/auth/setup',
        payload: { name: '张伟', username: 'zhangwei', password: 'taskfactory' },
      });
      expect(setup.statusCode).toBe(201);
      const adminCookie = cookieFrom(setup);
      const inv = await fileApp.inject({
        method: 'POST',
        url: '/api/v1/invites',
        headers: { cookie: adminCookie },
        payload: { expiresInDays: 3 },
      });
      expect(inv.statusCode).toBe(201);
      const code = inv.json().invite.code as string;
      expect(Number.isNaN(Date.parse(inv.json().invite.expiresAt))).toBe(false);

      const sqlite = new Database(dbPath);
      sqlite.prepare('UPDATE invites SET expires_at = ? WHERE code = ?').run(
        new Date(Date.now() - 60_000).toISOString(),
        code,
      );
      sqlite.close();

      const check = await fileApp.inject({ method: 'GET', url: `/api/v1/invites/${code}` });
      expect(check.statusCode).toBe(400);
      expect(check.json().error.code).toBe('INVITE_EXPIRED');
      const expiredReg = await fileApp.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        payload: { code, name: '林晓', username: 'linxiao', password: 'password123' },
      });
      expect(expiredReg.statusCode).toBe(400);
      expect(expiredReg.json().error.code).toBe('INVITE_EXPIRED');
    } finally {
      await fileApp.close();
      rmSync(dir, { recursive: true, force: true });
    }

    const { cookie: adminCookie } = await setupAdmin();
    const badLow = await app.inject({
      method: 'POST',
      url: '/api/v1/invites',
      headers: { cookie: adminCookie },
      payload: { expiresInDays: 0 },
    });
    expect(badLow.statusCode).toBe(400);
    const badHigh = await app.inject({
      method: 'POST',
      url: '/api/v1/invites',
      headers: { cookie: adminCookie },
      payload: { expiresInDays: 91 },
    });
    expect(badHigh.statusCode).toBe(400);

    const defInv = await app.inject({
      method: 'POST',
      url: '/api/v1/invites',
      headers: { cookie: adminCookie },
      payload: {},
    });
    const defaultDeltaDays =
      (Date.parse(defInv.json().invite.expiresAt) - Date.now()) / (24 * 3600 * 1000);
    expect(defaultDeltaDays).toBeGreaterThan(6.9);
    expect(defaultDeltaDays).toBeLessThan(7.1);

    const custom = await app.inject({
      method: 'POST',
      url: '/api/v1/invites',
      headers: { cookie: adminCookie },
      payload: { expiresInDays: 30 },
    });
    expect(custom.statusCode).toBe(201);
    const customDeltaDays =
      (Date.parse(custom.json().invite.expiresAt) - Date.now()) / (24 * 3600 * 1000);
    expect(customDeltaDays).toBeGreaterThan(29.9);
    expect(customDeltaDays).toBeLessThan(30.1);
    const customCode = custom.json().invite.code as string;

    const listed = await app.inject({
      method: 'GET',
      url: '/api/v1/invites',
      headers: { cookie: adminCookie },
    });
    expect(listed.statusCode).toBe(200);
    expect(listed.json().invites.length).toBeGreaterThanOrEqual(2);

    const publicCheck = await app.inject({ method: 'GET', url: `/api/v1/invites/${customCode}` });
    expect(publicCheck.statusCode).toBe(200);
    expect(publicCheck.json().invite.code).toBe(customCode);
    const missingCheck = await app.inject({ method: 'GET', url: '/api/v1/invites/INV-NOPE' });
    expect(missingCheck.statusCode).toBe(404);

    const unknownReg = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: { code: 'INV-NOPE', name: '林晓', username: 'linxiao', password: 'password123' },
    });
    expect(unknownReg.statusCode).toBe(400);
    expect(unknownReg.json().error.code).toBe('INVALID_INVITE');

    // Register once, then the invite is consumed.
    const first = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: { code: customCode, name: '林晓', username: 'linxiao', password: 'password123' },
    });
    expect(first.statusCode).toBe(201);
    const afterUse = await app.inject({ method: 'GET', url: `/api/v1/invites/${customCode}` });
    expect(afterUse.statusCode).toBe(400);
    expect(afterUse.json().error.code).toBe('INVITE_USED');

    const memberCookie = cookieFrom(first);
    const nonAdminList = await app.inject({
      method: 'GET',
      url: '/api/v1/invites',
      headers: { cookie: memberCookie },
    });
    expect(nonAdminList.statusCode).toBe(403);

    // Duplicate username rollback: invite must stay usable after USERNAME_TAKEN.
    const fresh = await app.inject({
      method: 'POST',
      url: '/api/v1/invites',
      headers: { cookie: adminCookie },
      payload: {},
    });
    const freshCode = fresh.json().invite.code as string;
    const taken = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: { code: freshCode, name: '重复', username: 'linxiao', password: 'password123' },
    });
    expect(taken.statusCode).toBe(409);
    expect(taken.json().error.code).toBe('USERNAME_TAKEN');
    const stillValid = await app.inject({ method: 'GET', url: `/api/v1/invites/${freshCode}` });
    expect(stillValid.statusCode).toBe(200);
    const retry = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: { code: freshCode, name: '陈默', username: 'chenmo', password: 'password123' },
    });
    expect(retry.statusCode).toBe(201);
  });
});

describe('tokens ownership & audit details', () => {
  it('tracks lastUsedAt, scopes token lists and lets admin revoke any token', async () => {
    const { cookie: adminCookie } = await setupAdmin();
    const lin = await createMember(adminCookie, '林晓', 'linxiao');
    const linCookie = await login('linxiao');

    const adminTokenRes = await app.inject({
      method: 'POST',
      url: '/api/v1/tokens',
      headers: { cookie: adminCookie },
      payload: { name: 'Admin CLI' },
    });
    expect(adminTokenRes.statusCode).toBe(201);
    const adminTokenId = adminTokenRes.json().token.id as string;
    const linCreated = await app.inject({
      method: 'POST',
      url: '/api/v1/tokens',
      headers: { cookie: linCookie },
      payload: { name: '林晓 CLI' },
    });
    expect(linCreated.statusCode).toBe(201);
    const linToken = linCreated.json().token;
    const linPlain = linCreated.json().plainText as string;
    expect(linToken.lastUsedAt).toBeNull();

    const linList = await app.inject({
      method: 'GET',
      url: '/api/v1/tokens',
      headers: { cookie: linCookie },
    });
    expect(linList.statusCode).toBe(200);
    expect(linList.json().tokens).toHaveLength(1);
    expect(linList.json().tokens[0].name).toBe('林晓 CLI');
    expect(linList.json().tokens[0].tokenHash).toBeUndefined();

    // Member cannot revoke another user's token.
    const forbiddenRevoke = await app.inject({
      method: 'DELETE',
      url: `/api/v1/tokens/${adminTokenId}`,
      headers: { cookie: linCookie },
    });
    expect(forbiddenRevoke.statusCode).toBe(403);
    // Admin can revoke a member's token.
    const adminRevoke = await app.inject({
      method: 'DELETE',
      url: `/api/v1/tokens/${linToken.id}`,
      headers: { cookie: adminCookie },
    });
    expect(adminRevoke.statusCode).toBe(204);
    const afterRevoke = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${linPlain}` },
    });
    expect(afterRevoke.statusCode).toBe(401);
    const invalidBearer = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: 'Bearer tf_live_not-a-real-token' },
    });
    expect(invalidBearer.statusCode).toBe(401);
    // Malformed Authorization header is treated as anonymous.
    const malformedBearer = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: 'Bearer ' },
    });
    expect(malformedBearer.statusCode).toBe(401);

    // Fresh token records lastUsedAt after bearer use.
    const second = await app.inject({
      method: 'POST',
      url: '/api/v1/tokens',
      headers: { cookie: linCookie },
      payload: { name: '林晓 MCP' },
    });
    const secondPlain = second.json().plainText as string;
    const secondId = second.json().token.id as string;
    const used = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${secondPlain}` },
    });
    expect(used.statusCode).toBe(200);
    const linListAfter = await app.inject({
      method: 'GET',
      url: '/api/v1/tokens',
      headers: { cookie: linCookie },
    });
    const usedRow = linListAfter
      .json()
      .tokens.find((t: { id: string }) => t.id === secondId);
    expect(usedRow.lastUsedAt).toBeTruthy();
    const audit = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/tokens',
      headers: { cookie: adminCookie },
    });
    const auditRow = audit.json().tokens.find((t: { id: string }) => t.id === secondId);
    expect(auditRow.userId).toBe(lin.id);
    expect(auditRow.lastUsedAt).toBeTruthy();
    expect(auditRow.tokenHash).toBeUndefined();
    expect(audit.json().tokens.some((t: { userId: string }) => t.userId === lin.id)).toBe(true);

    // Disabling the owner invalidates existing bearer tokens.
    await app.inject({
      method: 'PATCH',
      url: `/api/v1/users/${lin.id}`,
      headers: { cookie: adminCookie },
      payload: { isActive: false },
    });
    const disabledUse = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${secondPlain}` },
    });
    expect(disabledUse.statusCode).toBe(401);
  });
});

describe('task editing, listing and ownership', () => {
  it('updates fields, replaces tags and repos, and validates patch input', async () => {
    const adminCookie = (await setupAdmin()).cookie;
    await createMember(adminCookie, '林晓', 'linxiao');
    await createMember(adminCookie, '陈默', 'chenmo');
    const linCookie = await login('linxiao');
    const chenCookie = await login('chenmo');

    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/tasks',
      headers: { cookie: linCookie },
      payload: {
        title: '原始标题',
        description: '原始描述',
        priority: 'high',
        dueDate: '2026-02-01',
        tags: ['旧标签', '共同'],
        repos: [{ name: 'repo-a', url: 'https://github.com/acme/repo-a' }],
      },
    });
    const id = created.json().task.id as string;

    const patch = await app.inject({
      method: 'PATCH',
      url: `/api/v1/tasks/${id}`,
      headers: { cookie: linCookie },
      payload: {
        title: '新标题',
        description: '新描述',
        techSolution: '## 方案\n采用队列',
        priority: 'low',
        dueDate: '2026-03-15',
        tags: ['新标签'],
        repos: [{ name: 'repo-b', url: 'https://github.com/acme/repo-b' }],
      },
    });
    expect(patch.statusCode).toBe(200);
    const task = patch.json().task;
    expect(task.title).toBe('新标题');
    expect(task.description).toBe('新描述');
    expect(task.techSolution).toContain('采用队列');
    expect(task.priority).toBe('low');
    expect(task.dueDate).toBe('2026-03-15');
    expect(task.tags).toEqual(['新标签']);
    expect(task.repos.map((r: { name: string }) => r.name)).toEqual(['repo-b']);
    expect(task.repos[0].url).toBe('https://github.com/acme/repo-b');

    // Admin can edit any task and clear list fields.
    const cleared = await app.inject({
      method: 'PATCH',
      url: `/api/v1/tasks/${id}`,
      headers: { cookie: adminCookie },
      payload: { tags: [], repos: [], dueDate: null },
    });
    expect(cleared.statusCode).toBe(200);
    expect(cleared.json().task.tags).toEqual([]);
    expect(cleared.json().task.repos).toEqual([]);
    expect(cleared.json().task.dueDate).toBeNull();

    const invalidUrl = await app.inject({
      method: 'PATCH',
      url: `/api/v1/tasks/${id}`,
      headers: { cookie: linCookie },
      payload: { repos: [{ name: 'bad', url: 'not-a-url' }] },
    });
    expect(invalidUrl.statusCode).toBe(400);
    expect(invalidUrl.json().error.code).toBe('VALIDATION');
    expect(cleared.json().task.repos).toEqual([]);

    const outsiderPatch = await app.inject({
      method: 'PATCH',
      url: `/api/v1/tasks/${id}`,
      headers: { cookie: chenCookie },
      payload: { title: '无权修改' },
    });
    expect(outsiderPatch.statusCode).toBe(403);

    const missingPatch = await app.inject({
      method: 'PATCH',
      url: '/api/v1/tasks/TF-999',
      headers: { cookie: linCookie },
      payload: { title: '不存在' },
    });
    expect(missingPatch.statusCode).toBe(404);
    const missingGet = await app.inject({
      method: 'GET',
      url: '/api/v1/tasks/TF-999',
      headers: { cookie: linCookie },
    });
    expect(missingGet.statusCode).toBe(404);
    expect(missingGet.json().error.code).toBe('NOT_FOUND');
  });

  it('filters by status, q, owner name and hides cancelled/archived by default', async () => {
    const adminCookie = (await setupAdmin()).cookie;
    await createMember(adminCookie, '林晓', 'linxiao');
    const chen = await createMember(adminCookie, '陈默', 'chenmo');
    const linCookie = await login('linxiao');
    const chenCookie = await login('chenmo');

    const openTask = await createTaskAs(linCookie, '待认领任务');
    const formingTask = await createTaskAs(linCookie, '组队任务');
    await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${formingTask}/claim`,
      headers: { cookie: chenCookie },
      payload: {},
    });
    const progressTask = await createTaskAs(linCookie, '进行中任务');
    await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${progressTask}/claim`,
      headers: { cookie: chenCookie },
      payload: {},
    });
    await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${progressTask}/status`,
      headers: { cookie: chenCookie },
      payload: { status: 'in_progress' },
    });
    const cancelledTask = await createTaskAs(linCookie, '取消任务');
    await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${cancelledTask}/cancel`,
      headers: { cookie: linCookie },
    });
    const doneTask = await createTaskAs(linCookie, '完成任务');
    await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${doneTask}/claim`,
      headers: { cookie: chenCookie },
      payload: {},
    });
    for (const status of ['in_progress', 'in_review']) {
      await app.inject({
        method: 'POST',
        url: `/api/v1/tasks/${doneTask}/status`,
        headers: { cookie: chenCookie },
        payload: { status },
      });
    }
    await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${doneTask}/status`,
      headers: { cookie: linCookie },
      payload: { status: 'done' },
    });
    const archivedDone = await createTaskAs(linCookie, '已归档完成');
    await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${archivedDone}/claim`,
      headers: { cookie: chenCookie },
      payload: {},
    });
    for (const status of ['in_progress', 'in_review']) {
      await app.inject({
        method: 'POST',
        url: `/api/v1/tasks/${archivedDone}/status`,
        headers: { cookie: chenCookie },
        payload: { status },
      });
    }
    await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${archivedDone}/status`,
      headers: { cookie: linCookie },
      payload: { status: 'done' },
    });
    const archiveRes = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${archivedDone}/archive`,
      headers: { cookie: chenCookie },
    });
    expect(archiveRes.statusCode).toBe(200);

    const idsOf = (res: LightMyRequestResponse) =>
      res.json().tasks.map((t: { id: string }) => t.id).sort();

    const defaults = await app.inject({
      method: 'GET',
      url: '/api/v1/tasks',
      headers: { cookie: adminCookie },
    });
    expect(idsOf(defaults)).toEqual([openTask, formingTask, progressTask, doneTask].sort());
    expect(defaults.json().tasks.some((t: { archivedAt: string | null }) => t.archivedAt)).toBe(
      false,
    );

    const byStatus = await app.inject({
      method: 'GET',
      url: '/api/v1/tasks?status=in_progress',
      headers: { cookie: adminCookie },
    });
    expect(idsOf(byStatus)).toEqual([progressTask]);

    const byStatusDone = await app.inject({
      method: 'GET',
      url: '/api/v1/tasks?status=done',
      headers: { cookie: adminCookie },
    });
    expect(idsOf(byStatusDone)).toEqual([doneTask]);

    const cancelledDefault = await app.inject({
      method: 'GET',
      url: '/api/v1/tasks?status=cancelled',
      headers: { cookie: adminCookie },
    });
    expect(idsOf(cancelledDefault)).toEqual([]);
    const cancelledIncluded = await app.inject({
      method: 'GET',
      url: '/api/v1/tasks?status=cancelled&includeArchived=1',
      headers: { cookie: adminCookie },
    });
    expect(idsOf(cancelledIncluded)).toEqual([cancelledTask]);

    const includeTrue = await app.inject({
      method: 'GET',
      url: '/api/v1/tasks?includeArchived=true',
      headers: { cookie: adminCookie },
    });
    expect(idsOf(includeTrue)).toEqual(
      [openTask, formingTask, progressTask, cancelledTask, doneTask, archivedDone].sort(),
    );

    const byQ = await app.inject({
      method: 'GET',
      url: `/api/v1/tasks?q=${encodeURIComponent('TF-103')}`,
      headers: { cookie: adminCookie },
    });
    expect(idsOf(byQ)).toEqual([progressTask]);

    // Search matches owner name.
    const byOwnerName = await app.inject({
      method: 'GET',
      url: `/api/v1/tasks?q=${encodeURIComponent('陈默')}`,
      headers: { cookie: adminCookie },
    });
    expect(idsOf(byOwnerName)).toEqual([formingTask, progressTask, doneTask].sort());

    // ownerId filter: owner tasks only.
    const byOwnerId = await app.inject({
      method: 'GET',
      url: `/api/v1/tasks?ownerId=u-not-found`,
      headers: { cookie: adminCookie },
    });
    expect(idsOf(byOwnerId)).toEqual([]);
    const ownerFiltered = await app.inject({
      method: 'GET',
      url: `/api/v1/tasks?ownerId=${chen.id}`,
      headers: { cookie: adminCookie },
    });
    expect(idsOf(ownerFiltered)).toEqual([formingTask, progressTask, doneTask].sort());
  });

  it('assigns owner from open, reopens on null and rejects finished tasks', async () => {
    const adminCookie = (await setupAdmin()).cookie;
    const lin = await createMember(adminCookie, '林晓', 'linxiao');
    const chen = await createMember(adminCookie, '陈默', 'chenmo');
    const su = await createMember(adminCookie, '苏珊', 'sushan');
    const wang = await createMember(adminCookie, '王浩', 'wanghao');
    const linCookie = await login('linxiao');
    await login('chenmo');
    const suCookie = await login('sushan');

    const taskId = await createTaskAs(linCookie, '指派 Owner');
    const assigned = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/owner`,
      headers: { cookie: adminCookie },
      payload: { ownerId: su.id },
    });
    expect(assigned.statusCode).toBe(200);
    expect(assigned.json().task.status).toBe('forming');
    expect(assigned.json().task.ownerId).toBe(su.id);

    const changed = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/owner`,
      headers: { cookie: adminCookie },
      payload: { ownerId: chen.id },
    });
    expect(changed.statusCode).toBe(200);
    expect(changed.json().task.ownerId).toBe(chen.id);
    expect(changed.json().task.status).toBe('forming');

    const entries = await app.inject({
      method: 'GET',
      url: `/api/v1/tasks/${taskId}/entries`,
      headers: { cookie: linCookie },
    });
    const systemContents = entries
      .json()
      .entries.filter((e: { type: string }) => e.type === 'system')
      .map((e: { content: string }) => e.content);
    expect(systemContents.some((c: string) => c.includes('指派 苏珊 为 Owner'))).toBe(true);
    expect(systemContents.some((c: string) => c.includes('Owner 从 苏珊 变更为 陈默'))).toBe(true);

    const reopened = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/owner`,
      headers: { cookie: adminCookie },
      payload: { ownerId: null },
    });
    expect(reopened.statusCode).toBe(200);
    expect(reopened.json().task.ownerId).toBeNull();
    expect(reopened.json().task.status).toBe('open');

    const missingOwner = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/owner`,
      headers: { cookie: adminCookie },
      payload: { ownerId: 'u-missing' },
    });
    expect(missingOwner.statusCode).toBe(404);

    await app.inject({
      method: 'PATCH',
      url: `/api/v1/users/${wang.id}`,
      headers: { cookie: adminCookie },
      payload: { isActive: false },
    });
    const inactiveOwner = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/owner`,
      headers: { cookie: adminCookie },
      payload: { ownerId: wang.id },
    });
    expect(inactiveOwner.statusCode).toBe(404);

    // Reassigning an already-open task to same owner is a no-op; assigning is still allowed.
    const reassign = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/owner`,
      headers: { cookie: adminCookie },
      payload: { ownerId: su.id },
    });
    expect(reassign.statusCode).toBe(200);
    const sameAgain = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/owner`,
      headers: { cookie: adminCookie },
      payload: { ownerId: su.id },
    });
    expect(sameAgain.statusCode).toBe(200);
    expect(sameAgain.json().task.ownerId).toBe(su.id);

    // Cancelled tasks cannot change owner.
    const cancel = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/cancel`,
      headers: { cookie: suCookie },
    });
    expect(cancel.statusCode).toBe(200);
    const onCancelled = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/owner`,
      headers: { cookie: adminCookie },
      payload: { ownerId: chen.id },
    });
    expect(onCancelled.statusCode).toBe(409);
    expect(onCancelled.json().error.code).toBe('STATE_CONFLICT');
  });

  it('adds, edits and removes members with role checks and audit entries', async () => {
    const adminCookie = (await setupAdmin()).cookie;
    const lin = await createMember(adminCookie, '林晓', 'linxiao');
    const chen = await createMember(adminCookie, '陈默', 'chenmo');
    const su = await createMember(adminCookie, '苏珊', 'sushan');
    const wang = await createMember(adminCookie, '王浩', 'wanghao');
    const linCookie = await login('linxiao');
    const chenCookie = await login('chenmo');
    const suCookie = await login('sushan');
    const wangCookie = await login('wanghao');
    const inactive = await createMember(adminCookie, '停用成员', 'inactive');
    await app.inject({
      method: 'PATCH',
      url: `/api/v1/users/${inactive.id}`,
      headers: { cookie: adminCookie },
      payload: { isActive: false },
    });

    const taskId = await createTaskAs(linCookie, '成员管理');
    await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/claim`,
      headers: { cookie: chenCookie },
      payload: {},
    });

    const added = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/members`,
      headers: { cookie: chenCookie },
      payload: { userId: su.id, responsibility: '前端实现' },
    });
    expect(added.statusCode).toBe(200);
    expect(added.json().task.members).toEqual([
      { userId: su.id, responsibility: '前端实现' },
    ]);

    const duplicate = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/members`,
      headers: { cookie: chenCookie },
      payload: { userId: su.id, responsibility: '重复' },
    });
    expect(duplicate.statusCode).toBe(409);

    const adminAdd = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/members`,
      headers: { cookie: adminCookie },
      payload: { userId: wang.id, responsibility: '测试' },
    });
    expect(adminAdd.statusCode).toBe(200);
    expect(adminAdd.json().task.members).toHaveLength(2);

    const memberAdd = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/members`,
      headers: { cookie: suCookie },
      payload: { userId: wang.id, responsibility: '越权' },
    });
    expect(memberAdd.statusCode).toBe(403);
    // The initiator is not allowed to manage team members either.
    const initiatorAdd = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/members`,
      headers: { cookie: linCookie },
      payload: { userId: wang.id, responsibility: '越权' },
    });
    expect(initiatorAdd.statusCode).toBe(403);
    const initiatorEdit = await app.inject({
      method: 'PATCH',
      url: `/api/v1/tasks/${taskId}/members/${su.id}`,
      headers: { cookie: linCookie },
      payload: { responsibility: '越权' },
    });
    expect(initiatorEdit.statusCode).toBe(403);
    const initiatorRemove = await app.inject({
      method: 'DELETE',
      url: `/api/v1/tasks/${taskId}/members/${wang.id}`,
      headers: { cookie: linCookie },
    });
    expect(initiatorRemove.statusCode).toBe(403);

    const missingAdd = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/members`,
      headers: { cookie: chenCookie },
      payload: { userId: 'u-missing', responsibility: 'x' },
    });
    expect(missingAdd.statusCode).toBe(404);
    const inactiveAdd = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/members`,
      headers: { cookie: chenCookie },
      payload: { userId: inactive.id, responsibility: 'x' },
    });
    expect(inactiveAdd.statusCode).toBe(404);

    const edited = await app.inject({
      method: 'PATCH',
      url: `/api/v1/tasks/${taskId}/members/${su.id}`,
      headers: { cookie: chenCookie },
      payload: { responsibility: '前端实现与联调' },
    });
    expect(edited.statusCode).toBe(200);
    expect(edited.json().task.members.find((m: { userId: string }) => m.userId === su.id)).toEqual({
      userId: su.id,
      responsibility: '前端实现与联调',
    });
    const memberEdit = await app.inject({
      method: 'PATCH',
      url: `/api/v1/tasks/${taskId}/members/${su.id}`,
      headers: { cookie: suCookie },
      payload: { responsibility: '自改' },
    });
    expect(memberEdit.statusCode).toBe(403);
    const missingEdit = await app.inject({
      method: 'PATCH',
      url: `/api/v1/tasks/${taskId}/members/${lin.id}`,
      headers: { cookie: chenCookie },
      payload: { responsibility: 'x' },
    });
    expect(missingEdit.statusCode).toBe(404);
    const badEdit = await app.inject({
      method: 'PATCH',
      url: `/api/v1/tasks/${taskId}/members/${su.id}`,
      headers: { cookie: chenCookie },
      payload: {},
    });
    expect(badEdit.statusCode).toBe(400);

    const memberRemove = await app.inject({
      method: 'DELETE',
      url: `/api/v1/tasks/${taskId}/members/${su.id}`,
      headers: { cookie: suCookie },
    });
    expect(memberRemove.statusCode).toBe(403);
    const missingRemove = await app.inject({
      method: 'DELETE',
      url: `/api/v1/tasks/${taskId}/members/${lin.id}`,
      headers: { cookie: chenCookie },
    });
    expect(missingRemove.statusCode).toBe(404);

    const removed = await app.inject({
      method: 'DELETE',
      url: `/api/v1/tasks/${taskId}/members/${su.id}`,
      headers: { cookie: chenCookie },
    });
    expect(removed.statusCode).toBe(200);
    expect(removed.json().task.members.map((m: { userId: string }) => m.userId)).toEqual([wang.id]);
    const leaveAfterRemove = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/leave`,
      headers: { cookie: suCookie },
    });
    expect(leaveAfterRemove.statusCode).toBe(403);

    const adminRemove = await app.inject({
      method: 'DELETE',
      url: `/api/v1/tasks/${taskId}/members/${wang.id}`,
      headers: { cookie: adminCookie },
    });
    expect(adminRemove.statusCode).toBe(200);
    expect(adminRemove.json().task.members).toEqual([]);

    const entries = await app.inject({
      method: 'GET',
      url: `/api/v1/tasks/${taskId}/entries`,
      headers: { cookie: linCookie },
    });
    const contents = entries
      .json()
      .entries.filter((e: { type: string }) => e.type === 'system')
      .map((e: { content: string }) => e.content);
    expect(contents.some((c: string) => c.includes('将 苏珊 添加为协作 Member'))).toBe(true);
    expect(contents.some((c: string) => c.includes('将 苏珊 移出协作 Member'))).toBe(true);
    expect(contents.some((c: string) => c.includes('将 王浩 移出协作 Member'))).toBe(true);
  });
});

describe('status transition, cancel and archive rules', () => {
  async function setupTeam() {
    const admin = await setupAdmin();
    const lin = await createMember(admin.cookie, '林晓', 'linxiao');
    const chen = await createMember(admin.cookie, '陈默', 'chenmo');
    const su = await createMember(admin.cookie, '苏珊', 'sushan');
    const wang = await createMember(admin.cookie, '王浩', 'wanghao');
    return {
      admin,
      lin,
      chen,
      su,
      wang,
      adminCookie: admin.cookie,
      linCookie: await login('linxiao'),
      chenCookie: await login('chenmo'),
      suCookie: await login('sushan'),
      wangCookie: await login('wanghao'),
    };
  }

  it('enforces allowed and forbidden moves for every role', async () => {
    const { adminCookie, lin, linCookie, chenCookie, suCookie, wangCookie } = await setupTeam();
    const taskId = await createTaskAs(linCookie, '状态权限矩阵');
    const claim = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/claim`,
      headers: { cookie: chenCookie },
      payload: {},
    });
    expect(claim.json().task.status).toBe('forming');

    // forming → in_progress: only Owner/Admin.
    for (const cookie of [linCookie, suCookie, wangCookie]) {
      const denied = await app.inject({
        method: 'POST',
        url: `/api/v1/tasks/${taskId}/status`,
        headers: { cookie },
        payload: { status: 'in_progress' },
      });
      expect(denied.statusCode).toBe(403);
      expect(denied.json().error.code).toBe('FORBIDDEN');
    }
    let detail = await app.inject({
      method: 'GET',
      url: `/api/v1/tasks/${taskId}`,
      headers: { cookie: adminCookie },
    });
    expect(detail.json().task.status).toBe('forming');

    const start = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/status`,
      headers: { cookie: chenCookie },
      payload: { status: 'in_progress' },
    });
    expect(start.statusCode).toBe(200);
    expect(start.json().task.status).toBe('in_progress');

    // in_progress → forming: only Owner/Admin (initiator cannot move status).
    for (const cookie of [linCookie, suCookie, wangCookie]) {
      const denied = await app.inject({
        method: 'POST',
        url: `/api/v1/tasks/${taskId}/status`,
        headers: { cookie },
        payload: { status: 'forming' },
      });
      expect(denied.statusCode).toBe(403);
      expect(denied.json().error.code).toBe('FORBIDDEN');
    }
    const back = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/status`,
      headers: { cookie: chenCookie },
      payload: { status: 'forming' },
    });
    expect(back.statusCode).toBe(200);
    expect(back.json().task.status).toBe('forming');
    await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/status`,
      headers: { cookie: chenCookie },
      payload: { status: 'in_progress' },
    });

    // in_progress → in_review: only Owner/Admin.
    for (const cookie of [linCookie, suCookie, wangCookie]) {
      const denied = await app.inject({
        method: 'POST',
        url: `/api/v1/tasks/${taskId}/status`,
        headers: { cookie },
        payload: { status: 'in_review' },
      });
      expect(denied.statusCode).toBe(403);
      expect(denied.json().error.code).toBe('FORBIDDEN');
    }
    const submit = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/status`,
      headers: { cookie: chenCookie },
      payload: { status: 'in_review' },
    });
    expect(submit.statusCode).toBe(200);
    expect(submit.json().task.status).toBe('in_review');

    // in_review: owner, member and outsider cannot accept or reject.
    for (const cookie of [chenCookie, suCookie, wangCookie]) {
      for (const target of ['done', 'in_progress']) {
        const denied = await app.inject({
          method: 'POST',
          url: `/api/v1/tasks/${taskId}/status`,
          headers: { cookie },
          payload: { status: target },
        });
        expect(denied.statusCode).toBe(403);
        expect(denied.json().error.code).toBe('FORBIDDEN');
      }
    }
    const initiatorReject = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/status`,
      headers: { cookie: linCookie },
      payload: { status: 'in_progress' },
    });
    expect(initiatorReject.statusCode).toBe(200);
    await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/status`,
      headers: { cookie: chenCookie },
      payload: { status: 'in_review' },
    });
    const initiatorAccept = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/status`,
      headers: { cookie: linCookie },
      payload: { status: 'done' },
    });
    expect(initiatorAccept.statusCode).toBe(200);
    expect(initiatorAccept.json().task.status).toBe('done');

    // Terminal done/cancelled states reject every status move.
    for (const target of ['forming', 'in_progress', 'in_review', 'done']) {
      const terminal = await app.inject({
        method: 'POST',
        url: `/api/v1/tasks/${taskId}/status`,
        headers: { cookie: adminCookie },
        payload: { status: target },
      });
      expect(terminal.statusCode).toBe(409);
      expect(terminal.json().error.code).toBe('STATE_CONFLICT');
    }
    const cancelDone = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/cancel`,
      headers: { cookie: adminCookie },
    });
    expect(cancelDone.statusCode).toBe(409);

    // Invalid body, unknown task, claiming non-open and archived moves.
    const invalidBody = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/status`,
      headers: { cookie: adminCookie },
      payload: { status: 'archived' },
    });
    expect(invalidBody.statusCode).toBe(400);
    expect(invalidBody.json().error.code).toBe('VALIDATION');

    const missing = await app.inject({
      method: 'POST',
      url: '/api/v1/tasks/TF-999/status',
      headers: { cookie: adminCookie },
      payload: { status: 'in_progress' },
    });
    expect(missing.statusCode).toBe(404);
    const missingClaim = await app.inject({
      method: 'POST',
      url: '/api/v1/tasks/TF-999/claim',
      headers: { cookie: linCookie },
      payload: {},
    });
    expect(missingClaim.statusCode).toBe(404);

    const cancelledTask = await createTaskAs(linCookie, '取消后不可流转');
    await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${cancelledTask}/claim`,
      headers: { cookie: chenCookie },
      payload: {},
    });
    const claimNonOpen = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${cancelledTask}/claim`,
      headers: { cookie: linCookie },
      payload: {},
    });
    expect(claimNonOpen.statusCode).toBe(409);
    await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${cancelledTask}/cancel`,
      headers: { cookie: linCookie },
    });
    const cancelledMove = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${cancelledTask}/status`,
      headers: { cookie: adminCookie },
      payload: { status: 'in_progress' },
    });
    expect(cancelledMove.statusCode).toBe(409);
    expect(cancelledMove.json().error.code).toBe('STATE_CONFLICT');

    const archivedTask = await createTaskAs(linCookie, '归档后不可流转');
    await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${archivedTask}/claim`,
      headers: { cookie: chenCookie },
      payload: {},
    });
    for (const status of ['in_progress', 'in_review']) {
      await app.inject({
        method: 'POST',
        url: `/api/v1/tasks/${archivedTask}/status`,
        headers: { cookie: chenCookie },
        payload: { status },
      });
    }
    await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${archivedTask}/status`,
      headers: { cookie: linCookie },
      payload: { status: 'done' },
    });
    const archived = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${archivedTask}/archive`,
      headers: { cookie: linCookie },
    });
    expect(archived.statusCode).toBe(200);
    const archivedMove = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${archivedTask}/status`,
      headers: { cookie: adminCookie },
      payload: { status: 'in_progress' },
    });
    expect(archivedMove.statusCode).toBe(409);
    expect(archivedMove.json().error.code).toBe('STATE_CONFLICT');

    // Admin moves forming → in_progress → in_review → done on a fresh task.
    const adminTask = await createTaskAs(linCookie, 'Admin 流转');
    await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${adminTask}/claim`,
      headers: { cookie: chenCookie },
      payload: {},
    });
    for (const status of ['in_progress', 'in_review', 'done']) {
      const moved = await app.inject({
        method: 'POST',
        url: `/api/v1/tasks/${adminTask}/status`,
        headers: { cookie: adminCookie },
        payload: { status },
      });
      expect(moved.statusCode).toBe(200);
      expect(moved.json().task.status).toBe(status);
    }
  });

  it('enforces cancel/archive permissions and writes audit entries', async () => {
    const { adminCookie, linCookie, chenCookie, suCookie, wangCookie } = await setupTeam();
    const taskId = await createTaskAs(linCookie, '取消权限');
    await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/claim`,
      headers: { cookie: chenCookie },
      payload: {},
    });
    await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/status`,
      headers: { cookie: chenCookie },
      payload: { status: 'in_progress' },
    });

    for (const cookie of [suCookie, wangCookie]) {
      const denied = await app.inject({
        method: 'POST',
        url: `/api/v1/tasks/${taskId}/cancel`,
        headers: { cookie },
      });
      expect(denied.statusCode).toBe(403);
    }
    for (const cookie of [linCookie, chenCookie, adminCookie]) {
      const early = await app.inject({
        method: 'POST',
        url: `/api/v1/tasks/${taskId}/archive`,
        headers: { cookie },
      });
      expect(early.statusCode).toBe(409);
    }
    const cancelled = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/cancel`,
      headers: { cookie: linCookie },
    });
    expect(cancelled.statusCode).toBe(200);
    expect(cancelled.json().task.status).toBe('cancelled');
    const cancelAgain = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/cancel`,
      headers: { cookie: chenCookie },
    });
    expect(cancelAgain.statusCode).toBe(409);

    for (const cookie of [suCookie, wangCookie]) {
      const denied = await app.inject({
        method: 'POST',
        url: `/api/v1/tasks/${taskId}/archive`,
        headers: { cookie },
      });
      expect(denied.statusCode).toBe(403);
    }
    const archived = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/archive`,
      headers: { cookie: adminCookie },
    });
    expect(archived.statusCode).toBe(200);
    expect(archived.json().task.archivedAt).toBeTruthy();
    const cancelArchived = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/cancel`,
      headers: { cookie: adminCookie },
    });
    expect(cancelArchived.statusCode).toBe(409);

    const entries = await app.inject({
      method: 'GET',
      url: `/api/v1/tasks/${taskId}/entries`,
      headers: { cookie: adminCookie },
    });
    const system = entries
      .json()
      .entries.filter((e: { type: string }) => e.type === 'system')
      .map((e: { content: string }) => e.content);
    expect(system.some((c: string) => c.includes('取消了 Task'))).toBe(true);
    expect(system.some((c: string) => c.includes('归档了 Task'))).toBe(true);

    const missingArchive = await app.inject({
      method: 'POST',
      url: '/api/v1/tasks/TF-999/archive',
      headers: { cookie: adminCookie },
    });
    expect(missingArchive.statusCode).toBe(404);
  });

  it('blocks/unblocks with permission checks, idempotency guards and system events', async () => {
    const { adminCookie, lin, su, linCookie, chenCookie, suCookie, wangCookie } =
      await setupTeam();
    const taskId = await createTaskAs(linCookie, '阻塞规则');
    await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/claim`,
      headers: { cookie: chenCookie },
      payload: {},
    });
    await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/members`,
      headers: { cookie: chenCookie },
      payload: { userId: su.id, responsibility: '测试' },
    });
    expect(lin.id).toBeTruthy();

    const progress = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/entries`,
      headers: { cookie: chenCookie },
      payload: { type: 'progress', content: '正常运行' },
    });
    expect(progress.statusCode).toBe(201);
    let detail = await app.inject({
      method: 'GET',
      url: `/api/v1/tasks/${taskId}`,
      headers: { cookie: adminCookie },
    });
    expect(detail.json().task.blocked).toBe(false);

    const unblockWhenClear = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/unblock`,
      headers: { cookie: linCookie },
    });
    expect(unblockWhenClear.statusCode).toBe(409);
    expect(unblockWhenClear.json().error.code).toBe('STATE_CONFLICT');

    const outsiderBlock = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/entries`,
      headers: { cookie: wangCookie },
      payload: { type: 'block', content: '越权阻塞' },
    });
    expect(outsiderBlock.statusCode).toBe(403);

    const blockedByMember = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/entries`,
      headers: { cookie: suCookie },
      payload: { type: 'block', content: '等待接口联调' },
    });
    expect(blockedByMember.statusCode).toBe(201);
    detail = await app.inject({
      method: 'GET',
      url: `/api/v1/tasks/${taskId}`,
      headers: { cookie: adminCookie },
    });
    expect(detail.json().task.blocked).toBe(true);
    expect(detail.json().task.blockedReason).toBe('等待接口联调');

    for (const cookie of [suCookie, wangCookie]) {
      const denied = await app.inject({
        method: 'POST',
        url: `/api/v1/tasks/${taskId}/unblock`,
        headers: { cookie },
      });
      expect(denied.statusCode).toBe(403);
    }
    const unblocked = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/unblock`,
      headers: { cookie: linCookie },
    });
    expect(unblocked.statusCode).toBe(200);
    expect(unblocked.json().task.blocked).toBe(false);
    expect(unblocked.json().task.blockedReason).toBe('');
    const repeated = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/unblock`,
      headers: { cookie: chenCookie },
    });
    expect(repeated.statusCode).toBe(409);
    expect(repeated.json().error.code).toBe('STATE_CONFLICT');

    const milestone = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/entries`,
      headers: { cookie: chenCookie },
      payload: { type: 'milestone', content: '里程碑达成' },
    });
    expect(milestone.statusCode).toBe(201);
    detail = await app.inject({
      method: 'GET',
      url: `/api/v1/tasks/${taskId}`,
      headers: { cookie: adminCookie },
    });
    expect(detail.json().task.blocked).toBe(false);

    // Admin can unblock as well.
    await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/entries`,
      headers: { cookie: chenCookie },
      payload: { type: 'block', content: '第二次阻塞' },
    });
    const adminUnblock = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/unblock`,
      headers: { cookie: adminCookie },
    });
    expect(adminUnblock.statusCode).toBe(200);

    const entries = await app.inject({
      method: 'GET',
      url: `/api/v1/tasks/${taskId}/entries`,
      headers: { cookie: adminCookie },
    });
    const system = entries
      .json()
      .entries.filter((e: { type: string }) => e.type === 'system')
      .map((e: { content: string }) => e.content);
    expect(system.filter((c: string) => c.includes('解除了阻塞')).length).toBe(2);
  });
});

describe('timeline entry ownership, system events and validation', () => {
  it('protects system events, enforces author-only edits and validates attachments', async () => {
    const adminCookie = (await setupAdmin()).cookie;
    await createMember(adminCookie, '林晓', 'linxiao');
    const chen = await createMember(adminCookie, '陈默', 'chenmo');
    const su = await createMember(adminCookie, '苏珊', 'sushan');
    await createMember(adminCookie, '王浩', 'wanghao');
    const linCookie = await login('linxiao');
    const chenCookie = await login('chenmo');
    const suCookie = await login('sushan');
    const wangCookie = await login('wanghao');

    const taskId = await createTaskAs(linCookie, '条目保护');
    await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/claim`,
      headers: { cookie: chenCookie },
      payload: {},
    });
    const addSu = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/members`,
      headers: { cookie: chenCookie },
      payload: { userId: su.id, responsibility: '测试' },
    });
    expect(addSu.statusCode).toBe(200);

    const initialEntries = await app.inject({
      method: 'GET',
      url: `/api/v1/tasks/${taskId}/entries`,
      headers: { cookie: adminCookie },
    });
    const systemEntry = initialEntries
      .json()
      .entries.find((e: { type: string }) => e.type === 'system');
    expect(systemEntry).toBeTruthy();

    const editSystem = await app.inject({
      method: 'PATCH',
      url: `/api/v1/entries/${systemEntry.id}`,
      headers: { cookie: adminCookie },
      payload: { content: '篡改系统事件' },
    });
    expect(editSystem.statusCode).toBe(403);
    expect(editSystem.json().error.code).toBe('FORBIDDEN');
    const deleteSystem = await app.inject({
      method: 'DELETE',
      url: `/api/v1/entries/${systemEntry.id}`,
      headers: { cookie: adminCookie },
    });
    expect(deleteSystem.statusCode).toBe(403);
    expect(deleteSystem.json().error.code).toBe('FORBIDDEN');

    const outsiderWrite = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/entries`,
      headers: { cookie: wangCookie },
      payload: { type: 'progress', content: '越权写入' },
    });
    expect(outsiderWrite.statusCode).toBe(403);

    // Empty content / schema validation.
    const emptyContent = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/entries`,
      headers: { cookie: chenCookie },
      payload: { type: 'progress', content: '   ' },
    });
    expect(emptyContent.statusCode).toBe(400);
    expect(emptyContent.json().error.code).toBe('VALIDATION');

    const tooManyAttachments = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/entries`,
      headers: { cookie: chenCookie },
      payload: {
        type: 'progress',
        content: '附件过多',
        attachmentIds: Array.from({ length: 11 }, (_, i) => `att-${i}`),
      },
    });
    expect(tooManyAttachments.statusCode).toBe(400);
    expect(tooManyAttachments.json().error.code).toBe('VALIDATION');

    const missingAttachment = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/entries`,
      headers: { cookie: chenCookie },
      payload: { type: 'progress', content: '附件不存在', attachmentIds: ['att-missing'] },
    });
    expect(missingAttachment.statusCode).toBe(400);
    expect(missingAttachment.json().error.code).toBe('VALIDATION');

    // Admin, initiator, owner and member can all write entries.
    for (const cookie of [adminCookie, linCookie, chenCookie, suCookie]) {
      const write = await app.inject({
        method: 'POST',
        url: `/api/v1/tasks/${taskId}/entries`,
        headers: { cookie },
        payload: { type: 'progress', content: '允许写入' },
      });
      expect(write.statusCode).toBe(201);
    }

    const created = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/entries`,
      headers: { cookie: chenCookie },
      payload: { type: 'progress', content: '  原始内容  ' },
    });
    const entryId = created.json().entry.id as string;
    expect(created.json().entry.content).toBe('原始内容');

    // Author-only editing/deleting, even for Admin.
    for (const cookie of [linCookie, suCookie, adminCookie]) {
      const editOther = await app.inject({
        method: 'PATCH',
        url: `/api/v1/entries/${entryId}`,
        headers: { cookie },
        payload: { content: '越权编辑' },
      });
      expect(editOther.statusCode).toBe(403);
      const deleteOther = await app.inject({
        method: 'DELETE',
        url: `/api/v1/entries/${entryId}`,
        headers: { cookie },
      });
      expect(deleteOther.statusCode).toBe(403);
    }

    const emptyEdit = await app.inject({
      method: 'PATCH',
      url: `/api/v1/entries/${entryId}`,
      headers: { cookie: chenCookie },
      payload: { content: '   ' },
    });
    expect(emptyEdit.statusCode).toBe(400);
    expect(emptyEdit.json().error.code).toBe('VALIDATION');

    const edited = await app.inject({
      method: 'PATCH',
      url: `/api/v1/entries/${entryId}`,
      headers: { cookie: chenCookie },
      payload: { content: '  更新后的内容  ' },
    });
    expect(edited.statusCode).toBe(200);
    expect(edited.json().entry.content).toBe('更新后的内容');
    expect(edited.json().entry.editedAt).toBeTruthy();

    const deleted = await app.inject({
      method: 'DELETE',
      url: `/api/v1/entries/${entryId}`,
      headers: { cookie: chenCookie },
    });
    expect(deleted.statusCode).toBe(204);
    const afterDeleteEdit = await app.inject({
      method: 'PATCH',
      url: `/api/v1/entries/${entryId}`,
      headers: { cookie: chenCookie },
      payload: { content: '删除后再编辑' },
    });
    expect(afterDeleteEdit.statusCode).toBe(404);
    const afterDeleteDelete = await app.inject({
      method: 'DELETE',
      url: `/api/v1/entries/${entryId}`,
      headers: { cookie: chenCookie },
    });
    expect(afterDeleteDelete.statusCode).toBe(404);

    const missingEdit = await app.inject({
      method: 'PATCH',
      url: '/api/v1/entries/e-missing',
      headers: { cookie: chenCookie },
      payload: { content: 'x' },
    });
    expect(missingEdit.statusCode).toBe(404);
    const missingDelete = await app.inject({
      method: 'DELETE',
      url: '/api/v1/entries/e-missing',
      headers: { cookie: chenCookie },
    });
    expect(missingDelete.statusCode).toBe(404);

    const missingTaskEntries = await app.inject({
      method: 'GET',
      url: '/api/v1/tasks/TF-999/entries',
      headers: { cookie: chenCookie },
    });
    expect(missingTaskEntries.statusCode).toBe(404);
    const missingTaskPost = await app.inject({
      method: 'POST',
      url: '/api/v1/tasks/TF-999/entries',
      headers: { cookie: chenCookie },
      payload: { type: 'progress', content: 'x' },
    });
    expect(missingTaskPost.statusCode).toBe(404);
  });
});

describe('attachment validation details', () => {
  it('accepts every whitelisted mime type and rejects disallowed ones', async () => {
    const adminCookie = (await setupAdmin()).cookie;
    await createMember(adminCookie, '林晓', 'linxiao');
    const linCookie = await login('linxiao');
    const taskId = await createTaskAs(linCookie, 'MIME 白名单');

    const allowed: [string, string][] = [
      ['a.png', 'image/png'],
      ['b.jpg', 'image/jpeg'],
      ['c.webp', 'image/webp'],
      ['d.gif', 'image/gif'],
      ['e.pdf', 'application/pdf'],
      ['f.txt', 'text/plain'],
      ['g.md', 'text/markdown'],
      ['h.zip', 'application/zip'],
      ['i.doc', 'application/msword'],
      ['j.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
      ['k.xls', 'application/vnd.ms-excel'],
      ['l.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
    ];
    for (const [filename, mime] of allowed) {
      const res = await uploadAttachment(linCookie, taskId, filename, mime, 'x');
      expect(res.statusCode, `${mime} should be allowed`).toBe(201);
      expect(res.json().attachment.mimeType).toBe(mime);
    }

    // PDF downloads inline; unknown/disallowed types rejected.
    const pdf = await uploadAttachment(linCookie, taskId, 'spec.pdf', 'application/pdf', '%PDF-1.4');
    const pdfDownload = await app.inject({
      method: 'GET',
      url: `/api/v1/attachments/${pdf.json().attachment.id}`,
      headers: { cookie: linCookie },
    });
    expect(pdfDownload.statusCode).toBe(200);
    expect(String(pdfDownload.headers['content-disposition'])).toMatch(/^inline;/);

    for (const [filename, mime] of [
      ['evil.html', 'text/html'],
      ['evil.svg', 'image/svg+xml'],
      ['evil.js', 'application/javascript'],
      ['evil.bin', 'application/octet-stream'],
    ]) {
      const res = await uploadAttachment(linCookie, taskId, filename, mime, 'x');
      expect(res.statusCode, `${mime} should be rejected`).toBe(400);
      expect(res.json().error.code).toBe('VALIDATION');
    }
  });

  it('requires login and a file field, sanitizes names and returns 404 for unknown ids', async () => {
    const adminCookie = (await setupAdmin()).cookie;
    await createMember(adminCookie, '林晓', 'linxiao');
    const linCookie = await login('linxiao');
    const taskId = await createTaskAs(linCookie, '上传校验');

    const anonymous = await uploadAttachment('', taskId, 'a.txt', 'text/plain', 'x');
    expect(anonymous.statusCode).toBe(401);

    const noFileBoundary = '----taskfactorynofile';
    const noFileBody = Buffer.from(
      `--${noFileBoundary}\r\nContent-Disposition: form-data; name="other"\r\n\r\nvalue\r\n--${noFileBoundary}--\r\n`,
    );
    const noFile = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/attachments`,
      headers: {
        cookie: linCookie,
        'content-type': `multipart/form-data; boundary=${noFileBoundary}`,
      },
      payload: noFileBody,
    });
    expect(noFile.statusCode).toBe(400);
    expect(noFile.json().error.code).toBe('VALIDATION');

    const traversal = await uploadAttachment(
      linCookie,
      taskId,
      '../../etc/passwd.txt',
      'text/plain',
      'safe',
    );
    expect(traversal.statusCode).toBe(201);
    expect(traversal.json().attachment.originalName).toBe('passwd.txt');
    const download = await app.inject({
      method: 'GET',
      url: `/api/v1/attachments/${traversal.json().attachment.id}`,
      headers: { cookie: linCookie },
    });
    expect(download.statusCode).toBe(200);
    expect(download.body).toBe('safe');

    const unknownDownload = await app.inject({
      method: 'GET',
      url: '/api/v1/attachments/att-missing',
      headers: { cookie: linCookie },
    });
    expect(unknownDownload.statusCode).toBe(404);
  });

  it('binds up to 10 attachments per entry and rejects more', async () => {
    const adminCookie = (await setupAdmin()).cookie;
    await createMember(adminCookie, '林晓', 'linxiao');
    const linCookie = await login('linxiao');
    const taskId = await createTaskAs(linCookie, '附件数量上限');

    const ids: string[] = [];
    for (let i = 0; i < 11; i += 1) {
      const res = await uploadAttachment(linCookie, taskId, `f${i}.txt`, 'text/plain', `file-${i}`);
      expect(res.statusCode).toBe(201);
      ids.push(res.json().attachment.id);
    }

    const boundTen = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/entries`,
      headers: { cookie: linCookie },
      payload: {
        type: 'progress',
        content: '绑定十个附件',
        attachmentIds: ids.slice(0, 10),
      },
    });
    expect(boundTen.statusCode).toBe(201);
    expect(boundTen.json().entry.attachments).toHaveLength(10);

    const elevenOnNewEntry = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/entries`,
      headers: { cookie: linCookie },
      payload: {
        type: 'progress',
        content: '超过十个附件',
        attachmentIds: ids,
      },
    });
    expect(elevenOnNewEntry.statusCode).toBe(400);
    expect(elevenOnNewEntry.json().error.code).toBe('VALIDATION');

    const lastOne = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${taskId}/entries`,
      headers: { cookie: linCookie },
      payload: {
        type: 'progress',
        content: '绑定第十一个附件',
        attachmentIds: [ids[10]],
      },
    });
    expect(lastOne.statusCode).toBe(201);
    expect(lastOne.json().entry.attachments).toHaveLength(1);
    expect(lastOne.json().entry.attachments[0].id).toBe(ids[10]);
  });
});

describe('unified error handling', () => {
  it('returns NOT_FOUND for unknown API paths and VALIDATION for bad JSON/input', async () => {
    const { cookie } = await setupAdmin();
    const unknown = await app.inject({
      method: 'GET',
      url: '/api/v1/does-not-exist',
      headers: { cookie },
    });
    expect(unknown.statusCode).toBe(404);
    expect(unknown.json()).toEqual({
      error: { code: 'NOT_FOUND', message: expect.any(String) },
    });

    const badJson = await app.inject({
      method: 'POST',
      url: '/api/v1/tasks',
      headers: { cookie, 'content-type': 'application/json' },
      payload: '{bad json',
    });
    expect(badJson.statusCode).toBe(400);
    expect(badJson.json().error.code).toBe('BAD_REQUEST');

    const invalidCreate = await app.inject({
      method: 'POST',
      url: '/api/v1/tasks',
      headers: { cookie },
      payload: { title: 't', priority: 'urgent', dueDate: 'bad' },
    });
    expect(invalidCreate.statusCode).toBe(400);
    expect(invalidCreate.json().error.code).toBe('VALIDATION');
    expect(invalidCreate.json().error.details).toBeTruthy();
  });
});


describe('status transition edge rules', () => {
  it('keeps open tasks unowned via status endpoint and returns 403 for unauthorized allowed transitions', async () => {
    const admin = await setupAdmin();
    const lin = await createMember(admin.cookie, '林晓', 'linxiao');
    const chen = await createMember(admin.cookie, '陈默', 'chenmo');
    const linCookie = await login('linxiao');
    const chenCookie = await login('chenmo');
    // lin creates task, chen claims it
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/tasks',
      headers: { cookie: linCookie },
      payload: { title: '边界测试' },
    });
    const id = created.json().task.id;
    // Admin cannot bypass claim/owner assignment with status endpoint
    const direct = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${id}/status`,
      headers: { cookie: admin.cookie },
      payload: { status: 'forming' },
    });
    expect(direct.statusCode).toBe(409);
    expect(direct.json().error.code).toBe('STATE_CONFLICT');
    const detail = await app.inject({
      method: 'GET',
      url: `/api/v1/tasks/${id}`,
      headers: { cookie: admin.cookie },
    });
    expect(detail.json().task.status).toBe('open');
    expect(detail.json().task.ownerId).toBeNull();

    // claim -> forming; initiator is not owner/admin, allowed pair but unauthorized => 403
    await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${id}/claim`,
      headers: { cookie: chenCookie },
      payload: {},
    });
    const forbidden = await app.inject({
      method: 'POST',
      url: `/api/v1/tasks/${id}/status`,
      headers: { cookie: linCookie },
      payload: { status: 'in_progress' },
    });
    expect(forbidden.statusCode).toBe(403);
    expect(forbidden.json().error.code).toBe('FORBIDDEN');
    expect(lin.id).toBeTruthy();
    expect(typeof chen.id).toBe('string');
  });
});

describe('auto-init admin and single-name accounts', () => {
  async function useAutoInitAdminApp() {
    await app.close();
    app = await buildApp({
      dbPath: ':memory:',
      dataDir,
      sessionSecret: 'test-secret',
      autoInitAdmin: true,
    });
  }

  it('creates the default admin on an empty database and blocks /auth/setup', async () => {
    await useAutoInitAdminApp();

    const status = await app.inject({ method: 'GET', url: '/api/v1/auth/status' });
    expect(status.statusCode).toBe(200);
    expect(status.json()).toEqual({ initialized: true });

    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { username: 'admin', password: '1234' },
    });
    expect(loginRes.statusCode).toBe(200);
    const user = loginRes.json().user;
    expect(user.systemRole).toBe('admin');
    expect(user.username).toBe('admin');
    expect(user.name).toBe('管理员');

    const cookie = cookieFrom(loginRes);
    const me = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { cookie },
    });
    expect(me.statusCode).toBe(200);
    expect(me.json().user.systemRole).toBe('admin');

    const setup = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/setup',
      payload: { name: '其他人', username: 'other', password: 'password123' },
    });
    expect(setup.statusCode).toBe(409);
    expect(setup.json().error.code).toBe('ALREADY_INITIALIZED');

    // Only the auto-created admin exists.
    const users = await app.inject({
      method: 'GET',
      url: '/api/v1/users',
      headers: { cookie },
    });
    expect(users.json().users).toHaveLength(1);
  });

  it('lets admin create members and invite registrations with only a name, then login by name', async () => {
    await useAutoInitAdminApp();
    const admin = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { username: 'admin', password: '1234' },
    });
    const adminCookie = cookieFrom(admin);

    // Admin creates a member with only a Chinese name.
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/users',
      headers: { cookie: adminCookie },
      payload: { name: '李夏', password: 'password123' },
    });
    expect(created.statusCode).toBe(201);
    const lixia = created.json().user;
    expect(lixia.name).toBe('李夏');
    expect(lixia.username).toBe('李夏');

    const loginByName = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { username: '李夏', password: 'password123' },
    });
    expect(loginByName.statusCode).toBe(200);
    expect(loginByName.json().user.id).toBe(lixia.id);
    const memberCookie = cookieFrom(loginByName);

    const profile = await app.inject({
      method: 'PATCH',
      url: '/api/v1/auth/profile',
      headers: { cookie: memberCookie },
      payload: { name: '李夏（新）' },
    });
    expect(profile.statusCode).toBe(200);
    expect(profile.json().user.name).toBe('李夏（新）');

    const loginAfterRename = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { username: '李夏（新）', password: 'password123' },
    });
    expect(loginAfterRename.statusCode).toBe(200);
    expect(loginAfterRename.json().user.id).toBe(lixia.id);

    // Duplicate derived name is rejected with a clear message.
    const duplicate = await app.inject({
      method: 'POST',
      url: '/api/v1/users',
      headers: { cookie: adminCookie },
      payload: { name: '李夏', password: 'password123' },
    });
    expect(duplicate.statusCode).toBe(409);
    expect(duplicate.json().error.code).toBe('USERNAME_TAKEN');
    expect(duplicate.json().error.message).toMatch(/已被使用/);

    // Latin names derive a lowercase username.
    const latin = await app.inject({
      method: 'POST',
      url: '/api/v1/users',
      headers: { cookie: adminCookie },
      payload: { name: 'Alice', password: 'password123' },
    });
    expect(latin.statusCode).toBe(201);
    expect(latin.json().user.username).toBe('alice');
    const aliceLogin = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { username: 'ALICE', password: 'password123' },
    });
    expect(aliceLogin.statusCode).toBe(200);

    // Invite registration with only a name also derives username and can login by name.
    const inv = await app.inject({
      method: 'POST',
      url: '/api/v1/invites',
      headers: { cookie: adminCookie },
      payload: {},
    });
    const code = inv.json().invite.code;
    const reg = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: { code, name: '陈默', password: 'password123' },
    });
    expect(reg.statusCode).toBe(201);
    expect(reg.json().user.name).toBe('陈默');
    expect(reg.json().user.username).toBe('陈默');

    const chenLogin = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { username: '陈默', password: 'password123' },
    });
    expect(chenLogin.statusCode).toBe(200);
    expect(chenLogin.json().user.name).toBe('陈默');

    const duplicateReg = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: { code, name: '李夏', password: 'password123' },
    });
    expect(duplicateReg.statusCode).toBeGreaterThanOrEqual(400);
  });

  it('does not touch existing users when autoInitAdmin is enabled', async () => {
    await app.close();
    const dbPath = join(dataDir, 'existing.db');
    const seeded = await buildApp({ dbPath, dataDir, sessionSecret: 'test-secret' });
    const setup = await seeded.inject({
      method: 'POST',
      url: '/api/v1/auth/setup',
      payload: { name: '张伟', username: 'zhangwei', password: 'taskfactory' },
    });
    expect(setup.statusCode).toBe(201);
    await seeded.close();

    app = await buildApp({
      dbPath,
      dataDir,
      sessionSecret: 'test-secret',
      autoInitAdmin: true,
    });
    const defaultAdmin = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { username: 'admin', password: '1234' },
    });
    expect(defaultAdmin.statusCode).toBe(401);
    const existing = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { username: 'zhangwei', password: 'taskfactory' },
    });
    expect(existing.statusCode).toBe(200);
  });
});
