import { ApiError, request } from './http';
import { resetSnapshotLoggedOut, setSnapshot } from './db';
import type {
  ApiToken,
  Attachment,
  Db,
  EntrySource,
  EntryType,
  Invite,
  Priority,
  ProgressEntry,
  Repo,
  Task,
  TaskStatus,
  User,
} from './types';

export { ApiError };

// ---------------------------------------------------------------- queries / snapshot

let refreshInFlight: Promise<void> | null = null;

async function doRefreshAll(): Promise<void> {
  try {
    const me = await request<{ user: User }>('GET', '/auth/me');
    const user = me.user;

    const [usersRes, tasksRes] = await Promise.all([
      request<{ users: User[] }>('GET', '/users'),
      request<{ tasks: Task[] }>('GET', '/tasks?includeArchived=1'),
    ]);
    const tasks = tasksRes.tasks;

    const entriesArrays = await Promise.all(
      tasks.map((t) =>
        request<{ entries: ProgressEntry[] }>(
          'GET',
          `/tasks/${encodeURIComponent(t.id)}/entries?limit=200`,
        ).then((r) => r.entries),
      ),
    );

    const [tokensRes, invitesRes] = await Promise.all([
      user.systemRole === 'admin'
        ? request<{ tokens: ApiToken[] }>('GET', '/admin/tokens')
        : request<{ tokens: ApiToken[] }>('GET', '/tokens'),
      user.systemRole === 'admin'
        ? request<{ invites: Invite[] }>('GET', '/invites')
        : Promise.resolve({ invites: [] as Invite[] }),
    ]);

    setSnapshot({
      ready: true,
      currentUser: user,
      users: usersRes.users,
      tasks,
      entries: entriesArrays.flat(),
      invites: invitesRes.invites,
      apiTokens: tokensRes.tokens,
    });
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) {
      resetSnapshotLoggedOut();
      return;
    }
    throw e;
  }
}

export function refreshAll(): Promise<void> {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = doRefreshAll().finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}

export function visibleEntries(db: Db, taskId: string): ProgressEntry[] {
  return db.entries
    .filter((e) => e.taskId === taskId && !e.deletedAt)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export function latestEntry(db: Db, taskId: string): ProgressEntry | null {
  const entries = visibleEntries(db, taskId).filter((e) => e.type !== 'system');
  return entries[0] ?? null;
}

// ---------------------------------------------------------------- permission helpers (UI hints)

export function isAdmin(user: User | null): boolean {
  return !!user && user.systemRole === 'admin';
}

export function isTaskOwner(user: User | null, task: Task): boolean {
  return !!user && task.ownerId === user.id;
}

export function isTaskMember(user: User | null, task: Task): boolean {
  return !!user && task.members.some((m) => m.userId === user.id);
}

export function isTaskInitiator(user: User | null, task: Task): boolean {
  return !!user && task.initiatorId === user.id;
}

export function canEditTask(user: User | null, task: Task): boolean {
  if (!user) return false;
  return isAdmin(user) || isTaskOwner(user, task) || isTaskInitiator(user, task);
}

export function canManageMembers(user: User | null, task: Task): boolean {
  if (!user) return false;
  return isAdmin(user) || isTaskOwner(user, task);
}

export function canAccept(user: User | null, task: Task): boolean {
  if (!user) return false;
  return isAdmin(user) || isTaskInitiator(user, task);
}

export function canCancelOrArchive(user: User | null, task: Task): boolean {
  if (!user) return false;
  return isAdmin(user) || isTaskOwner(user, task) || isTaskInitiator(user, task);
}

export function canWriteEntry(user: User | null, task: Task): boolean {
  if (!user) return false;
  return isAdmin(user) || isTaskOwner(user, task) || isTaskInitiator(user, task) || isTaskMember(user, task);
}

export function canUnblock(user: User | null, task: Task): boolean {
  if (!user) return false;
  return isAdmin(user) || isTaskOwner(user, task) || isTaskInitiator(user, task);
}

export function canClaim(user: User | null, task: Task): boolean {
  return !!user && task.status === 'open' && !task.ownerId;
}

const ALLOWED_MOVES: Record<TaskStatus, TaskStatus[]> = {
  open: [],
  forming: ['in_progress'],
  in_progress: ['forming', 'in_review'],
  in_review: ['in_progress', 'done'],
  done: [],
  cancelled: [],
};

export function canMoveStatus(
  user: User | null,
  task: Task,
  target: TaskStatus,
): boolean {
  if (!user) return false;
  if (target === task.status) return false;
  if (!ALLOWED_MOVES[task.status].includes(target)) return false;
  if (target === 'done') {
    return task.status === 'in_review' && canAccept(user, task);
  }
  if (task.status === 'in_review' && target === 'in_progress') {
    return canAccept(user, task);
  }
  if (task.status === 'in_progress' && target === 'forming') {
    return isAdmin(user) || isTaskOwner(user, task);
  }
  if (target === 'in_review') {
    return isAdmin(user) || isTaskOwner(user, task);
  }
  if (target === 'in_progress' && task.status === 'forming') {
    return isAdmin(user) || isTaskOwner(user, task);
  }
  return false;
}

export function moveLabel(from: TaskStatus, target: TaskStatus): string {
  if (target === 'forming') return '回退到组队中';
  if (target === 'in_progress') {
    if (from === 'forming') return '开始执行';
    if (from === 'in_review') return '打回进行中';
    return '进行中';
  }
  if (target === 'in_review') return '提交验收';
  if (target === 'done') return '验收通过';
  return '移动';
}

export function allowedTransitions(user: User | null, task: Task): TaskStatus[] {
  return (['forming', 'in_progress', 'in_review', 'done'] as TaskStatus[]).filter((s) =>
    canMoveStatus(user, task, s),
  );
}

// ---------------------------------------------------------------- auth

export async function fetchAuthStatus(): Promise<{ initialized: boolean }> {
  return request<{ initialized: boolean }>('GET', '/auth/status');
}

export async function login(username: string, password: string): Promise<User> {
  const res = await request<{ user: User }>('POST', '/auth/login', { username, password });
  await refreshAll();
  return res.user;
}

export async function logout(): Promise<void> {
  try {
    await request<void>('POST', '/auth/logout');
  } finally {
    resetSnapshotLoggedOut();
  }
}

export async function registerWithInvite(input: {
  code: string;
  name: string;
  username: string;
  password: string;
}): Promise<User> {
  const res = await request<{ user: User }>('POST', '/auth/register', input);
  await refreshAll();
  return res.user;
}

export async function createFirstAdmin(input: {
  name: string;
  username: string;
  password: string;
}): Promise<User> {
  const res = await request<{ user: User }>('POST', '/auth/setup', input);
  await refreshAll();
  return res.user;
}

export async function updateProfile(name: string): Promise<User> {
  const res = await request<{ user: User }>('PATCH', '/auth/profile', { name });
  await refreshAll();
  return res.user;
}

export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  await request<void>('POST', '/auth/change-password', { currentPassword, newPassword });
}

// ---------------------------------------------------------------- tasks

export interface CreateTaskInput {
  title: string;
  description: string;
  techSolution?: string;
  priority: Priority;
  dueDate?: string | null;
  tags: string[];
  repos: { name: string; url: string }[];
}

export async function createTask(input: CreateTaskInput): Promise<Task> {
  const res = await request<{ task: Task }>('POST', '/tasks', input);
  await refreshAll();
  return res.task;
}

export interface UpdateTaskInput {
  title?: string;
  description?: string;
  techSolution?: string;
  priority?: Priority;
  dueDate?: string | null;
  tags?: string[];
  repos?: { id?: string; name: string; url: string }[];
}

export async function updateTask(taskId: string, input: UpdateTaskInput): Promise<Task> {
  const res = await request<{ task: Task }>('PATCH', `/tasks/${encodeURIComponent(taskId)}`, input);
  await refreshAll();
  return res.task;
}

export async function claimTask(
  taskId: string,
  input: { teamSizeTarget?: number | null; teamNeeds?: string } = {},
): Promise<Task> {
  const res = await request<{ task: Task }>(
    'POST',
    `/tasks/${encodeURIComponent(taskId)}/claim`,
    input,
  );
  await refreshAll();
  return res.task;
}

export async function moveTaskStatus(taskId: string, target: TaskStatus): Promise<Task> {
  const res = await request<{ task: Task }>(
    'POST',
    `/tasks/${encodeURIComponent(taskId)}/status`,
    { status: target },
  );
  await refreshAll();
  return res.task;
}

export async function cancelTask(taskId: string): Promise<Task> {
  const res = await request<{ task: Task }>(
    'POST',
    `/tasks/${encodeURIComponent(taskId)}/cancel`,
  );
  await refreshAll();
  return res.task;
}

export async function archiveTask(taskId: string): Promise<Task> {
  const res = await request<{ task: Task }>(
    'POST',
    `/tasks/${encodeURIComponent(taskId)}/archive`,
  );
  await refreshAll();
  return res.task;
}

export async function setOwner(taskId: string, userId: string | null): Promise<Task> {
  const res = await request<{ task: Task }>(
    'POST',
    `/tasks/${encodeURIComponent(taskId)}/owner`,
    { ownerId: userId },
  );
  await refreshAll();
  return res.task;
}

export async function leaveTask(taskId: string): Promise<Task> {
  const res = await request<{ task: Task }>(
    'POST',
    `/tasks/${encodeURIComponent(taskId)}/leave`,
  );
  await refreshAll();
  return res.task;
}

// ---------------------------------------------------------------- attachments

export async function uploadAttachment(taskId: string, file: File): Promise<Attachment> {
  const form = new FormData();
  form.append('file', file);
  const res = await request<{ attachment: Attachment }>(
    'POST',
    `/tasks/${encodeURIComponent(taskId)}/attachments`,
    form,
  );
  return res.attachment;
}

export function attachmentUrl(id: string): string {
  return `/api/v1/attachments/${encodeURIComponent(id)}`;
}

// ---------------------------------------------------------------- entries

export async function addEntry(
  taskId: string,
  input: {
    type: EntryType;
    content: string;
    source?: EntrySource;
    attachmentName?: string | null;
    attachmentIds?: string[];
  },
): Promise<ProgressEntry> {
  const res = await request<{ entry: ProgressEntry }>(
    'POST',
    `/tasks/${encodeURIComponent(taskId)}/entries`,
    input,
  );
  await refreshAll();
  return res.entry;
}

export async function updateEntry(entryId: string, content: string): Promise<ProgressEntry> {
  const res = await request<{ entry: ProgressEntry }>(
    'PATCH',
    `/entries/${encodeURIComponent(entryId)}`,
    { content },
  );
  await refreshAll();
  return res.entry;
}

export async function deleteEntry(entryId: string): Promise<void> {
  await request<void>('DELETE', `/entries/${encodeURIComponent(entryId)}`);
  await refreshAll();
}

export async function unblockTask(taskId: string): Promise<Task> {
  const res = await request<{ task: Task }>(
    'POST',
    `/tasks/${encodeURIComponent(taskId)}/unblock`,
  );
  await refreshAll();
  return res.task;
}

// ---------------------------------------------------------------- members

export async function addMember(
  taskId: string,
  userId: string,
  responsibility: string,
): Promise<Task> {
  const res = await request<{ task: Task }>(
    'POST',
    `/tasks/${encodeURIComponent(taskId)}/members`,
    { userId, responsibility },
  );
  await refreshAll();
  return res.task;
}

export async function removeMember(taskId: string, userId: string): Promise<Task> {
  const res = await request<{ task: Task }>(
    'DELETE',
    `/tasks/${encodeURIComponent(taskId)}/members/${encodeURIComponent(userId)}`,
  );
  await refreshAll();
  return res.task;
}

export async function updateMemberResponsibility(
  taskId: string,
  userId: string,
  responsibility: string,
): Promise<Task> {
  const res = await request<{ task: Task }>(
    'PATCH',
    `/tasks/${encodeURIComponent(taskId)}/members/${encodeURIComponent(userId)}`,
    { responsibility },
  );
  await refreshAll();
  return res.task;
}

// ---------------------------------------------------------------- admin

export async function createInvite(
  expiresInDays = 7,
): Promise<{ invite: Invite; url: string }> {
  const res = await request<{ invite: Invite; url?: string }>('POST', '/invites', {
    expiresInDays,
  });
  await refreshAll();
  return {
    invite: res.invite,
    url: res.url ?? `${window.location.origin}/invite?code=${res.invite.code}`,
  };
}

export async function createUser(input: {
  name: string;
  username: string;
  password: string;
}): Promise<User> {
  const res = await request<{ user: User }>('POST', '/users', input);
  await refreshAll();
  return res.user;
}

export async function setUserActive(userId: string, active: boolean): Promise<void> {
  await request<{ user: User }>('PATCH', `/users/${encodeURIComponent(userId)}`, {
    isActive: active,
  });
  await refreshAll();
}

export async function resetUserPassword(userId: string): Promise<string> {
  const res = await request<{ tempPassword: string }>(
    'POST',
    `/users/${encodeURIComponent(userId)}/reset-password`,
  );
  return res.tempPassword;
}

export async function createToken(
  name: string,
): Promise<{ token: ApiToken; plainText: string }> {
  const res = await request<{ token: ApiToken; plainText: string }>('POST', '/tokens', { name });
  await refreshAll();
  return res;
}

export async function revokeToken(tokenId: string): Promise<void> {
  await request<void>('DELETE', `/tokens/${encodeURIComponent(tokenId)}`);
  await refreshAll();
}

export function taskRepoPathsCompare(a: Repo, b: Repo): number {
  return a.name.localeCompare(b.name);
}
