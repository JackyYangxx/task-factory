export type SystemRole = 'admin' | 'member';

export type TaskStatus =
  | 'open'
  | 'forming'
  | 'in_progress'
  | 'in_review'
  | 'done'
  | 'cancelled';

export type Priority = 'high' | 'medium' | 'low';

export type EntryType = 'progress' | 'block' | 'milestone' | 'system';

export type EntrySource = 'web' | 'cli' | 'mcp' | 'api' | 'system';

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

export interface ProgressEntry {
  id: string;
  taskId: string;
  authorId: string | null;
  type: EntryType;
  content: string;
  source: EntrySource;
  attachmentName?: string | null;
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

export interface Db {
  version: number;
  users: User[];
  tasks: Task[];
  entries: ProgressEntry[];
  invites: Invite[];
  apiTokens: ApiToken[];
  nextTaskNumber: number;
}

export const STATUS_LABEL: Record<TaskStatus, string> = {
  open: '待认领',
  forming: '组队中',
  in_progress: '进行中',
  in_review: '待验收',
  done: '已完成',
  cancelled: '已取消',
};

export const BOARD_COLUMNS: TaskStatus[] = [
  'open',
  'forming',
  'in_progress',
  'in_review',
  'done',
];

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
