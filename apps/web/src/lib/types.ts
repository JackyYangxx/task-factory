import type { ApiToken, Invite, ProgressEntry, Task, User } from '@task-factory/shared';

export * from '@task-factory/shared';

export interface Db {
  version: number;
  users: User[];
  tasks: Task[];
  entries: ProgressEntry[];
  invites: Invite[];
  apiTokens: ApiToken[];
  nextTaskNumber: number;
}
