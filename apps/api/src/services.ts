import type {
  ApiToken,
  Attachment,
  EntrySource,
  EntryType,
  Invite,
  Priority,
  ProgressEntry,
  Task,
  TaskMember,
  TaskStatus,
  User,
} from '@task-factory/shared';
import type { Sqlite } from './db/client.js';
import { newId } from './lib/crypto.js';

export type UserRow = {
  id: string;
  username: string;
  name: string;
  email: string | null;
  passwordHash: string;
  systemRole: string;
  isActive: boolean;
  createdAt: string;
};

export type TaskRow = {
  id: string;
  title: string;
  description: string;
  techSolution: string;
  status: string;
  priority: string;
  dueDate: string | null;
  initiatorId: string;
  ownerId: string | null;
  teamSizeTarget: number | null;
  teamNeeds: string;
  blocked: boolean;
  blockedReason: string;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type EntryRow = {
  id: string;
  taskId: string;
  authorId: string | null;
  type: string;
  content: string;
  source: string;
  attachmentName: string | null;
  editedAt: string | null;
  deletedAt: string | null;
  createdAt: string;
};

export type TokenRow = {
  id: string;
  userId: string;
  name: string;
  tokenHash: string;
  prefix: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
};

export type AttachmentRow = {
  id: string;
  taskId: string;
  progressEntryId: string | null;
  uploadedBy: string;
  originalName: string;
  mimeType: string;
  size: number;
  storagePath: string;
  deletedAt: string | null;
  createdAt: string;
};

export type InviteRow = {
  id: string;
  code: string;
  createdBy: string;
  expiresAt: string;
  usedAt: string | null;
  usedBy: string | null;
  createdAt: string;
};

export function nowIso(): string {
  return new Date().toISOString();
}

export function toPublicUser(row: UserRow): User {
  return {
    id: row.id,
    username: row.username,
    name: row.name,
    ...(row.email ? { email: row.email } : {}),
    systemRole: row.systemRole === 'admin' ? 'admin' : 'member',
    isActive: !!row.isActive,
    createdAt: row.createdAt,
  };
}

export function toPublicToken(row: TokenRow): ApiToken {
  return {
    id: row.id,
    userId: row.userId,
    name: row.name,
    prefix: row.prefix,
    lastUsedAt: row.lastUsedAt,
    revokedAt: row.revokedAt,
    createdAt: row.createdAt,
  };
}

export function toInvite(row: InviteRow): Invite {
  return {
    id: row.id,
    code: row.code,
    createdBy: row.createdBy,
    expiresAt: row.expiresAt,
    usedAt: row.usedAt,
    usedBy: row.usedBy,
    createdAt: row.createdAt,
  };
}

export function toAttachment(row: AttachmentRow): Attachment {
  return {
    id: row.id,
    taskId: row.taskId,
    originalName: row.originalName,
    mimeType: row.mimeType,
    size: row.size,
    createdAt: row.createdAt,
  };
}

export function toEntry(row: EntryRow, attachments: Attachment[] = []): ProgressEntry {
  return {
    id: row.id,
    taskId: row.taskId,
    authorId: row.authorId,
    type: row.type as EntryType,
    content: row.content,
    source: row.source as EntrySource,
    attachmentName: row.attachmentName,
    attachments,
    editedAt: row.editedAt,
    deletedAt: row.deletedAt,
    createdAt: row.createdAt,
  };
}

function mapEntryRow(r: Record<string, unknown>): EntryRow {
  return {
    id: r.id as string,
    taskId: r.task_id as string,
    authorId: (r.author_id as string | null) ?? null,
    type: r.type as string,
    content: r.content as string,
    source: r.source as string,
    attachmentName: (r.attachment_name as string | null) ?? null,
    editedAt: (r.edited_at as string | null) ?? null,
    deletedAt: (r.deleted_at as string | null) ?? null,
    createdAt: r.created_at as string,
  };
}

export function listAttachmentsByEntry(
  sqlite: Sqlite,
  entryIds: string[],
): Map<string, Attachment[]> {
  const map = new Map<string, Attachment[]>();
  if (entryIds.length === 0) return map;
  const placeholders = entryIds.map(() => '?').join(',');
  const rows = sqlite
    .prepare(
      `SELECT * FROM attachments
       WHERE progress_entry_id IN (${placeholders}) AND deleted_at IS NULL
       ORDER BY created_at, rowid`,
    )
    .all(...entryIds) as Record<string, unknown>[];
  for (const r of rows) {
    const row: AttachmentRow = {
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
    const key = row.progressEntryId as string;
    const list = map.get(key) ?? [];
    list.push(toAttachment(row));
    map.set(key, list);
  }
  return map;
}

export function toTask(sqlite: Sqlite, row: TaskRow): Task {
  const tags = (
    sqlite
      .prepare(
        `SELECT t.name AS name FROM task_tags tt JOIN tags t ON t.id = tt.tag_id
         WHERE tt.task_id = ? ORDER BY tt.rowid`,
      )
      .all(row.id) as { name: string }[]
  ).map((r) => r.name);

  const repos = sqlite
    .prepare(
      'SELECT id, name, url FROM task_repos WHERE task_id = ? ORDER BY sort_order, rowid',
    )
    .all(row.id) as { id: string; name: string; url: string }[];

  const members = (
    sqlite
      .prepare(
        'SELECT user_id AS userId, responsibility FROM task_members WHERE task_id = ? ORDER BY added_at, rowid',
      )
      .all(row.id) as TaskMember[]
  ).map((m) => ({ userId: m.userId, responsibility: m.responsibility }));

  return {
    id: row.id,
    title: row.title,
    description: row.description,
    techSolution: row.techSolution,
    status: row.status as TaskStatus,
    priority: row.priority as Priority,
    dueDate: row.dueDate,
    initiatorId: row.initiatorId,
    ownerId: row.ownerId,
    teamSizeTarget: row.teamSizeTarget,
    teamNeeds: row.teamNeeds,
    blocked: !!row.blocked,
    blockedReason: row.blockedReason,
    archivedAt: row.archivedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    tags,
    repos,
    members,
  };
}

export function listEntries(
  sqlite: Sqlite,
  taskId: string,
  opts: { limit?: number; offset?: number } = {},
): ProgressEntry[] {
  const rawLimit = opts.limit ?? 20;
  const safeLimit = Number.isFinite(rawLimit) ? rawLimit : 20;
  const rawOffset = opts.offset ?? 0;
  const safeOffset = Number.isFinite(rawOffset) ? rawOffset : 0;
  const limit = Math.min(Math.max(Math.trunc(safeLimit), 1), 500);
  const offset = Math.max(Math.trunc(safeOffset), 0);
  const rows = sqlite
    .prepare(
      `SELECT * FROM progress_entries
       WHERE task_id = ? AND deleted_at IS NULL
       ORDER BY created_at DESC LIMIT ? OFFSET ?`,
    )
    .all(taskId, limit, offset) as Record<string, unknown>[];
  const entries = rows.map((r) => mapEntryRow(r));
  const attachmentsByEntry = listAttachmentsByEntry(
    sqlite,
    entries.map((e) => e.id),
  );
  return entries.map((e) => toEntry(e, attachmentsByEntry.get(e.id) ?? []));
}

export function nextEntryTime(sqlite: Sqlite, preferred = nowIso()): string {
  const row = sqlite
    .prepare('SELECT MAX(created_at) AS maxCreated FROM progress_entries')
    .get() as { maxCreated: string | null };
  let max = new Date(preferred).getTime();
  const existing = row.maxCreated ? new Date(row.maxCreated).getTime() : 0;
  if (existing >= max) max = existing + 1;
  return new Date(max).toISOString();
}

export function insertSystemEntry(
  sqlite: Sqlite,
  taskId: string,
  content: string,
  preferred?: string,
): ProgressEntry {
  const ts = nextEntryTime(sqlite, preferred);
  const id = newId('e');
  sqlite
    .prepare(
      `INSERT INTO progress_entries
       (id, task_id, author_id, type, content, source, edited_at, deleted_at, created_at)
       VALUES (?, ?, NULL, 'system', ?, 'system', NULL, NULL, ?)`,
    )
    .run(id, taskId, content, ts);
  sqlite.prepare('UPDATE tasks SET updated_at = ? WHERE id = ?').run(ts, taskId);
  return {
    id,
    taskId,
    authorId: null,
    type: 'system',
    content,
    source: 'system',
    attachmentName: null,
    attachments: [],
    editedAt: null,
    deletedAt: null,
    createdAt: ts,
  };
}

export function nextTaskId(sqlite: Sqlite): string {
  const row = sqlite
    .prepare(
      "SELECT MAX(CAST(SUBSTR(id, 4) AS INTEGER)) AS m FROM tasks WHERE id LIKE 'TF-%'",
    )
    .get() as { m: number | null };
  const next = (row.m ?? 100) + 1;
  return `TF-${next}`;
}

// ------------------------------------------------------------ permissions

export function isAdmin(user: User): boolean {
  return user.systemRole === 'admin';
}

export function isOwner(user: User, task: Task): boolean {
  return task.ownerId === user.id;
}

export function isInitiator(user: User, task: Task): boolean {
  return task.initiatorId === user.id;
}

export function isMember(user: User, task: Task): boolean {
  return task.members.some((m) => m.userId === user.id);
}

export function canEditTask(user: User, task: Task): boolean {
  return isAdmin(user) || isOwner(user, task) || isInitiator(user, task);
}

export function canManageMembers(user: User, task: Task): boolean {
  return isAdmin(user) || isOwner(user, task);
}

export function canAccept(user: User, task: Task): boolean {
  return isAdmin(user) || isInitiator(user, task);
}

export function canCancelOrArchive(user: User, task: Task): boolean {
  return isAdmin(user) || isOwner(user, task) || isInitiator(user, task);
}

export function canWriteEntry(user: User, task: Task): boolean {
  return (
    isAdmin(user) || isOwner(user, task) || isInitiator(user, task) || isMember(user, task)
  );
}

export function canUnblock(user: User, task: Task): boolean {
  return isAdmin(user) || isOwner(user, task) || isInitiator(user, task);
}

export const ALLOWED_MOVES: Record<TaskStatus, TaskStatus[]> = {
  // open -> forming is only possible through claim or Admin owner assignment.
  open: [],
  forming: ['in_progress'],
  in_progress: ['forming', 'in_review'],
  in_review: ['in_progress', 'done'],
  done: [],
  cancelled: [],
};

export function canMoveStatus(user: User, task: Task, target: TaskStatus): boolean {
  if (target === task.status) return false;
  if (!ALLOWED_MOVES[task.status].includes(target)) return false;
  if (target === 'done') {
    return task.status === 'in_review' && canAccept(user, task);
  }
  if (task.status === 'in_review' && target === 'in_progress') {
    // 打回 (reject) is reserved for the initiator or an Admin — not the Owner.
    return canAccept(user, task);
  }
  if (target === 'in_review') {
    return isAdmin(user) || isOwner(user, task);
  }
  if (target === 'in_progress' && task.status === 'forming') {
    return isAdmin(user) || isOwner(user, task);
  }
  if (target === 'forming') {
    return isAdmin(user) || isOwner(user, task);
  }
  return false;
}
