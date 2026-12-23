import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { buildApp } from './app.js';

let app: FastifyInstance;

beforeEach(async () => {
  app = await buildApp({ dbPath: ':memory:', sessionSecret: 'test-secret' });
});

afterEach(async () => {
  await app.close();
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
    expect(entry.json().entry.source).toBe('mcp');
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
