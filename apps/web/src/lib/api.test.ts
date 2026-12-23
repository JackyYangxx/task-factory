// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type { ProgressEntry, Task, User } from './types';
import {
  allowedTransitions,
  canAccept,
  canCancelOrArchive,
  canClaim,
  canEditTask,
  canManageMembers,
  canMoveStatus,
  canUnblock,
  canWriteEntry,
  isAdmin,
  isTaskInitiator,
  isTaskMember,
  isTaskOwner,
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
    expect(canMoveStatus(owner, review, 'in_progress')).toBe(false);
    expect(canMoveStatus(initiator, review, 'done')).toBe(true);
    expect(canMoveStatus(initiator, review, 'in_progress')).toBe(true);
    expect(canMoveStatus(admin, review, 'in_progress')).toBe(true);
    expect(canMoveStatus(outsider, review, 'in_progress')).toBe(false);
    expect(allowedTransitions(owner, review)).toEqual([]);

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

  it('handles nullable users and role-predicate helpers', () => {
    const task = makeTask({
      ownerId: owner.id,
      members: [{ userId: outsider.id, responsibility: '实现' }],
    });
    expect(isAdmin(admin)).toBe(true);
    expect(isAdmin(owner)).toBe(false);
    expect(isAdmin(null)).toBe(false);
    expect(isTaskOwner(owner, task)).toBe(true);
    expect(isTaskOwner(initiator, task)).toBe(false);
    expect(isTaskOwner(null, task)).toBe(false);
    expect(isTaskInitiator(initiator, task)).toBe(true);
    expect(isTaskInitiator(owner, task)).toBe(false);
    expect(isTaskMember(outsider, task)).toBe(true);
    expect(isTaskMember(owner, task)).toBe(false);
    expect(isTaskMember(null, task)).toBe(false);
    expect(canClaim(null, makeTask())).toBe(false);
    expect(canClaim(outsider, makeTask({ status: 'open', ownerId: owner.id }))).toBe(false);
    expect(canEditTask(null, task)).toBe(false);
    expect(canWriteEntry(null, task)).toBe(false);
  });

  it('limits member management and unblocking to admin, owner and initiator as specified', () => {
    const task = makeTask({
      ownerId: owner.id,
      status: 'in_progress',
      members: [{ userId: outsider.id, responsibility: '实现' }],
    });
    for (const actor of [admin, owner]) {
      expect(canManageMembers(actor, task)).toBe(true);
    }
    for (const actor of [initiator, outsider, null]) {
      expect(canManageMembers(actor, task)).toBe(false);
    }
    expect(canManageMembers(outsider, task)).toBe(false);

    for (const actor of [admin, initiator, owner]) {
      expect(canCancelOrArchive(actor, task)).toBe(true);
      expect(canUnblock(actor, task)).toBe(true);
    }
    for (const actor of [outsider, null]) {
      expect(canCancelOrArchive(actor, task)).toBe(false);
      expect(canUnblock(actor, task)).toBe(false);
    }
  });

  it('keeps initiator and members out of status moves and exposes labels', () => {
    const forming = makeTask({ ownerId: owner.id, status: 'forming' });
    expect(canMoveStatus(owner, forming, 'in_progress')).toBe(true);
    expect(canMoveStatus(admin, forming, 'in_progress')).toBe(true);
    expect(canMoveStatus(initiator, forming, 'in_progress')).toBe(false);
    expect(canMoveStatus(outsider, forming, 'in_progress')).toBe(false);
    expect(allowedTransitions(initiator, forming)).toEqual([]);

    const progress = makeTask({ ownerId: owner.id, status: 'in_progress' });
    for (const actor of [initiator, outsider, null]) {
      expect(canMoveStatus(actor, progress, 'in_review')).toBe(false);
      expect(canMoveStatus(actor, progress, 'forming')).toBe(false);
    }
    expect(canMoveStatus(initiator, progress, 'in_review')).toBe(false);
    expect(canMoveStatus(admin, progress, 'in_review')).toBe(true);
    expect(canMoveStatus(admin, progress, 'forming')).toBe(true);

    const review = makeTask({ ownerId: owner.id, status: 'in_review' });
    expect(canMoveStatus(admin, review, 'done')).toBe(true);
    expect(canMoveStatus(admin, review, 'in_progress')).toBe(true);
    expect(canMoveStatus(owner, review, 'done')).toBe(false);
    expect(canMoveStatus(owner, review, 'in_progress')).toBe(false);
    expect(canMoveStatus(outsider, review, 'done')).toBe(false);

    const done = makeTask({ ownerId: owner.id, status: 'done' });
    const cancelled = makeTask({ ownerId: owner.id, status: 'cancelled' });
    expect(allowedTransitions(admin, done)).toEqual([]);
    expect(allowedTransitions(admin, cancelled)).toEqual([]);
    expect(canAccept(admin, review)).toBe(true);
    expect(canAccept(initiator, review)).toBe(true);
    expect(canAccept(owner, review)).toBe(false);
    expect(canAccept(outsider, review)).toBe(false);

    expect(moveLabel('forming', 'in_progress')).toBe('开始执行');
    expect(moveLabel('in_progress', 'forming')).toBe('回退到组队中');
    expect(moveLabel('in_progress', 'in_review')).toBe('提交验收');
    expect(moveLabel('in_review', 'in_progress')).toBe('打回进行中');
    expect(moveLabel('in_review', 'done')).toBe('验收通过');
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

  it('ignores system events even when they are newest and scopes entries by task', () => {
    const withNewestSystem = {
      ...db,
      entries: [
        ...entries,
        {
          ...base,
          id: '5',
          authorId: null,
          type: 'system' as const,
          content: 'system newest',
          source: 'system' as const,
          createdAt: '2026-01-10T00:00:00.000Z',
        },
        {
          ...base,
          id: '6',
          taskId: 'TF-102',
          authorId: owner.id,
          type: 'progress' as const,
          content: 'other task',
          createdAt: '2026-01-11T00:00:00.000Z',
        },
      ],
    };
    expect(latestEntry(withNewestSystem, 'TF-101')?.id).toBe('3');
    expect(visibleEntries(withNewestSystem, 'TF-101').map((e) => e.id)).toEqual([
      '5',
      '3',
      '2',
      '1',
    ]);
    expect(visibleEntries(withNewestSystem, 'TF-102').map((e) => e.id)).toEqual(['6']);
  });
});
