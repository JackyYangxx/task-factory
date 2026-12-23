import type { FastifyInstance } from 'fastify';
import { desc, eq } from 'drizzle-orm';
import {
  addMemberSchema,
  claimTaskSchema,
  createTaskSchema,
  moveStatusSchema,
  setOwnerSchema,
  STATUS_LABEL,
  updateMemberSchema,
  updateTaskSchema,
  type TaskStatus,
} from '@task-factory/shared';
import {
  apiTokens,
  progressEntries,
  tasks,
  taskMembers,
  taskRepos,
  taskTags,
  users,
} from '../db/schema.js';
import { requireAdmin, requireUser, type Ctx } from '../context.js';
import { ApiError, parseBody } from '../lib/errors.js';
import { newId } from '../lib/crypto.js';
import {
  ALLOWED_MOVES,
  canAccept,
  canCancelOrArchive,
  canEditTask,
  canManageMembers,
  canMoveStatus,
  canUnblock,
  insertSystemEntry,
  isAdmin,
  nextEntryTime,
  nextTaskId,
  nowIso,
  toPublicUser,
  toTask,
  type TaskRow,
  type UserRow,
} from '../services.js';

export function registerTaskRoutes(app: FastifyInstance, ctx: Ctx) {
  const { db, sqlite } = ctx;

  function findTaskRow(id: string): TaskRow {
    const row = db.select().from(tasks).where(eq(tasks.id, id)).get() as TaskRow | undefined;
    if (!row) throw new ApiError(404, 'NOT_FOUND', 'Task 不存在或已被删除。');
    return row;
  }

  function taskOrThrow(id: string) {
    const row = findTaskRow(id);
    return { row, task: toTask(sqlite, row) };
  }

  function writeTags(taskId: string, tagsToWrite: string[]) {
    sqlite.prepare('DELETE FROM task_tags WHERE task_id = ?').run(taskId);
    const insertTag = sqlite.prepare('INSERT OR IGNORE INTO tags (name) VALUES (?)');
    const getTag = sqlite.prepare('SELECT id FROM tags WHERE name = ?');
    const link = sqlite.prepare('INSERT OR IGNORE INTO task_tags (task_id, tag_id) VALUES (?, ?)');
    for (const name of tagsToWrite) {
      const trimmed = name.trim();
      if (!trimmed) continue;
      insertTag.run(trimmed);
      const tag = getTag.get(trimmed) as { id: number };
      link.run(taskId, tag.id);
    }
  }

  function writeRepos(
    taskId: string,
    repos: { id?: string; name: string; url: string }[],
    replace: boolean,
  ) {
    if (replace) sqlite.prepare('DELETE FROM task_repos WHERE task_id = ?').run(taskId);
    const insert = sqlite.prepare(
      'INSERT INTO task_repos (id, task_id, name, url, sort_order) VALUES (?, ?, ?, ?, ?)',
    );
    repos.forEach((repo, idx) => {
      insert.run(repo.id ?? newId('r'), taskId, repo.name.trim(), repo.url.trim(), idx);
    });
  }

  // ---------------------------------------------------------------- list
  app.get('/tasks', async (req) => {
    requireUser(req);
    const query = req.query as Record<string, string | undefined>;
    const includeArchived = query.includeArchived === '1' || query.includeArchived === 'true';
    const rows = db.select().from(tasks).orderBy(desc(tasks.updatedAt)).all() as TaskRow[];
    const userRows = db.select().from(users).all() as UserRow[];
    const userMap = new Map(userRows.map((u) => [u.id, u]));
    const needle = (query.q ?? '').trim().toLowerCase();

    const result = rows
      .filter((row) => {
        if (!includeArchived && (row.archivedAt || row.status === 'cancelled')) return false;
        return true;
      })
      .map((row) => toTask(sqlite, row))
      .filter((task) => {
        if (needle) {
          const owner = task.ownerId ? userMap.get(task.ownerId) : undefined;
          const hay = `${task.id} ${task.title} ${owner?.name ?? ''}`.toLowerCase();
          if (!hay.includes(needle)) return false;
        }
        if (query.ownerId && task.ownerId !== query.ownerId) return false;
        if (query.tag && !task.tags.includes(query.tag)) return false;
        if (query.priority && task.priority !== query.priority) return false;
        if (query.status && task.status !== query.status) return false;
        return true;
      });

    return { tasks: result };
  });

  // -------------------------------------------------------------- create
  app.post('/tasks', async (req, reply) => {
    const user = requireUser(req);
    const input = parseBody(createTaskSchema, req.body);
    let createdId = '';
    const run = sqlite.transaction(() => {
      const id = nextTaskId(sqlite);
      const at = nowIso();
      db.insert(tasks)
        .values({
          id,
          title: input.title,
          description: input.description ?? '',
          techSolution: input.techSolution ?? '',
          status: 'open',
          priority: input.priority,
          dueDate: input.dueDate ?? null,
          initiatorId: user.id,
          ownerId: null,
          teamSizeTarget: null,
          teamNeeds: '',
          blocked: false,
          blockedReason: '',
          archivedAt: null,
          createdAt: at,
          updatedAt: at,
        })
        .run();
      writeTags(id, input.tags ?? []);
      writeRepos(id, input.repos ?? [], false);
      insertSystemEntry(sqlite, id, `${user.name} 创建了 Task`, at);
      createdId = id;
    });
    run();
    const row = findTaskRow(createdId);
    return reply.status(201).send({ task: toTask(sqlite, row) });
  });

  // -------------------------------------------------------------- detail
  app.get('/tasks/:id', async (req) => {
    requireUser(req);
    const { id } = req.params as { id: string };
    const { task } = taskOrThrow(id);
    return { task };
  });

  // -------------------------------------------------------------- update
  app.patch('/tasks/:id', async (req) => {
    const user = requireUser(req);
    const { id } = req.params as { id: string };
    const { task } = taskOrThrow(id);
    if (!canEditTask(user, task)) {
      throw new ApiError(403, 'FORBIDDEN', '只有 Owner、发起人或 Admin 可以编辑 Task 信息。');
    }
    const input = parseBody(updateTaskSchema, req.body);
    const patch: Partial<TaskRow> = {};
    if (input.title !== undefined) patch.title = input.title;
    if (input.description !== undefined) patch.description = input.description;
    if (input.techSolution !== undefined) patch.techSolution = input.techSolution;
    if (input.priority !== undefined) patch.priority = input.priority;
    if (input.dueDate !== undefined) patch.dueDate = input.dueDate ?? null;
    patch.updatedAt = nowIso();
    const run = sqlite.transaction(() => {
      db.update(tasks).set(patch).where(eq(tasks.id, id)).run();
      if (input.tags !== undefined) writeTags(id, input.tags);
      if (input.repos !== undefined) writeRepos(id, input.repos, true);
    });
    run();
    return { task: toTask(sqlite, findTaskRow(id)) };
  });

  // --------------------------------------------------------------- claim
  app.post('/tasks/:id/claim', async (req) => {
    const user = requireUser(req);
    const { id } = req.params as { id: string };
    const input = parseBody(claimTaskSchema, req.body ?? {});
    const { task } = taskOrThrow(id);
    if (task.status !== 'open' || task.ownerId) {
      throw new ApiError(409, 'STATE_CONFLICT', '该 Task 已被认领或当前状态不可认领。');
    }
    const run = sqlite.transaction(() => {
      db.update(tasks)
        .set({
          ownerId: user.id,
          status: 'forming',
          teamSizeTarget: input.teamSizeTarget ?? null,
          teamNeeds: (input.teamNeeds ?? '').trim(),
        })
        .where(eq(tasks.id, id))
        .run();
      insertSystemEntry(sqlite, id, `${user.name} 认领了 Task 并切换状态为「组队中」`);
    });
    run();
    return { task: toTask(sqlite, findTaskRow(id)) };
  });

  // -------------------------------------------------------------- status
  app.post('/tasks/:id/status', async (req) => {
    const user = requireUser(req);
    const { id } = req.params as { id: string };
    const input = parseBody(moveStatusSchema, req.body);
    const { row, task } = taskOrThrow(id);
    if (row.archivedAt) throw new ApiError(409, 'STATE_CONFLICT', '已归档的 Task 不能变更状态。');
    const target = input.status as TaskStatus;
    if (!canMoveStatus(user, task, target)) {
      if (!ALLOWED_MOVES[task.status].includes(target)) {
        throw new ApiError(409, 'STATE_CONFLICT', '当前状态不能直接流转到目标状态。');
      }
      if (target === 'done') {
        throw new ApiError(403, 'FORBIDDEN', '仅发起人或 Admin 可以验收通过。');
      }
      if (task.status === 'in_review' && target === 'in_progress') {
        throw new ApiError(403, 'FORBIDDEN', '仅发起人或 Admin 可以打回待验收的 Task。');
      }
      throw new ApiError(403, 'FORBIDDEN', '当前账号无权执行该状态流转。');
    }
    const from = task.status;
    let msg = `${user.name} 将状态切换为「${STATUS_LABEL[target]}」`;
    if (target === 'in_progress' && from === 'in_review') msg = `${user.name} 将 Task 打回「进行中」`;
    if (target === 'in_progress' && from === 'forming') {
      msg = `${user.name} 开始执行 Task，状态切换为「进行中」`;
    }
    if (target === 'in_review') msg = `${user.name} 提交验收，状态切换为「待验收」`;
    if (target === 'done') msg = `${user.name} 验收通过，Task 已完成`;
    if (target === 'forming') msg = `${user.name} 将状态退回「组队中」`;

    const run = sqlite.transaction(() => {
      db.update(tasks).set({ status: target }).where(eq(tasks.id, id)).run();
      insertSystemEntry(sqlite, id, msg);
    });
    run();
    return { task: toTask(sqlite, findTaskRow(id)) };
  });

  // -------------------------------------------------------- cancel/archive
  app.post('/tasks/:id/cancel', async (req) => {
    const user = requireUser(req);
    const { id } = req.params as { id: string };
    const { task } = taskOrThrow(id);
    if (!canCancelOrArchive(user, task)) {
      throw new ApiError(403, 'FORBIDDEN', '只有 Owner、发起人或 Admin 可以取消 Task。');
    }
    if (task.status === 'done' || task.status === 'cancelled') {
      throw new ApiError(409, 'STATE_CONFLICT', '该 Task 已结束，无法取消。');
    }
    const run = sqlite.transaction(() => {
      db.update(tasks).set({ status: 'cancelled' }).where(eq(tasks.id, id)).run();
      insertSystemEntry(sqlite, id, `${user.name} 取消了 Task`);
    });
    run();
    return { task: toTask(sqlite, findTaskRow(id)) };
  });

  app.post('/tasks/:id/archive', async (req) => {
    const user = requireUser(req);
    const { id } = req.params as { id: string };
    const { task } = taskOrThrow(id);
    if (!canCancelOrArchive(user, task)) {
      throw new ApiError(403, 'FORBIDDEN', '只有 Owner、发起人或 Admin 可以归档 Task。');
    }
    if (task.archivedAt) {
      return { task };
    }
    if (task.status !== 'done' && task.status !== 'cancelled') {
      throw new ApiError(409, 'STATE_CONFLICT', '仅已完成或已取消的 Task 可以归档。');
    }
    const at = nowIso();
    const run = sqlite.transaction(() => {
      db.update(tasks).set({ archivedAt: at, updatedAt: at }).where(eq(tasks.id, id)).run();
      insertSystemEntry(sqlite, id, `${user.name} 归档了 Task`, at);
    });
    run();
    return { task: toTask(sqlite, findTaskRow(id)) };
  });

  app.post('/tasks/:id/unblock', async (req) => {
    const user = requireUser(req);
    const { id } = req.params as { id: string };
    const { task } = taskOrThrow(id);
    if (!canUnblock(user, task)) {
      throw new ApiError(403, 'FORBIDDEN', '只有 Owner、发起人或 Admin 可以解除阻塞。');
    }
    if (!task.blocked) throw new ApiError(409, 'STATE_CONFLICT', '当前 Task 未处于阻塞状态。');
    const run = sqlite.transaction(() => {
      db.update(tasks)
        .set({ blocked: false, blockedReason: '' })
        .where(eq(tasks.id, id))
        .run();
      insertSystemEntry(sqlite, id, `${user.name} 解除了阻塞`);
    });
    run();
    return { task: toTask(sqlite, findTaskRow(id)) };
  });

  // --------------------------------------------------------------- owner
  app.post('/tasks/:id/owner', async (req) => {
    const admin = requireAdmin(req);
    const { id } = req.params as { id: string };
    const input = parseBody(setOwnerSchema, req.body);
    const { task } = taskOrThrow(id);
    if (task.status === 'done' || task.status === 'cancelled') {
      throw new ApiError(409, 'STATE_CONFLICT', '已结束的 Task 不能更换 Owner。');
    }
    if (input.ownerId === null) {
      const run = sqlite.transaction(() => {
        db.update(tasks)
          .set({ ownerId: null, status: 'open' })
          .where(eq(tasks.id, id))
          .run();
        insertSystemEntry(sqlite, id, `${admin.name} 将 Task 重新设为「待认领」`);
      });
      run();
      return { task: toTask(sqlite, findTaskRow(id)) };
    }
    const next = db.select().from(users).where(eq(users.id, input.ownerId)).get() as
      | UserRow
      | undefined;
    if (!next || !next.isActive) throw new ApiError(404, 'NOT_FOUND', '成员不存在或已停用。');
    if (task.ownerId === next.id) {
      return { task: toTask(sqlite, findTaskRow(id)) };
    }
    const prev = task.ownerId
      ? (db.select().from(users).where(eq(users.id, task.ownerId)).get() as UserRow | undefined)
      : undefined;
    const run = sqlite.transaction(() => {
      db.update(tasks)
        .set({
          ownerId: next.id,
          ...(task.status === 'open' ? { status: 'forming' } : {}),
        })
        .where(eq(tasks.id, id))
        .run();
      // Owner must not remain in task_members.
      sqlite.prepare('DELETE FROM task_members WHERE task_id = ? AND user_id = ?').run(id, next.id);
      insertSystemEntry(
        sqlite,
        id,
        prev
          ? `${admin.name} 将 Owner 从 ${prev.name} 变更为 ${next.name}`
          : `${admin.name} 指派 ${next.name} 为 Owner`,
      );
    });
    run();
    return { task: toTask(sqlite, findTaskRow(id)) };
  });

  // ------------------------------------------------------------- members
  app.post('/tasks/:id/members', async (req) => {
    const user = requireUser(req);
    const { id } = req.params as { id: string };
    const input = parseBody(addMemberSchema, req.body);
    const { task } = taskOrThrow(id);
    if (!canManageMembers(user, task)) {
      throw new ApiError(403, 'FORBIDDEN', '只有 Owner 或 Admin 可以添加成员。');
    }
    const target = db.select().from(users).where(eq(users.id, input.userId)).get() as
      | UserRow
      | undefined;
    if (!target || !target.isActive) throw new ApiError(404, 'NOT_FOUND', '成员不存在或已停用。');
    if (task.ownerId === target.id) {
      throw new ApiError(409, 'STATE_CONFLICT', 'Owner 无需重复添加为 Member。');
    }
    if (task.members.some((m) => m.userId === target.id)) {
      throw new ApiError(409, 'STATE_CONFLICT', '该成员已在团队中。');
    }
    const run = sqlite.transaction(() => {
      db.insert(taskMembers)
        .values({
          taskId: id,
          userId: target.id,
          responsibility: (input.responsibility ?? '').trim(),
          addedBy: user.id,
          addedAt: nowIso(),
        })
        .run();
      insertSystemEntry(sqlite, id, `${user.name} 将 ${target.name} 添加为协作 Member`);
    });
    run();
    return { task: toTask(sqlite, findTaskRow(id)) };
  });

  app.patch('/tasks/:id/members/:userId', async (req) => {
    const user = requireUser(req);
    const { id, userId } = req.params as { id: string; userId: string };
    const input = parseBody(updateMemberSchema, req.body);
    const { task } = taskOrThrow(id);
    if (!canManageMembers(user, task)) {
      throw new ApiError(403, 'FORBIDDEN', '只有 Owner 或 Admin 可以修改分工说明。');
    }
    if (!task.members.some((m) => m.userId === userId)) {
      throw new ApiError(404, 'NOT_FOUND', '该成员不在团队中。');
    }
    sqlite
      .prepare('UPDATE task_members SET responsibility = ? WHERE task_id = ? AND user_id = ?')
      .run((input.responsibility ?? '').trim(), id, userId);
    sqlite.prepare('UPDATE tasks SET updated_at = ? WHERE id = ?').run(nowIso(), id);
    return { task: toTask(sqlite, findTaskRow(id)) };
  });

  app.delete('/tasks/:id/members/:userId', async (req) => {
    const user = requireUser(req);
    const { id, userId } = req.params as { id: string; userId: string };
    const { task } = taskOrThrow(id);
    if (!canManageMembers(user, task)) {
      throw new ApiError(403, 'FORBIDDEN', '只有 Owner 或 Admin 可以移除成员。');
    }
    if (!task.members.some((m) => m.userId === userId)) {
      throw new ApiError(404, 'NOT_FOUND', '该成员不在团队中。');
    }
    const target = db.select().from(users).where(eq(users.id, userId)).get() as
      | UserRow
      | undefined;
    const run = sqlite.transaction(() => {
      sqlite.prepare('DELETE FROM task_members WHERE task_id = ? AND user_id = ?').run(id, userId);
      insertSystemEntry(sqlite, id, `${user.name} 将 ${target?.name ?? '成员'} 移出协作 Member`);
    });
    run();
    return { task: toTask(sqlite, findTaskRow(id)) };
  });

  // --------------------------------------------------------------- leave
  app.post('/tasks/:id/leave', async (req) => {
    const user = requireUser(req);
    const { id } = req.params as { id: string };
    const { task } = taskOrThrow(id);
    if (task.ownerId === user.id) {
      throw new ApiError(409, 'STATE_CONFLICT', 'Owner 不能退出协作，请先由 Admin 转让 Owner。');
    }
    if (!task.members.some((m) => m.userId === user.id)) {
      throw new ApiError(403, 'FORBIDDEN', '你不是该 Task 的协作 Member。');
    }
    const run = sqlite.transaction(() => {
      sqlite.prepare('DELETE FROM task_members WHERE task_id = ? AND user_id = ?').run(id, user.id);
      insertSystemEntry(sqlite, id, `${user.name} 退出了协作 Member`);
    });
    run();
    return { task: toTask(sqlite, findTaskRow(id)) };
  });
}
