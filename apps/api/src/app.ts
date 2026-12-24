import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import cookie from '@fastify/cookie';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import { eq } from 'drizzle-orm';
import { apiTokens, sessions, users } from './db/schema.js';
import { createDb } from './db/client.js';
import { ApiError, registerErrorHandling } from './lib/errors.js';
import { hashPassword, newId, sha256 } from './lib/crypto.js';
import { nowIso, toPublicUser, type UserRow } from './services.js';
import type { Ctx } from './context.js';
import type { User } from '@task-factory/shared';
import { registerAuthRoutes } from './routes/auth.js';
import { registerAdminRoutes } from './routes/admin.js';
import { registerTaskRoutes } from './routes/tasks.js';
import { registerEntryRoutes } from './routes/entries.js';
import { registerAttachmentRoutes } from './routes/attachments.js';
import { buildOpenApiSpec } from './openapi.js';

export interface BuildAppOptions {
  dbPath: string;
  dataDir?: string;
  publicUrl?: string;
  sessionSecret?: string;
  staticDir?: string;
  logger?: boolean;
  /** When true and the database has no users, create the default admin (admin / 1234). */
  autoInitAdmin?: boolean;
}

const WRITE_METHODS = new Set(['POST', 'PATCH', 'DELETE', 'PUT']);

function normalizeOrigin(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return url.origin.toLowerCase();
  } catch {
    return null;
  }
}

export async function buildApp(options: BuildAppOptions): Promise<FastifyInstance> {
  const app = Fastify({ logger: options.logger ?? false });
  const { sqlite, db } = createDb(options.dbPath);
  const dataDir = options.dataDir ?? resolve(process.cwd(), 'data');
  const uploadsDir = join(dataDir, 'uploads');
  mkdirSync(uploadsDir, { recursive: true });
  const publicUrl = options.publicUrl?.replace(/\/+$/, '') || undefined;
  const ctx: Ctx = { db, sqlite, uploadsDir, publicUrl };

  app.decorateRequest('currentUser', null);
  app.decorateRequest('authMethod', null);
  registerErrorHandling(app);

  if (options.autoInitAdmin) {
    const userCount = (sqlite.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number }).c;
    if (userCount === 0) {
      const row: UserRow = {
        id: newId('u'),
        username: 'admin',
        name: '管理员',
        email: null,
        passwordHash: hashPassword('1234'),
        systemRole: 'admin',
        isActive: true,
        createdAt: nowIso(),
      };
      db.insert(users).values(row).run();
      app.log.info(
        '已自动创建默认管理员账号 admin（初始密码 1234），请登录后立即修改密码。',
      );
    }
  }

  await app.register(cookie, {
    secret: options.sessionSecret ?? process.env.SESSION_SECRET ?? 'task-factory-dev-secret',
  });

  await app.register(multipart, {
    limits: {
      fileSize: 20 * 1024 * 1024,
      files: 1,
    },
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

    const rawCookie = req.cookies?.tf_session;
    if (rawCookie) {
      const unsigned = req.unsignCookie(rawCookie);
      const sid = unsigned.valid ? unsigned.value : null;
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
    }
    return { user: null, method: null };
  }

  function assertSameOrigin(req: FastifyRequest) {
    if (!WRITE_METHODS.has(req.method.toUpperCase())) return;
    const header = req.headers.origin ?? req.headers.referer;
    if (!header) return;
    const origin = normalizeOrigin(String(header));
    const allowed = new Set<string>();
    const publicOrigin = publicUrl ? normalizeOrigin(publicUrl) : null;
    if (publicOrigin) allowed.add(publicOrigin);
    const host = req.headers.host;
    if (host) {
      allowed.add(`${req.protocol}://${host}`.toLowerCase());
    }
    if (!origin || !allowed.has(origin)) {
      throw new ApiError(403, 'CSRF_FORBIDDEN', '请求来源不被允许。');
    }
  }

  await app.register(
    async (api) => {
      api.addHook('preHandler', async (req) => {
        assertSameOrigin(req);
        const { user, method } = resolveUser(req);
        req.currentUser = user;
        req.authMethod = method;
        const cfg = (req.routeOptions?.config ?? {}) as { public?: boolean };
        if (!cfg.public && !user) {
          throw new ApiError(401, 'UNAUTHENTICATED', '登录已失效，请重新登录。');
        }
      });

      // OpenAPI document + Swagger UI (protected by the API auth hook above).
      const spec = buildOpenApiSpec(publicUrl);
      await api.register(swagger, {
        mode: 'static',
        specification: { document: spec as any },
      });
      api.get('/openapi.json', async () => spec);
      await api.register(swaggerUi, {
        routePrefix: '/docs',
        indexPrefix: '/api/v1',
        uiConfig: {
          url: '/api/v1/openapi.json',
          docExpansion: 'list',
          deepLinking: true,
        },
      });

      registerAuthRoutes(api, ctx);
      registerAdminRoutes(api, ctx);
      registerTaskRoutes(api, ctx);
      registerEntryRoutes(api, ctx);
      registerAttachmentRoutes(api, ctx);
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
