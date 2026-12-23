import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import cookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import { eq } from 'drizzle-orm';
import { apiTokens, sessions, users } from './db/schema.js';
import { createDb } from './db/client.js';
import { ApiError, registerErrorHandling } from './lib/errors.js';
import { sha256 } from './lib/crypto.js';
import { nowIso, toPublicUser, type UserRow } from './services.js';
import type { Ctx } from './context.js';
import type { User } from '@task-factory/shared';
import { registerAuthRoutes } from './routes/auth.js';
import { registerAdminRoutes } from './routes/admin.js';
import { registerTaskRoutes } from './routes/tasks.js';
import { registerEntryRoutes } from './routes/entries.js';

export interface BuildAppOptions {
  dbPath: string;
  sessionSecret?: string;
  staticDir?: string;
  logger?: boolean;
}

export async function buildApp(options: BuildAppOptions): Promise<FastifyInstance> {
  const app = Fastify({ logger: options.logger ?? false });
  const { sqlite, db } = createDb(options.dbPath);
  const ctx: Ctx = { db, sqlite };

  app.decorateRequest('currentUser', null);
  app.decorateRequest('authMethod', null);
  registerErrorHandling(app);

  await app.register(cookie, {
    secret: options.sessionSecret ?? 'task-factory-dev-secret',
  });

  function resolveUser(req: FastifyRequest): {
    user: User | null;
    method: 'cookie' | 'bearer' | null;
  } {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice('Bearer '.length).trim();
      if (token) {
        const row = db
          .select()
          .from(apiTokens)
          .where(eq(apiTokens.tokenHash, sha256(token)))
          .get();
        if (row && !row.revokedAt) {
          const owner = db.select().from(users).where(eq(users.id, row.userId)).get() as
            | UserRow
            | undefined;
          if (owner && owner.isActive) {
            db.update(apiTokens)
              .set({ lastUsedAt: nowIso() })
              .where(eq(apiTokens.id, row.id))
              .run();
            return { user: toPublicUser(owner), method: 'bearer' };
          }
        }
      }
      return { user: null, method: null };
    }

    const sid = req.cookies?.tf_session;
    if (sid) {
      const session = db.select().from(sessions).where(eq(sessions.id, sid)).get();
      if (session && new Date(session.expiresAt).getTime() > Date.now()) {
        const owner = db.select().from(users).where(eq(users.id, session.userId)).get() as
          | UserRow
          | undefined;
        if (owner && owner.isActive) {
          return { user: toPublicUser(owner), method: 'cookie' };
        }
      }
    }
    return { user: null, method: null };
  }

  await app.register(
    async (api) => {
      api.addHook('preHandler', async (req) => {
        const { user, method } = resolveUser(req);
        req.currentUser = user;
        req.authMethod = method;
        const cfg = (req.routeOptions?.config ?? {}) as { public?: boolean };
        if (!cfg.public && !user) {
          throw new ApiError(401, 'UNAUTHENTICATED', '登录已失效，请重新登录。');
        }
      });

      registerAuthRoutes(api, ctx);
      registerAdminRoutes(api, ctx);
      registerTaskRoutes(api, ctx);
      registerEntryRoutes(api, ctx);
    },
    { prefix: '/api/v1' },
  );

  const staticDir = options.staticDir;
  const hasStatic = !!staticDir && existsSync(join(staticDir, 'index.html'));
  if (hasStatic && staticDir) {
    await app.register(fastifyStatic, {
      root: staticDir,
      prefix: '/',
    });
  }

  app.setNotFoundHandler((req, reply) => {
    if (req.url.startsWith('/api/')) {
      return reply.status(404).send({
        error: { code: 'NOT_FOUND', message: '接口不存在。' },
      });
    }
    if (hasStatic && staticDir && req.method === 'GET') {
      const html = readFileSync(join(staticDir, 'index.html'), 'utf8');
      return reply.type('text/html').send(html);
    }
    return reply.status(404).send({
      error: { code: 'NOT_FOUND', message: '资源不存在。' },
    });
  });

  app.addHook('onClose', async () => {
    sqlite.close();
  });

  return app;
}
