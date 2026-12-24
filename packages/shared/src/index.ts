import { z } from 'zod';

export const TASK_STATUSES = [
  'open',
  'forming',
  'in_progress',
  'in_review',
  'done',
  'cancelled',
] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const BOARD_COLUMNS: TaskStatus[] = ['open', 'forming', 'in_progress', 'in_review', 'done'];

export const PRIORITIES = ['high', 'medium', 'low'] as const;
export type Priority = (typeof PRIORITIES)[number];

export const ENTRY_TYPES = ['progress', 'block', 'milestone', 'system'] as const;
export type EntryType = (typeof ENTRY_TYPES)[number];

export const ENTRY_SOURCES = ['web', 'cli', 'mcp', 'api', 'system'] as const;
export type EntrySource = (typeof ENTRY_SOURCES)[number];

/** Sources a client may submit when creating an entry (server derives web/system). */
export const ENTRY_INPUT_SOURCES = ['cli', 'mcp', 'api'] as const;
export type EntryInputSource = (typeof ENTRY_INPUT_SOURCES)[number];

export type SystemRole = 'admin' | 'member';

export const STATUS_LABEL: Record<TaskStatus, string> = {
  open: '待认领',
  forming: '组队中',
  in_progress: '进行中',
  in_review: '待验收',
  done: '已完成',
  cancelled: '已取消',
};

export const PRIORITY_LABEL: Record<Priority, string> = {
  high: '高',
  medium: '中',
  low: '低',
};

export const ENTRY_TYPE_LABEL: Record<EntryType, string> = {
  progress: '进展',
  block: '阻塞',
  milestone: '里程碑',
  system: '系统事件',
};

export interface User {
  id: string;
  username: string;
  name: string;
  email?: string;
  systemRole: SystemRole;
  isActive: boolean;
  createdAt: string;
}

export interface TaskMember {
  userId: string;
  responsibility: string;
}

export interface Repo {
  id: string;
  name: string;
  url: string;
}

export interface Task {
  id: string;
  title: string;
  description: string;
  techSolution: string;
  status: TaskStatus;
  priority: Priority;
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
  tags: string[];
  repos: Repo[];
  members: TaskMember[];
}

export interface Attachment {
  id: string;
  taskId: string;
  originalName: string;
  mimeType: string;
  size: number;
  createdAt: string;
}

export interface ProgressEntry {
  id: string;
  taskId: string;
  authorId: string | null;
  type: EntryType;
  content: string;
  source: EntrySource;
  attachmentName?: string | null;
  attachments?: Attachment[];
  editedAt: string | null;
  deletedAt: string | null;
  createdAt: string;
}

export interface Invite {
  id: string;
  code: string;
  createdBy: string;
  expiresAt: string;
  usedAt: string | null;
  usedBy: string | null;
  createdAt: string;
}

export interface ApiToken {
  id: string;
  userId: string;
  name: string;
  prefix: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface AuthSession {
  user: User;
}

export const loginSchema = z.object({
  username: z.string().trim().min(1, '请输入账号'),
  password: z.string().min(1, '请输入密码'),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const registerSchema = z.object({
  code: z.string().trim().min(1, '请输入邀请码'),
  name: z.string().trim().min(1, '请输入姓名').max(64),
  username: z.string().trim().min(2, '账号至少 2 位').max(32).optional(),
  password: z.string().min(8, '密码至少 8 位字符'),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const createUserSchema = z.object({
  name: z.string().trim().min(1, '请输入姓名').max(64),
  username: z.string().trim().min(2, '账号至少 2 位').max(32).optional(),
  password: z.string().min(8, '密码至少 8 位字符'),
});
export type CreateUserInput = z.infer<typeof createUserSchema>;

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, '请输入当前密码'),
  newPassword: z.string().min(8, '新密码至少 8 位字符'),
});

export const updateProfileSchema = z.object({
  name: z.string().trim().min(1, '姓名不能为空'),
});

export const createTaskSchema = z.object({
  title: z.string().trim().min(1, '请输入 Task 标题').max(200),
  description: z.string().max(50000).default(''),
  techSolution: z.string().max(50000).optional().default(''),
  priority: z.enum(PRIORITIES).default('medium'),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '日期格式应为 YYYY-MM-DD').nullable().optional().default(null),
  tags: z.array(z.string().trim().min(1)).max(20).default([]),
  repos: z
    .array(z.object({ name: z.string().trim().min(1), url: z.string().url('请输入合法的 URL') }))
    .max(20)
    .default([]),
});
export type CreateTaskInput = z.infer<typeof createTaskSchema>;

export const updateTaskSchema = z.object({
  title: z.string().trim().min(1, 'Task 标题不能为空').max(200).optional(),
  description: z.string().max(50000).optional(),
  techSolution: z.string().max(50000).optional(),
  priority: z.enum(PRIORITIES).optional(),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  tags: z.array(z.string().trim().min(1)).max(20).optional(),
  repos: z
    .array(
      z.object({
        id: z.string().optional(),
        name: z.string().trim().min(1),
        url: z.string().url('请输入合法的 URL'),
      }),
    )
    .max(20)
    .optional(),
});
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;

export const claimTaskSchema = z.object({
  teamSizeTarget: z.number().int().min(1).max(50).nullable().optional(),
  teamNeeds: z.string().max(500).optional(),
});

export const moveStatusSchema = z.object({
  status: z.enum(TASK_STATUSES),
});

export const addEntrySchema = z.object({
  type: z.enum(['progress', 'block', 'milestone']),
  content: z.string().trim().min(1, '进展内容不能为空').max(20000),
  source: z.enum(ENTRY_INPUT_SOURCES).optional(),
  attachmentName: z.string().max(255).nullable().optional(),
  attachmentIds: z.array(z.string().min(1)).max(10).optional(),
});
export type AddEntryInput = z.infer<typeof addEntrySchema>;

export const updateEntrySchema = z.object({
  content: z.string().trim().min(1, '进展内容不能为空').max(20000),
});

export const addMemberSchema = z.object({
  userId: z.string().min(1),
  responsibility: z.string().max(200).default(''),
});

export const updateMemberSchema = z.object({
  responsibility: z.string().max(200),
});

export const setOwnerSchema = z.object({
  ownerId: z.string().nullable(),
});

export const createInviteSchema = z.object({
  expiresInDays: z.number().int().min(1).max(90).optional().default(7),
});

export const createTokenSchema = z.object({
  name: z.string().trim().min(1, '请输入令牌名称').max(80),
});

export const ERROR_CODES = {
  VALIDATION: 'VALIDATION',
  UNAUTHENTICATED: 'UNAUTHENTICATED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  STATE_CONFLICT: 'STATE_CONFLICT',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  ACCOUNT_DISABLED: 'ACCOUNT_DISABLED',
  INVALID_INVITE: 'INVALID_INVITE',
  INVITE_USED: 'INVITE_USED',
  INVITE_EXPIRED: 'INVITE_EXPIRED',
  USERNAME_TAKEN: 'USERNAME_TAKEN',
  WRONG_PASSWORD: 'WRONG_PASSWORD',
  ALREADY_INITIALIZED: 'ALREADY_INITIALIZED',
  CSRF_FORBIDDEN: 'CSRF_FORBIDDEN',
  PAYLOAD_TOO_LARGE: 'PAYLOAD_TOO_LARGE',
} as const;
