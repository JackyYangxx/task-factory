import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import { addEntrySchema, updateEntrySchema, type EntrySource } from '@task-factory/shared';
import { attachments, progressEntries, tasks, users } from '../db/schema.js';
import { requireUser, type Ctx } from '../context.js';
import { ApiError, parseBody } from '../lib/errors.js';
import { newId } from '../lib/crypto.js';
import {
  canWriteEntry,
  listAttachmentsByEntry,
  listEntries,
  nextEntryTime,
  nowIso,
  toAttachment,
  toEntry,
  toTask,
  type AttachmentRow,
  type EntryRow,
  type TaskRow,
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

  function attachmentsForEntry(entryId: string) {
    return listAttachmentsByEntry(sqlite, [entryId]).get(entryId) ?? [];
  }

  app.get('/tasks/:id/entries', async (req) => {
    requireUser(req);
    const { id } = req.params as { id: string };
    findTask(id);
    const query = req.query as Record<string, string | undefined>;
    const rawLimit = query.limit !== undefined ? Number(query.limit) : undefined;
    const rawOffset = query.offset !== undefined ? Number(query.offset) : undefined;
    const limit = rawLimit !== undefined && Number.isFinite(rawLimit) ? rawLimit : undefined;
    const offset = rawOffset !== undefined && Number.isFinite(rawOffset) ? rawOffset : undefined;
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

    // Derive source server-side so clients cannot spoof web/system/other origins.
    // Cookie sessions are always 'web'; Bearer tokens default to 'api' and may
    // declare 'cli' or 'mcp'. 'system' is never accepted from clients.
    let source: EntrySource = 'web';
    if (req.authMethod === 'bearer') {
      source = input.source ?? 'api';
    }

    const requestedAttachmentIds = Array.from(new Set(input.attachmentIds ?? []));
    let boundRows: AttachmentRow[] = [];
    if (requestedAttachmentIds.length > 0) {
      const placeholders = requestedAttachmentIds.map(() => '?').join(',');
      const rawRows = sqlite
        .prepare(
          `SELECT * FROM attachments
           WHERE id IN (${placeholders})
             AND task_id = ?
             AND deleted_at IS NULL
             AND progress_entry_id IS NULL`,
        )
        .all(...requestedAttachmentIds, id) as Record<string, unknown>[];
      const normalized = rawRows.map((r): AttachmentRow => ({
        id: r.id as string,
        taskId: r.task_id as string,
        progressEntryId: (r.progress_entry_id as string | null) ?? null,
        uploadedBy: r.uploaded_by as string,
        originalName: r.original_name as string,
        mimeType: r.mime_type as string,
        size: r.size as number,
        storagePath: r.storage_path as string,
        deletedAt: (r.deleted_at as string | null) ?? null,
        createdAt: r.created_at as string,
      }));
      boundRows = normalized;
      if (boundRows.length !== requestedAttachmentIds.length) {
        throw new ApiError(
          400,
          'VALIDATION',
          '附件不存在、不属于当前 Task 或已被绑定到其他条目。',
        );
      }
      const order = new Map(requestedAttachmentIds.map((aid, idx) => [aid, idx]));
      boundRows.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
    }

    const ts = nextEntryTime(sqlite);
    const entryRow: EntryRow = {
      id: newId('e'),
      taskId: id,
      authorId: user.id,
      type: input.type,
      content: input.content.trim(),
      source,
      attachmentName: input.attachmentName ?? null,
      editedAt: null,
      deletedAt: null,
      createdAt: ts,
    };
    const run = sqlite.transaction(() => {
      db.insert(progressEntries).values(entryRow).run();
      for (const attachment of boundRows) {
        sqlite
          .prepare(
            'UPDATE attachments SET progress_entry_id = ? WHERE id = ? AND progress_entry_id IS NULL',
          )
          .run(entryRow.id, attachment.id);
      }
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
    return reply
      .status(201)
      .send({ entry: toEntry(entryRow, boundRows.map(toAttachment)) });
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
    return { entry: toEntry(updated, attachmentsForEntry(updated.id)) };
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
      // Soft-delete associated attachments; keep files on disk for audit.
      sqlite
        .prepare(
          'UPDATE attachments SET deleted_at = ? WHERE progress_entry_id = ? AND deleted_at IS NULL',
        )
        .run(at, id);
      db.update(tasks).set({ updatedAt: at }).where(eq(tasks.id, entry.taskId)).run();
    });
    run();
    return reply.status(204).send();
  });
}
