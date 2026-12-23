import { createReadStream, existsSync, statSync, writeFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import { attachments, tasks } from '../db/schema.js';
import { requireUser, type Ctx } from '../context.js';
import { ApiError } from '../lib/errors.js';
import { newId } from '../lib/crypto.js';
import { nowIso, toAttachment, type AttachmentRow, type TaskRow } from '../services.js';

export const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;

export const ALLOWED_ATTACHMENT_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/plain',
  'text/markdown',
  'application/zip',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
]);

function sanitizeExtension(originalName: string): string {
  const ext = extname(originalName).toLowerCase();
  return /^\.[a-z0-9]{1,10}$/.test(ext) ? ext : '';
}

function encodeRfc5987(value: string): string {
  return encodeURIComponent(value).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function asciiFallbackFilename(name: string): string {
  const cleaned = basename(name).replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return cleaned || 'download';
}

function rowFromRaw(r: Record<string, unknown>): AttachmentRow {
  return {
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
  };
}

export function registerAttachmentRoutes(app: FastifyInstance, ctx: Ctx) {
  const { db, sqlite, uploadsDir } = ctx;

  app.post('/tasks/:id/attachments', async (req, reply) => {
    const user = requireUser(req);
    const { id } = req.params as { id: string };
    const task = db.select().from(tasks).where(eq(tasks.id, id)).get() as TaskRow | undefined;
    if (!task) throw new ApiError(404, 'NOT_FOUND', 'Task 不存在或已被删除。');

    let part;
    try {
      part = await req.file();
    } catch (err) {
      const code = (err as { code?: string }).code;
      if (code === 'FST_REQ_FILE_TOO_LARGE' || (err as { statusCode?: number }).statusCode === 413) {
        throw new ApiError(413, 'PAYLOAD_TOO_LARGE', '上传文件超过 20MB 上限。');
      }
      throw err;
    }
    if (!part) {
      throw new ApiError(400, 'VALIDATION', '请选择要上传的文件（字段名 file）。');
    }
    try {
      if (!ALLOWED_ATTACHMENT_MIME_TYPES.has(part.mimetype)) {
        part.file.resume();
        throw new ApiError(400, 'VALIDATION', '不支持的文件类型。');
      }
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of part.file) {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        size += buf.length;
        if (size > MAX_ATTACHMENT_BYTES) {
          throw new ApiError(413, 'PAYLOAD_TOO_LARGE', '上传文件超过 20MB 上限。');
        }
        chunks.push(buf);
      }
      if (part.file.truncated) {
        throw new ApiError(413, 'PAYLOAD_TOO_LARGE', '上传文件超过 20MB 上限。');
      }
      const originalName = basename(part.filename || 'file').slice(0, 255) || 'file';
      const idSuffix = newId('att');
      const filename = `${idSuffix}${sanitizeExtension(originalName)}`;
      const filePath = join(uploadsDir, filename);
      const data = Buffer.concat(chunks);
      writeFileSync(filePath, data);
      const at = nowIso();
      const row: AttachmentRow = {
        id: idSuffix,
        taskId: id,
        progressEntryId: null,
        uploadedBy: user.id,
        originalName,
        mimeType: part.mimetype,
        size: data.length,
        storagePath: filename,
        deletedAt: null,
        createdAt: at,
      };
      db.insert(attachments).values(row).run();
      sqlite.prepare('UPDATE tasks SET updated_at = ? WHERE id = ?').run(at, id);
      return reply.status(201).send({ attachment: toAttachment(row) });
    } catch (err) {
      if ((err as { code?: string }).code === 'FST_REQ_FILE_TOO_LARGE') {
        throw new ApiError(413, 'PAYLOAD_TOO_LARGE', '上传文件超过 20MB 上限。');
      }
      throw err;
    }
  });

  app.get('/attachments/:id', async (req, reply) => {
    requireUser(req);
    const { id } = req.params as { id: string };
    const raw = sqlite
      .prepare('SELECT * FROM attachments WHERE id = ? AND deleted_at IS NULL')
      .get(id) as Record<string, unknown> | undefined;
    if (!raw) throw new ApiError(404, 'NOT_FOUND', '附件不存在或已被删除。');
    const row = rowFromRaw(raw);
    const filePath = join(uploadsDir, basename(row.storagePath));
    if (!existsSync(filePath)) {
      throw new ApiError(404, 'NOT_FOUND', '附件文件不存在。');
    }
    const inline =
      row.mimeType.startsWith('image/') || row.mimeType === 'application/pdf';
    const disposition = inline ? 'inline' : 'attachment';
    reply
      .header('Content-Type', row.mimeType)
      .header(
        'Content-Disposition',
        `${disposition}; filename="${asciiFallbackFilename(row.originalName)}"; filename*=UTF-8''${encodeRfc5987(row.originalName)}`,
      )
      .header('Content-Length', String(statSync(filePath).size))
      .header('X-Content-Type-Options', 'nosniff');
    return reply.send(createReadStream(filePath));
  });
}
