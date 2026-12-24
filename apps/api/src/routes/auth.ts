import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import {
  changePasswordSchema,
  createUserSchema,
  loginSchema,
  registerSchema,
  updateProfileSchema,
} from '@task-factory/shared';
import { invites, sessions, users } from '../db/schema.js';
import { requireUser, type Ctx } from '../context.js';
import { ApiError, parseBody } from '../lib/errors.js';
import { hashPassword, newId, randomCode, verifyPassword } from '../lib/crypto.js';
import { nowIso, toPublicUser, toInvite, type UserRow } from '../services.js';

const SESSION_TTL_DAYS = 30;

export function registerAuthRoutes(app: FastifyInstance, ctx: Ctx) {
  const { db, sqlite } = ctx;

  function createSession(userId: string, reply: { setCookie: (name: string, value: string, opts: object) => unknown }) {
    const id = randomCode(24);
    const at = nowIso();
    const expires = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 3600 * 1000).toISOString();
    db.insert(sessions).values({ id, userId, expiresAt: expires, createdAt: at }).run();
    reply.setCookie('tf_session', id, {
      signed: true,
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: SESSION_TTL_DAYS * 24 * 3600,
      secure: ctx.publicUrl?.startsWith('https://') ?? false,
    });
    return id;
  }

  // Public: first-run initialization status
  app.get('/auth/status', { config: { public: true } }, async () => {
    const count = (sqlite.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number }).c;
    return { initialized: count > 0 };
  });

  // Public: first-run admin setup
  app.post('/auth/setup', { config: { public: true } }, async (req, reply) => {
    const count = (sqlite.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number }).c;
    if (count > 0) {
      throw new ApiError(409, 'ALREADY_INITIALIZED', '系统已完成初始化，请直接登录。');
    }
    const input = parseBody(createUserSchema, req.body);
    const row = {
      id: newId('u'),
      username: (input.username ?? input.name).trim().toLowerCase(),
      name: input.name.trim(),
      email: null,
      passwordHash: hashPassword(input.password),
      systemRole: 'admin',
      isActive: true,
      createdAt: nowIso(),
    };
    db.insert(users).values(row).run();
    createSession(row.id, reply);
    return reply.status(201).send({ user: toPublicUser(row) });
  });

  // Public: login
  app.post('/auth/login', { config: { public: true } }, async (req, reply) => {
    const input = parseBody(loginSchema, req.body);
    const rawLogin = input.username.trim();
    let row = db
      .select()
      .from(users)
      .where(eq(users.username, rawLogin.toLowerCase()))
      .get() as UserRow | undefined;
    if (!row) {
      // Single-name login fallback: match the display name (supports Chinese and mixed case).
      row = db.select().from(users).where(eq(users.name, rawLogin)).get() as UserRow | undefined;
    }
    if (!row || !verifyPassword(input.password, row.passwordHash)) {
      throw new ApiError(401, 'INVALID_CREDENTIALS', '账号或密码不正确，请重试。');
    }
    if (!row.isActive) {
      throw new ApiError(403, 'ACCOUNT_DISABLED', '该账号已停用，请联系 Admin。');
    }
    createSession(row.id, reply);
    return { user: toPublicUser(row) };
  });

  // Public: register via invite
  app.post('/auth/register', { config: { public: true } }, async (req, reply) => {
    const input = parseBody(registerSchema, req.body);
    const username = (input.username ?? input.name).trim().toLowerCase();
    let created!: UserRow;
    const run = sqlite.transaction(() => {
      const invite = db
        .select()
        .from(invites)
        .where(eq(invites.code, input.code.trim()))
        .get();
      if (!invite) throw new ApiError(400, 'INVALID_INVITE', '邀请链接无效。');
      if (invite.usedAt) throw new ApiError(400, 'INVITE_USED', '该邀请链接已被使用。');
      if (new Date(invite.expiresAt).getTime() < Date.now()) {
        throw new ApiError(400, 'INVITE_EXPIRED', '该邀请链接已过期，请联系 Admin 重新生成。');
      }
      const existing = db.select().from(users).where(eq(users.username, username)).get();
      if (existing) {
        throw new ApiError(409, 'USERNAME_TAKEN', '该姓名/账号已被使用，请换一个。');
      }

      const at = nowIso();
      created = {
        id: newId('u'),
        username,
        name: input.name.trim(),
        email: null,
        passwordHash: hashPassword(input.password),
        systemRole: 'member',
        isActive: true,
        createdAt: at,
      };
      db.insert(users).values(created).run();
      db.update(invites)
        .set({ usedAt: at, usedBy: created.id })
        .where(eq(invites.id, invite.id))
        .run();
    });
    run();
    createSession(created.id, reply);
    return reply.status(201).send({ user: toPublicUser(created) });
  });

  // Authed routes
  app.post('/auth/logout', async (req, reply) => {
    const raw = req.cookies?.tf_session;
    if (raw) {
      const unsigned = req.unsignCookie(raw);
      if (unsigned.valid && unsigned.value) {
        db.delete(sessions).where(eq(sessions.id, unsigned.value)).run();
      }
    }
    reply.clearCookie('tf_session', { path: '/' });
    return reply.status(204).send();
  });

  app.get('/auth/me', async (req) => {
    return { user: requireUser(req) };
  });

  app.patch('/auth/profile', async (req) => {
    const user = requireUser(req);
    const input = parseBody(updateProfileSchema, req.body);
    db.update(users).set({ name: input.name.trim() }).where(eq(users.id, user.id)).run();
    const row = db.select().from(users).where(eq(users.id, user.id)).get() as UserRow;
    return { user: toPublicUser(row) };
  });

  app.post('/auth/change-password', async (req, reply) => {
    const user = requireUser(req);
    const input = parseBody(changePasswordSchema, req.body);
    const row = db.select().from(users).where(eq(users.id, user.id)).get() as UserRow;
    if (!verifyPassword(input.currentPassword, row.passwordHash)) {
      throw new ApiError(400, 'WRONG_PASSWORD', '当前密码不正确。');
    }
    db.update(users)
      .set({ passwordHash: hashPassword(input.newPassword) })
      .where(eq(users.id, user.id))
      .run();
    return reply.status(204).send();
  });

  // Invite validation (public) — useful for the register page
  app.get('/invites/:code', { config: { public: true } }, async (req) => {
    const { code } = req.params as { code: string };
    const invite = db.select().from(invites).where(eq(invites.code, code)).get();
    if (!invite) throw new ApiError(404, 'NOT_FOUND', '邀请链接无效。');
    if (invite.usedAt) throw new ApiError(400, 'INVITE_USED', '该邀请链接已被使用。');
    if (new Date(invite.expiresAt).getTime() < Date.now()) {
      throw new ApiError(400, 'INVITE_EXPIRED', '该邀请链接已过期。');
    }
    return { invite: toInvite(invite) };
  });
}
