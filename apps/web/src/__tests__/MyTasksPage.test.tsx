// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { MyTasksPage } from '../pages/MyTasksPage';
import { setSnapshot } from '../lib/db';
import type { Task, User } from '../lib/types';

const lin: User = {
  id: 'u-lin',
  username: 'linxiao',
  name: '林晓',
  systemRole: 'member',
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
};
const owner: User = {
  id: 'u-owner',
  username: 'owner',
  name: '负责人',
  systemRole: 'member',
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
};

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 'TF-101',
    title: '任务',
    description: '',
    techSolution: '',
    status: 'in_progress',
    priority: 'medium',
    dueDate: null,
    initiatorId: owner.id,
    ownerId: owner.id,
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

function renderMyTasks(tasks: Task[], currentUser: User = lin) {
  setSnapshot({
    users: [lin, owner],
    tasks,
    entries: [],
    invites: [],
    apiTokens: [],
    currentUser,
    ready: true,
  });
  return render(
    <MemoryRouter initialEntries={['/my-tasks']}>
      <MyTasksPage />
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  setSnapshot({
    users: [],
    tasks: [],
    entries: [],
    invites: [],
    apiTokens: [],
    currentUser: null,
    ready: true,
  });
});

describe('MyTasksPage', () => {
  it('groups tasks into owned, joined and initiated tabs while hiding archived/cancelled', () => {
    renderMyTasks([
      makeTask({ id: 'TF-101', title: '我负责的任务', ownerId: lin.id, initiatorId: owner.id }),
      makeTask({
        id: 'TF-102',
        title: '我参与的任务',
        ownerId: owner.id,
        initiatorId: owner.id,
        members: [{ userId: lin.id, responsibility: '实现' }],
      }),
      makeTask({ id: 'TF-103', title: '我发起的任务', ownerId: owner.id, initiatorId: lin.id }),
      makeTask({
        id: 'TF-104',
        title: '已归档任务',
        ownerId: lin.id,
        archivedAt: '2026-01-02T00:00:00.000Z',
      }),
      makeTask({ id: 'TF-105', title: '已取消任务', status: 'cancelled', initiatorId: lin.id }),
    ]);

    const ownedTab = screen.getByRole('tab', { name: '我负责的（1）' });
    expect(ownedTab).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: '我参与的（1）' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: '我发起的（1）' })).toBeInTheDocument();
    expect(screen.getByText('我负责的任务')).toBeInTheDocument();
    expect(screen.queryByText('我参与的任务')).not.toBeInTheDocument();
    expect(screen.queryByText('已归档任务')).not.toBeInTheDocument();
    expect(screen.queryByText('已取消任务')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /我负责的任务/ })).toHaveAttribute(
      'href',
      '/tasks/TF-101',
    );

    fireEvent.click(screen.getByRole('tab', { name: '我参与的（1）' }));
    expect(screen.getByText('我参与的任务')).toBeInTheDocument();
    expect(screen.queryByText('我负责的任务')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: '我发起的（1）' }));
    expect(screen.getByText('我发起的任务')).toBeInTheDocument();
    expect(screen.queryByText('我参与的任务')).not.toBeInTheDocument();
  });

  it('shows an empty state with a link back to the board', () => {
    renderMyTasks([]);
    expect(screen.getByRole('tab', { name: '我负责的（0）' })).toBeInTheDocument();
    expect(screen.getByText(/暂无/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '去逛看板 →' })).toHaveAttribute('href', '/board');
  });
});
