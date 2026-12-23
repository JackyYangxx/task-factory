import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import { addEntrySchema, updateEntrySchema } from '@task-factory/shared';
import { progressEntries, tasks, taskMembers, users } from '../db/schema.js';
import { requireUser, type Ctx } from '../context.js';
import { ApiError, parseBody } from '../lib/errors.js';
import { newId } from '../lib/crypto.js';
import {
  canWriteEntry,
  isAdmin,
  isOwner,
  isInitiator,
  isMember,
  listEntries,
  nextEntryTime,
  nowIso,
  toEntry,
  toTask,
  type TaskRow,
  type UserRow,
  type EntryRow,
} from '../services.js';

export function registerEntryRoutes(app: FastifyInstance, ctx: Ctx) {
  const { db, sqlite } = ctx;

  function findTask(id: string): TaskRow {
    const row = db.select().from(tasks).where(eq(tasks.id, id)).get() as TaskRow | undefined;
    if (!row) throw new ApiError(404, 'NOT_FOUND', 'Task 不存在或已被删除。');
    return row;
  }

  function findEntry(id: string): EntryRow {
    const row = db
      .select()
      .from(progressEntries)
      .where(eq(progressEntries.id, id))
      .get() as EntryRow | undefined;
    if (!row || row.deletedAt) throw new ApiError(404, 'NOT_FOUND', '进展条目不存在。');
    return row;
  }

  app.get('/tasks/:id/entries', async (req) => {
    requireUser(req);
    const { id } = req.params as { id: string };
    findTask(id);
    const query = req.query as Record<string, string | undefined>;
    const limit = query.limit ? Number(query.limit) : undefined;
    const offset = query.offset ? Number(query.offset) : undefined;
    return { entries: listEntries(sqlite, id, { limit, offset }) };
  });

  app.post('/tasks/:id/entries', async (req, reply) => {
    const user = requireUser(req);
    const { id } = req.params as { id: string };
    const input = parseBody(addEntrySchema, req.body);
    const row = findTask(id);
    const task = toTask(sqlite, row);
    if (!canWriteEntry(user, task)) {
      throw new ApiError(403, 'FORBIDDEN', '只有 Owner、Members、发起人或 Admin 可以记录进展。');
    }
    const ts = nextEntryTime(sqlite);
    const entryRow: EntryRow = {
      id: newId('e'),
      taskId: id,
      authorId: user.id,
      type: input.type,
      content: input.content.trim(),
      source: input.source ?? 'web',
      attachmentName: input.attachmentName ?? null,
      editedAt: null,
      deletedAt: null,
      createdAt: ts,
    };
    const run = sqlite.transaction(() => {
      db.insert(progressEntries).values(entryRow).run();
      if (input.type === 'block') {
        db.update(tasks)
          .set({ blocked: true, blockedReason: entryRow.content, updatedAt: ts })
          .where(eq(tasks.id, id))
          .run();
      } else {
        db.update(tasks).set({ updatedAt: ts }).where(eq(tasks.id, id)).run();
      }
    });
    run();
    return reply.status(201).send({ entry: toEntry(entryRow) });
  });

  app.patch('/entries/:id', async (req) => {
    const user = requireUser(req);
    const { id } = req.params as { id: string };
    const input = parseBody(updateEntrySchema, req.body);
    const entry = findEntry(id);
    if (entry.type === 'system') {
      throw new ApiError(403, 'FORBIDDEN', '系统事件不可编辑。');
    }
    if (entry.authorId !== user.id) {
      throw new ApiError(403, 'FORBIDDEN', '只能编辑自己发布的进展。');
    }
    const at = nowIso();
    const run = sqlite.transaction(() => {
      db.update(progressEntries)
        .set({ content: input.content.trim(), editedAt: at })
        .where(eq(progressEntries.id, id))
        .run();
      db.update(tasks).set({ updatedAt: at }).where(eq(tasks.id, entry.taskId)).run();
    });
    run();
    const updated = findEntry(id);
    return { entry: toEntry(updated) };
  });

  app.delete('/entries/:id', async (req, reply) => {
    const user = requireUser(req);
    const { id } = req.params as { id: string };
    const entry = findEntry(id);
    if (entry.type === 'system') {
      throw new ApiError(403, 'FORBIDDEN', '系统事件不可删除。');
    }
    if (entry.authorId !== user.id) {
      throw new ApiError(403, 'FORBIDDEN', '只能删除自己发布的进展。');
    }
    const at = nowIso();
    const run = sqlite.transaction(() => {
      db.update(progressEntries)
        .set({ deletedAt: at, content: '' })
        .where(eq(progressEntries.id, id))
        .run();
      db.update(tasks).set({ updatedAt: at }).where(eq(tasks.id, entry.taskId)).run();
    });
    run();
    return reply.status(204).send();
  });
}
