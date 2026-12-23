import type { FastifyRequest } from 'fastify';
import type { User } from '@task-factory/shared';
import type { Db, Sqlite } from './db/client.js';
import { ApiError } from './lib/errors.js';

export interface Ctx {
  db: Db;
  sqlite: Sqlite;
  uploadsDir: string;
  publicUrl?: string;
}

declare module 'fastify' {
  interface FastifyRequest {
    currentUser: User | null;
    authMethod: 'cookie' | 'bearer' | null;
  }
}

export function requireUser(req: FastifyRequest): User {
  if (!req.currentUser) {
    throw new ApiError(401, 'UNAUTHENTICATED', '登录已失效，请重新登录。');
  }
  return req.currentUser;
}

export function requireAdmin(req: FastifyRequest): User {
  const user = requireUser(req);
  if (user.systemRole !== 'admin') {
    throw new ApiError(403, 'FORBIDDEN', '仅 Admin 可以执行该操作。');
  }
  return user;
}
