// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type { ProgressEntry, Task, User } from './types';
import {
  allowedTransitions,
  canAccept,
  canClaim,
  canEditTask,
  canMoveStatus,
  canWriteEntry,
  latestEntry,
  moveLabel,
  visibleEntries,
} from './api';

const admin: User = {
  id: 'u-admin',
  username: 'admin',
  name: 'Admin',
  systemRole: 'admin',
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
};
const owner: User = {
  id: 'u-owner',
  username: 'owner',
  name: 'Owner',
  systemRole: 'member',
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
};
const initiator: User = {
  id: 'u-init',
  username: 'init',
  name: 'Initiator',
  systemRole: 'member',
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
};
const outsider: User = {
  id: 'u-out',
  username: 'out',
  name: 'Outsider',
  systemRole: 'member',
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
};

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 'TF-101',
    title: 'T',
    description: '',
    techSolution: '',
    status: 'open',
    priority: 'medium',
    dueDate: null,
    initiatorId: initiator.id,
    ownerId: null,
    teamSizeTarget: null,
    teamNeeds: '',
    blocked: false,
    blockedReason: '',
    archivedAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    tags: [],
    repos: [],
    members: [],
    ...overrides,
  };
}

describe('permission helpers', () => {
  it('lets any member claim an open unowned task only', () => {
    const open = makeTask();
    expect(canClaim(outsider, open)).toBe(true);
    expect(canClaim(outsider, makeTask({ ownerId: owner.id, status: 'forming' }))).toBe(false);
  });

  it('limits edit to admin, owner and initiator', () => {
    const task = makeTask({ ownerId: owner.id, status: 'forming' });
    expect(canEditTask(admin, task)).toBe(true);
    expect(canEditTask(owner, task)).toBe(true);
    expect(canEditTask(initiator, task)).toBe(true);
    expect(canEditTask(outsider, task)).toBe(false);
  });

  it('enforces status transitions and acceptance', () => {
    const review = makeTask({ ownerId: owner.id, status: 'in_review' });
    expect(canAccept(owner, review)).toBe(false);
    expect(canAccept(initiator, review)).toBe(true);
    expect(canMoveStatus(owner, review, 'done')).toBe(false);
    expect(canMoveStatus(initiator, review, 'done')).toBe(true);
    expect(canMoveStatus(initiator, review, 'in_progress')).toBe(true);
    expect(canMoveStatus(outsider, review, 'in_progress')).toBe(false);

    const progress = makeTask({ ownerId: owner.id, status: 'in_progress' });
    expect(canMoveStatus(owner, progress, 'done')).toBe(false);
    expect(canMoveStatus(owner, progress, 'in_review')).toBe(true);
    expect(allowedTransitions(owner, progress).sort()).toEqual(['forming', 'in_review']);
    expect(moveLabel('forming', 'in_progress')).toBe('开始执行');
    expect(moveLabel('in_review', 'in_progress')).toBe('打回进行中');
  });

  it('allows owner, members, initiator and admin to write entries', () => {
    const task = makeTask({
      ownerId: owner.id,
      status: 'in_progress',
      members: [{ userId: admin.id, responsibility: '评审' }],
    });
    expect(canWriteEntry(owner, task)).toBe(true);
    expect(canWriteEntry(initiator, task)).toBe(true);
    expect(canWriteEntry(admin, task)).toBe(true);
    expect(canWriteEntry(outsider, task)).toBe(false);
  });
});

describe('timeline helpers', () => {
  const base = {
    taskId: 'TF-101',
    source: 'web' as const,
    editedAt: null,
    deletedAt: null,
  };
  const entries: ProgressEntry[] = [
    { ...base, id: '1', authorId: owner.id, type: 'progress', content: 'old', createdAt: '2026-01-01T00:00:00.000Z' },
    { ...base, id: '2', authorId: null, type: 'system', content: 'sys', source: 'system', createdAt: '2026-01-02T00:00:00.000Z' },
    { ...base, id: '3', authorId: owner.id, type: 'milestone', content: 'new', createdAt: '2026-01-03T00:00:00.000Z' },
    { ...base, id: '4', authorId: owner.id, type: 'progress', content: 'deleted', deletedAt: '2026-01-04T00:00:00.000Z', createdAt: '2026-01-04T00:00:00.000Z' },
  ];
  const db = { version: 1, users: [], tasks: [], entries, invites: [], apiTokens: [], nextTaskNumber: 110 };

  it('sorts visible entries newest first and hides deleted ones', () => {
    const visible = visibleEntries(db, 'TF-101');
    expect(visible.map((e) => e.id)).toEqual(['3', '2', '1']);
  });

  it('returns the latest non-system entry for card summary', () => {
    expect(latestEntry(db, 'TF-101')?.id).toBe('3');
  });
});
