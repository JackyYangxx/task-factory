import type { FastifyInstance } from 'fastify';
import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import {
  createInviteSchema,
  createTokenSchema,
  createUserSchema,
} from '@task-factory/shared';
import { apiTokens, invites, users } from '../db/schema.js';
import { requireAdmin, requireUser, type Ctx } from '../context.js';
import { ApiError, parseBody } from '../lib/errors.js';
import { hashPassword, newId, randomCode, sha256 } from '../lib/crypto.js';
import {
  nowIso,
  toInvite,
  toPublicToken,
  toPublicUser,
  type TokenRow,
  type UserRow,
} from '../services.js';

const updateUserSchema = z.object({
  isActive: z.boolean().optional(),
  name: z.string().trim().min(1).optional(),
});

export function registerAdminRoutes(app: FastifyInstance, ctx: Ctx) {
  const { db } = ctx;

  // --------------------------------------------------------------- invites
  app.post('/invites', async (req, reply) => {
    const admin = requireAdmin(req);
    const input = parseBody(createInviteSchema, req.body ?? {});
    const year = new Date().getFullYear();
    const suffix = randomCode(6)
      .replace(/[^A-Za-z0-9]/g, '')
      .toUpperCase()
      .padEnd(4, 'X')
      .slice(0, 4);
    const row = {
      id: newId('inv'),
      code: `INV-${year}-${suffix}`,
      createdBy: admin.id,
      expiresAt: new Date(Date.now() + (input.expiresInDays ?? 7) * 24 * 3600 * 1000).toISOString(),
      usedAt: null,
      usedBy: null,
      createdAt: nowIso(),
    };
    db.insert(invites).values(row).run();
    const base = (ctx.publicUrl || `${req.protocol}://${req.headers.host}`).replace(/\/+$/, '');
    const url = `${base}/invite?code=${encodeURIComponent(row.code)}`;
    return reply.status(201).send({ invite: toInvite(row), url });
  });

  app.get('/invites', async (req) => {
    requireAdmin(req);
    const rows = db.select().from(invites).orderBy(desc(invites.createdAt)).all();
    return { invites: rows.map(toInvite) };
  });

  // ----------------------------------------------------------------- users
  app.get('/users', async (req) => {
    requireUser(req);
    const rows = db.select().from(users).orderBy(users.createdAt).all() as UserRow[];
    return { users: rows.map(toPublicUser) };
  });

  app.post('/users', async (req, reply) => {
    requireAdmin(req);
    const input = parseBody(createUserSchema, req.body);
    const username = (input.username ?? input.name).trim().toLowerCase();
    const existing = db.select().from(users).where(eq(users.username, username)).get();
    if (existing) {
      throw new ApiError(409, 'USERNAME_TAKEN', '该姓名/账号已被使用，请换一个。');
    }
    const row: UserRow = {
      id: newId('u'),
      username,
      name: input.name.trim(),
      email: null,
      passwordHash: hashPassword(input.password),
      systemRole: 'member',
      isActive: true,
      createdAt: nowIso(),
    };
    db.insert(users).values(row).run();
    return reply.status(201).send({ user: toPublicUser(row) });
  });

  app.patch('/users/:id', async (req) => {
    const admin = requireAdmin(req);
    const { id } = req.params as { id: string };
    const input = parseBody(updateUserSchema, req.body);
    const row = db.select().from(users).where(eq(users.id, id)).get() as UserRow | undefined;
    if (!row) throw new ApiError(404, 'NOT_FOUND', '成员不存在。');
    if (id === admin.id && input.isActive === false) {
      throw new ApiError(409, 'STATE_CONFLICT', '不能停用当前登录的管理员账号。');
    }
    const patch: Partial<{ isActive: boolean; name: string }> = {};
    if (input.isActive !== undefined) patch.isActive = input.isActive;
    if (input.name !== undefined) patch.name = input.name.trim();
    if (Object.keys(patch).length > 0) {
      db.update(users).set(patch).where(eq(users.id, id)).run();
    }
    const updated = db.select().from(users).where(eq(users.id, id)).get() as UserRow;
    return { user: toPublicUser(updated) };
  });

  app.post('/users/:id/reset-password', async (req) => {
    requireAdmin(req);
    const { id } = req.params as { id: string };
    const row = db.select().from(users).where(eq(users.id, id)).get() as UserRow | undefined;
    if (!row) throw new ApiError(404, 'NOT_FOUND', '成员不存在。');
    const tempPassword = `tf-${randomCode(4).replace(/[^a-zA-Z0-9]/g, '').slice(0, 6).padEnd(6, 'x')}`;
    db.update(users)
      .set({ passwordHash: hashPassword(tempPassword) })
      .where(eq(users.id, id))
      .run();
    return { tempPassword };
  });

  // ---------------------------------------------------------------- tokens
  app.get('/tokens', async (req) => {
    const user = requireUser(req);
    const rows = db
      .select()
      .from(apiTokens)
      .where(eq(apiTokens.userId, user.id))
      .orderBy(desc(apiTokens.createdAt))
      .all() as TokenRow[];
    return { tokens: rows.map(toPublicToken) };
  });

  app.post('/tokens', async (req, reply) => {
    const user = requireUser(req);
    const input = parseBody(createTokenSchema, req.body);
    const plainText = `tf_live_${randomCode(18)}`;
    const row: TokenRow = {
      id: newId('tok'),
      userId: user.id,
      name: input.name.trim(),
      tokenHash: sha256(plainText),
      prefix: `${plainText.slice(0, 12)}...`,
      lastUsedAt: null,
      revokedAt: null,
      createdAt: nowIso(),
    };
    db.insert(apiTokens).values(row).run();
    return reply.status(201).send({ token: toPublicToken(row), plainText });
  });

  app.delete('/tokens/:id', async (req, reply) => {
    const user = requireUser(req);
    const { id } = req.params as { id: string };
    const row = db.select().from(apiTokens).where(eq(apiTokens.id, id)).get() as
      | TokenRow
      | undefined;
    if (!row) throw new ApiError(404, 'NOT_FOUND', '访问令牌不存在。');
    if (row.userId !== user.id && user.systemRole !== 'admin') {
      throw new ApiError(403, 'FORBIDDEN', '只能吊销自己的访问令牌。');
    }
    if (!row.revokedAt) {
      db.update(apiTokens)
        .set({ revokedAt: nowIso() })
        .where(eq(apiTokens.id, id))
        .run();
    }
    return reply.status(204).send();
  });

  app.get('/admin/tokens', async (req) => {
    requireAdmin(req);
    const rows = db.select().from(apiTokens).orderBy(desc(apiTokens.createdAt)).all() as TokenRow[];
    return { tokens: rows.map(toPublicToken) };
  });
}
