import { describe, expect, it } from 'vitest';
import {
  BOARD_COLUMNS,
  ENTRY_INPUT_SOURCES,
  ENTRY_SOURCES,
  ENTRY_TYPES,
  ENTRY_TYPE_LABEL,
  ERROR_CODES,
  PRIORITIES,
  PRIORITY_LABEL,
  STATUS_LABEL,
  TASK_STATUSES,
  addEntrySchema,
  addMemberSchema,
  changePasswordSchema,
  claimTaskSchema,
  createInviteSchema,
  createTaskSchema,
  createTokenSchema,
  createUserSchema,
  loginSchema,
  moveStatusSchema,
  registerSchema,
  setOwnerSchema,
  updateEntrySchema,
  updateMemberSchema,
  updateProfileSchema,
  updateTaskSchema,
} from './index';

describe('addEntrySchema', () => {
  it('accepts the client-submittable sources cli / mcp / api', () => {
    for (const source of ['cli', 'mcp', 'api'] as const) {
      const result = addEntrySchema.safeParse({ type: 'progress', content: '完成联调', source });
      expect(result.success).toBe(true);
    }
    expect(ENTRY_INPUT_SOURCES).toEqual(['cli', 'mcp', 'api']);
  });

  it('allows omitting source (server derives it)', () => {
    const result = addEntrySchema.safeParse({ type: 'progress', content: '完成联调' });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.source).toBeUndefined();
  });

  it('rejects source system and web', () => {
    expect(
      addEntrySchema.safeParse({ type: 'progress', content: 'x', source: 'system' }).success,
    ).toBe(false);
    expect(
      addEntrySchema.safeParse({ type: 'progress', content: 'x', source: 'web' }).success,
    ).toBe(false);
  });

  it('rejects the system entry type from client input', () => {
    expect(addEntrySchema.safeParse({ type: 'system', content: 'x' }).success).toBe(false);
  });

  it('accepts up to 10 attachmentIds and rejects more', () => {
    const ten = Array.from({ length: 10 }, (_, i) => `att-${i}`);
    expect(
      addEntrySchema.safeParse({ type: 'progress', content: 'x', attachmentIds: ten }).success,
    ).toBe(true);
    const eleven = [...ten, 'att-10'];
    const result = addEntrySchema.safeParse({
      type: 'progress',
      content: 'x',
      attachmentIds: eleven,
    });
    expect(result.success).toBe(false);
  });

  it('rejects empty or whitespace-only content', () => {
    expect(addEntrySchema.safeParse({ type: 'progress', content: '' }).success).toBe(false);
    expect(addEntrySchema.safeParse({ type: 'progress', content: '   \n\t ' }).success).toBe(false);
    expect(addEntrySchema.safeParse({ type: 'progress' }).success).toBe(false);
  });
});

describe('createTaskSchema', () => {
  it('requires a non-empty title', () => {
    expect(createTaskSchema.safeParse({}).success).toBe(false);
    expect(createTaskSchema.safeParse({ title: '' }).success).toBe(false);
    expect(createTaskSchema.safeParse({ title: '   ' }).success).toBe(false);
    expect(createTaskSchema.safeParse({ title: '支持 Webhook' }).success).toBe(true);
  });

  it('applies defaults for priority, tags, repos and optional fields', () => {
    const result = createTaskSchema.safeParse({ title: '支持 Webhook' });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data).toEqual({
      title: '支持 Webhook',
      description: '',
      techSolution: '',
      priority: 'medium',
      dueDate: null,
      tags: [],
      repos: [],
    });
  });

  it('rejects unknown priorities', () => {
    expect(createTaskSchema.safeParse({ title: 'T', priority: 'urgent' }).success).toBe(false);
    for (const priority of PRIORITIES) {
      expect(createTaskSchema.safeParse({ title: 'T', priority }).success).toBe(true);
    }
  });

  it('validates repo URLs and accepts valid ones', () => {
    expect(
      createTaskSchema.safeParse({
        title: 'T',
        repos: [{ name: 'api', url: 'https://github.com/acme/api' }],
      }).success,
    ).toBe(true);
    expect(
      createTaskSchema.safeParse({
        title: 'T',
        repos: [{ name: 'api', url: 'not-a-url' }],
      }).success,
    ).toBe(false);
    expect(
      createTaskSchema.safeParse({
        title: 'T',
        repos: [{ name: '', url: 'https://github.com/acme/api' }],
      }).success,
    ).toBe(false);
  });

  it('trims tags and rejects empty tag strings', () => {
    const result = createTaskSchema.safeParse({ title: 'T', tags: [' 后端 ', '基础设施'] });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.tags).toEqual(['后端', '基础设施']);
    expect(createTaskSchema.safeParse({ title: 'T', tags: ['  '] }).success).toBe(false);
  });

  it('rejects malformed due dates', () => {
    expect(createTaskSchema.safeParse({ title: 'T', dueDate: '2026/01/01' }).success).toBe(false);
    expect(createTaskSchema.safeParse({ title: 'T', dueDate: '2026-01-01' }).success).toBe(true);
    expect(createTaskSchema.safeParse({ title: 'T', dueDate: null }).success).toBe(true);
  });
});

describe('registerSchema', () => {
  const base = {
    code: 'INV-2026-TF88',
    name: '李夏',
    username: 'lixia',
    password: 'taskfactory',
  };

  it('accepts a valid registration', () => {
    expect(registerSchema.safeParse(base).success).toBe(true);
  });

  it('requires a password of at least 8 characters', () => {
    expect(registerSchema.safeParse({ ...base, password: '1234567' }).success).toBe(false);
    expect(registerSchema.safeParse({ ...base, password: '12345678' }).success).toBe(true);
  });

  it('requires a username of at least 2 characters (after trimming) when provided', () => {
    expect(registerSchema.safeParse({ ...base, username: 'a' }).success).toBe(false);
    expect(registerSchema.safeParse({ ...base, username: ' a ' }).success).toBe(false);
    expect(registerSchema.safeParse({ ...base, username: 'ab' }).success).toBe(true);
  });

  it('allows omitting username and derives it from name', () => {
    const { username: _ignored, ...withoutUsername } = base;
    const result = registerSchema.safeParse(withoutUsername);
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.username).toBeUndefined();
  });

  it('requires code and name', () => {
    expect(registerSchema.safeParse({ ...base, code: '  ' }).success).toBe(false);
    expect(registerSchema.safeParse({ ...base, name: '' }).success).toBe(false);
  });
});

describe('updateTaskSchema', () => {
  it('accepts partial updates including clearing tags/repos/dueDate', () => {
    const result = updateTaskSchema.safeParse({
      title: ' 新标题 ',
      priority: 'low',
      dueDate: null,
      tags: [],
      repos: [],
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.title).toBe('新标题');
      expect(result.data.tags).toEqual([]);
      expect(result.data.repos).toEqual([]);
      expect(result.data.dueDate).toBeNull();
    }
    expect(updateTaskSchema.safeParse({}).success).toBe(true);
  });

  it('rejects empty titles, bad priorities, bad dates and bad repo urls', () => {
    expect(updateTaskSchema.safeParse({ title: '  ' }).success).toBe(false);
    expect(updateTaskSchema.safeParse({ priority: 'urgent' }).success).toBe(false);
    expect(updateTaskSchema.safeParse({ dueDate: '2026/01/01' }).success).toBe(false);
    expect(
      updateTaskSchema.safeParse({ repos: [{ name: 'api', url: 'not-a-url' }] }).success,
    ).toBe(false);
    expect(updateTaskSchema.safeParse({ tags: ['  '] }).success).toBe(false);
  });

  it('accepts repos with an existing id', () => {
    expect(
      updateTaskSchema.safeParse({
        repos: [{ id: 'r-existing', name: 'api', url: 'https://github.com/acme/api' }],
      }).success,
    ).toBe(true);
  });
});

describe('remaining validation schemas', () => {
  it('claimTaskSchema bounds teamSizeTarget and teamNeeds', () => {
    expect(claimTaskSchema.safeParse({}).success).toBe(true);
    expect(claimTaskSchema.safeParse({ teamSizeTarget: null }).success).toBe(true);
    expect(claimTaskSchema.safeParse({ teamSizeTarget: 1 }).success).toBe(true);
    expect(claimTaskSchema.safeParse({ teamSizeTarget: 50 }).success).toBe(true);
    expect(claimTaskSchema.safeParse({ teamSizeTarget: 0 }).success).toBe(false);
    expect(claimTaskSchema.safeParse({ teamSizeTarget: 51 }).success).toBe(false);
    expect(claimTaskSchema.safeParse({ teamSizeTarget: 1.5 }).success).toBe(false);
    expect(claimTaskSchema.safeParse({ teamNeeds: 'x'.repeat(501) }).success).toBe(false);
    expect(claimTaskSchema.safeParse({ teamNeeds: '需 Node.js 经验' }).success).toBe(true);
  });

  it('moveStatusSchema accepts every task status and rejects unknown ones', () => {
    for (const status of TASK_STATUSES) {
      expect(moveStatusSchema.safeParse({ status }).success).toBe(true);
    }
    expect(moveStatusSchema.safeParse({ status: 'archived' }).success).toBe(false);
    expect(moveStatusSchema.safeParse({}).success).toBe(false);
  });

  it('updateEntrySchema trims content and rejects blanks', () => {
    const ok = updateEntrySchema.safeParse({ content: '  更新后的内容  ' });
    expect(ok.success).toBe(true);
    if (ok.success) expect(ok.data.content).toBe('更新后的内容');
    expect(updateEntrySchema.safeParse({ content: '' }).success).toBe(false);
    expect(updateEntrySchema.safeParse({ content: '   ' }).success).toBe(false);
    expect(updateEntrySchema.safeParse({}).success).toBe(false);
  });

  it('addMemberSchema defaults responsibility and requires a user', () => {
    const ok = addMemberSchema.safeParse({ userId: 'u-1' });
    expect(ok.success).toBe(true);
    if (ok.success) expect(ok.data.responsibility).toBe('');
    expect(addMemberSchema.safeParse({}).success).toBe(false);
    expect(addMemberSchema.safeParse({ userId: 'u-1', responsibility: 'x'.repeat(201) }).success).toBe(
      false,
    );
  });

  it('updateMemberSchema requires responsibility', () => {
    expect(updateMemberSchema.safeParse({ responsibility: '前端实现' }).success).toBe(true);
    expect(updateMemberSchema.safeParse({ responsibility: '' }).success).toBe(true);
    expect(updateMemberSchema.safeParse({}).success).toBe(false);
    expect(updateMemberSchema.safeParse({ responsibility: 'x'.repeat(201) }).success).toBe(false);
  });

  it('setOwnerSchema requires ownerId and allows null to reset', () => {
    expect(setOwnerSchema.safeParse({ ownerId: 'u-1' }).success).toBe(true);
    expect(setOwnerSchema.safeParse({ ownerId: null }).success).toBe(true);
    expect(setOwnerSchema.safeParse({}).success).toBe(false);
  });

  it('createInviteSchema defaults to 7 days and allows 1–90', () => {
    const def = createInviteSchema.safeParse({});
    expect(def.success).toBe(true);
    if (def.success) expect(def.data.expiresInDays).toBe(7);
    for (const expiresInDays of [1, 30, 90]) {
      expect(createInviteSchema.safeParse({ expiresInDays }).success).toBe(true);
    }
    for (const expiresInDays of [0, -1, 91, 1.5]) {
      expect(createInviteSchema.safeParse({ expiresInDays }).success).toBe(false);
    }
  });

  it('createTokenSchema trims names and enforces length', () => {
    const ok = createTokenSchema.safeParse({ name: '  Claude Code MCP  ' });
    expect(ok.success).toBe(true);
    if (ok.success) expect(ok.data.name).toBe('Claude Code MCP');
    expect(createTokenSchema.safeParse({ name: '  ' }).success).toBe(false);
    expect(createTokenSchema.safeParse({ name: 'x'.repeat(81) }).success).toBe(false);
  });

  it('validates user, login, password and profile inputs', () => {
    expect(
      loginSchema.safeParse({ username: ' zhangwei ', password: 'taskfactory' }).success,
    ).toBe(true);
    expect(loginSchema.safeParse({ username: '', password: 'x' }).success).toBe(false);
    expect(loginSchema.safeParse({ username: 'x', password: '' }).success).toBe(false);

    expect(
      createUserSchema.safeParse({ name: '林晓', username: 'lin', password: 'password' }).success,
    ).toBe(true);
    expect(
      createUserSchema.safeParse({ name: '林晓', password: 'password' }).success,
    ).toBe(true);
    expect(
      createUserSchema.safeParse({ name: '林晓', username: 'l', password: 'password' }).success,
    ).toBe(false);
    expect(
      createUserSchema.safeParse({ name: '林晓', username: 'lin', password: 'short' }).success,
    ).toBe(false);

    expect(
      changePasswordSchema.safeParse({ currentPassword: 'old', newPassword: 'newpassword' })
        .success,
    ).toBe(true);
    expect(
      changePasswordSchema.safeParse({ currentPassword: 'old', newPassword: 'short' }).success,
    ).toBe(false);
    expect(
      changePasswordSchema.safeParse({ currentPassword: '', newPassword: 'newpassword' }).success,
    ).toBe(false);

    expect(updateProfileSchema.safeParse({ name: ' 新名字 ' }).success).toBe(true);
    expect(updateProfileSchema.safeParse({ name: '  ' }).success).toBe(false);
  });
});

describe('exported constants', () => {
  it('exposes task status labels for all statuses', () => {
    expect(TASK_STATUSES).toEqual([
      'open',
      'forming',
      'in_progress',
      'in_review',
      'done',
      'cancelled',
    ]);
    expect(STATUS_LABEL).toEqual({
      open: '待认领',
      forming: '组队中',
      in_progress: '进行中',
      in_review: '待验收',
      done: '已完成',
      cancelled: '已取消',
    });
    for (const status of TASK_STATUSES) {
      expect(STATUS_LABEL[status]).toBeTruthy();
    }
  });

  it('exposes priority and entry type labels', () => {
    expect(PRIORITY_LABEL).toEqual({ high: '高', medium: '中', low: '低' });
    expect(ENTRY_TYPE_LABEL).toEqual({
      progress: '进展',
      block: '阻塞',
      milestone: '里程碑',
      system: '系统事件',
    });
  });

  it('exposes board columns and error codes', () => {
    expect(BOARD_COLUMNS).toEqual(['open', 'forming', 'in_progress', 'in_review', 'done']);
    expect(ERROR_CODES.CSRF_FORBIDDEN).toBe('CSRF_FORBIDDEN');
    expect(ERROR_CODES.STATE_CONFLICT).toBe('STATE_CONFLICT');
    expect(ERROR_CODES.PAYLOAD_TOO_LARGE).toBe('PAYLOAD_TOO_LARGE');
  });

  it('exposes entry types, sources and the full error code table', () => {
    expect(ENTRY_TYPES).toEqual(['progress', 'block', 'milestone', 'system']);
    expect(ENTRY_SOURCES).toEqual(['web', 'cli', 'mcp', 'api', 'system']);
    expect(PRIORITIES).toEqual(['high', 'medium', 'low']);
    expect(ERROR_CODES).toMatchObject({
      VALIDATION: 'VALIDATION',
      UNAUTHENTICATED: 'UNAUTHENTICATED',
      FORBIDDEN: 'FORBIDDEN',
      NOT_FOUND: 'NOT_FOUND',
      STATE_CONFLICT: 'STATE_CONFLICT',
      INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
      ACCOUNT_DISABLED: 'ACCOUNT_DISABLED',
      INVALID_INVITE: 'INVALID_INVITE',
      INVITE_USED: 'INVITE_USED',
      INVITE_EXPIRED: 'INVITE_EXPIRED',
      USERNAME_TAKEN: 'USERNAME_TAKEN',
      WRONG_PASSWORD: 'WRONG_PASSWORD',
      ALREADY_INITIALIZED: 'ALREADY_INITIALIZED',
      CSRF_FORBIDDEN: 'CSRF_FORBIDDEN',
      PAYLOAD_TOO_LARGE: 'PAYLOAD_TOO_LARGE',
    });
  });
});
