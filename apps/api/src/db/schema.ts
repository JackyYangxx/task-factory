import { integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  username: text('username').notNull().unique(),
  name: text('name').notNull(),
  email: text('email'),
  passwordHash: text('password_hash').notNull(),
  systemRole: text('system_role').notNull().default('member'),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  createdAt: text('created_at').notNull(),
});

export const sessions = sqliteTable('sessions', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  expiresAt: text('expires_at').notNull(),
  createdAt: text('created_at').notNull(),
});

export const invites = sqliteTable('invites', {
  id: text('id').primaryKey(),
  code: text('code').notNull().unique(),
  createdBy: text('created_by').notNull(),
  expiresAt: text('expires_at').notNull(),
  usedAt: text('used_at'),
  usedBy: text('used_by'),
  createdAt: text('created_at').notNull(),
});

export const apiTokens = sqliteTable('api_tokens', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  name: text('name').notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  prefix: text('prefix').notNull(),
  lastUsedAt: text('last_used_at'),
  revokedAt: text('revoked_at'),
  createdAt: text('created_at').notNull(),
});

export const tasks = sqliteTable('tasks', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  techSolution: text('tech_solution').notNull().default(''),
  status: text('status').notNull().default('open'),
  priority: text('priority').notNull().default('medium'),
  dueDate: text('due_date'),
  initiatorId: text('initiator_id').notNull(),
  ownerId: text('owner_id'),
  teamSizeTarget: integer('team_size_target'),
  teamNeeds: text('team_needs').notNull().default(''),
  blocked: integer('blocked', { mode: 'boolean' }).notNull().default(false),
  blockedReason: text('blocked_reason').notNull().default(''),
  archivedAt: text('archived_at'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const tags = sqliteTable('tags', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull().unique(),
});

export const taskTags = sqliteTable(
  'task_tags',
  {
    taskId: text('task_id').notNull(),
    tagId: integer('tag_id').notNull(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.taskId, t.tagId] }),
  }),
);

export const taskMembers = sqliteTable(
  'task_members',
  {
    taskId: text('task_id').notNull(),
    userId: text('user_id').notNull(),
    responsibility: text('responsibility').notNull().default(''),
    addedBy: text('added_by').notNull(),
    addedAt: text('added_at').notNull(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.taskId, t.userId] }),
  }),
);

export const taskRepos = sqliteTable('task_repos', {
  id: text('id').primaryKey(),
  taskId: text('task_id').notNull(),
  name: text('name').notNull(),
  url: text('url').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const progressEntries = sqliteTable('progress_entries', {
  id: text('id').primaryKey(),
  taskId: text('task_id').notNull(),
  authorId: text('author_id'),
  type: text('type').notNull(),
  content: text('content').notNull(),
  source: text('source').notNull().default('web'),
  attachmentName: text('attachment_name'),
  editedAt: text('edited_at'),
  deletedAt: text('deleted_at'),
  createdAt: text('created_at').notNull(),
});

export const attachments = sqliteTable('attachments', {
  id: text('id').primaryKey(),
  taskId: text('task_id').notNull(),
  progressEntryId: text('progress_entry_id'),
  uploadedBy: text('uploaded_by').notNull(),
  originalName: text('original_name').notNull(),
  mimeType: text('mime_type').notNull(),
  size: integer('size').notNull(),
  storagePath: text('storage_path').notNull(),
  deletedAt: text('deleted_at'),
  createdAt: text('created_at').notNull(),
});

export const schema = {
  users,
  sessions,
  invites,
  apiTokens,
  tasks,
  tags,
  taskTags,
  taskMembers,
  taskRepos,
  progressEntries,
  attachments,
};
