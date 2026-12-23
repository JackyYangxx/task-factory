// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { TaskCard, type TaskCardProps } from '../components/TaskCard';
import type { ProgressEntry, Task, User } from '../lib/types';

const owner: User = {
  id: 'u-owner',
  username: 'owner',
  name: '负责人',
  systemRole: 'member',
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
};

const initiator: User = {
  id: 'u-init',
  username: 'init',
  name: '发起人',
  systemRole: 'member',
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
};

const outsider: User = {
  id: 'u-out',
  username: 'out',
  name: '普通成员',
  systemRole: 'member',
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
};

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 'TF-101',
    title: '支持 Webhook 事件推送',
    description: '描述',
    techSolution: '',
    status: 'in_progress',
    priority: 'medium',
    dueDate: null,
    initiatorId: initiator.id,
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

function renderCard(
  task: Task,
  user: User | null,
  onMove = vi.fn(),
  latestEntry: TaskCardProps['latestEntry'] = null,
) {
  render(
    <MemoryRouter>
      <TaskCard
        task={task}
        owner={task.ownerId ? owner : undefined}
        latestEntry={latestEntry}
        user={user}
        onMove={onMove}
      />
    </MemoryRouter>,
  );
  return onMove;
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('TaskCard menu moves (keyboard/click alternative to drag)', () => {
  it('shows allowed transitions to the owner and invokes onMove when clicked', () => {
    const onMove = renderCard(makeTask(), owner);

    fireEvent.click(screen.getByRole('button', { name: 'TF-101 更多操作' }));
    const menu = screen.getByRole('menu');
    expect(within(menu).getByRole('menuitem', { name: '提交验收' })).toBeInTheDocument();
    expect(within(menu).getByRole('menuitem', { name: '回退到组队中' })).toBeInTheDocument();
    expect(within(menu).queryByText('当前无可用流转')).not.toBeInTheDocument();

    fireEvent.click(within(menu).getByRole('menuitem', { name: '提交验收' }));
    expect(onMove).toHaveBeenCalledTimes(1);
    expect(onMove).toHaveBeenCalledWith('TF-101', 'in_review');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('shows an empty-state message for members without move permissions', () => {
    renderCard(makeTask(), outsider);

    fireEvent.click(screen.getByRole('button', { name: 'TF-101 更多操作' }));
    const menu = screen.getByRole('menu');
    expect(within(menu).getByText('当前无可用流转')).toBeInTheDocument();
    expect(within(menu).queryAllByRole('menuitem')).toHaveLength(0);
    expect(within(menu).queryByText('提交验收')).not.toBeInTheDocument();
    expect(within(menu).queryByText('回退到组队中')).not.toBeInTheDocument();
  });

  it('renders the blocked indicator for blocked tasks', () => {
    renderCard(makeTask({ blocked: true, blockedReason: '等待接口联调' }), owner);
    expect(screen.getByText('阻塞')).toBeInTheDocument();
  });

  it('renders the accepted indicator for done tasks', () => {
    renderCard(makeTask({ status: 'done', updatedAt: '2026-01-05T00:00:00.000Z' }), owner);
    expect(screen.getByText('已验收')).toBeInTheDocument();
    expect(screen.queryByText('阻塞')).not.toBeInTheDocument();
  });

  it('offers accept/reject moves to the initiator in review and none to the owner', () => {
    const review = makeTask({ status: 'in_review' });
    const onMove = renderCard(review, initiator);
    fireEvent.click(screen.getByRole('button', { name: 'TF-101 更多操作' }));
    const menu = screen.getByRole('menu');
    expect(within(menu).getByRole('menuitem', { name: '验收通过' })).toBeInTheDocument();
    expect(within(menu).getByRole('menuitem', { name: '打回进行中' })).toBeInTheDocument();
    fireEvent.click(within(menu).getByRole('menuitem', { name: '打回进行中' }));
    expect(onMove).toHaveBeenCalledWith('TF-101', 'in_progress');

    cleanup();
    renderCard(review, owner);
    fireEvent.click(screen.getByRole('button', { name: 'TF-101 更多操作' }));
    expect(within(screen.getByRole('menu')).getByText('当前无可用流转')).toBeInTheDocument();
  });

  it('closes the move menu on Escape', () => {
    renderCard(makeTask(), owner);
    fireEvent.click(screen.getByRole('button', { name: 'TF-101 更多操作' }));
    expect(screen.getByRole('menu')).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('hides the move menu for cancelled tasks and labels them', () => {
    renderCard(
      makeTask({ status: 'cancelled', ownerId: null, updatedAt: '2026-01-05T00:00:00.000Z' }),
      owner,
    );
    expect(screen.getByText('已取消')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'TF-101 更多操作' })).not.toBeInTheDocument();
  });

  it('shows the latest progress summary for active tasks, tags and team target', () => {
    const latest: ProgressEntry = {
      id: 'e1',
      taskId: 'TF-101',
      authorId: owner.id,
      type: 'progress',
      content: '## 最新进展\n\n已完成接口联调',
      source: 'web',
      editedAt: null,
      deletedAt: null,
      createdAt: '2026-01-04T00:00:00.000Z',
    };
    renderCard(
      makeTask({
        tags: ['后端', 'MCP'],
        teamSizeTarget: 3,
      }),
      owner,
      vi.fn(),
      latest,
    );
    expect(screen.getByText(/已完成接口联调/)).toBeInTheDocument();
    expect(screen.getByText('后端')).toBeInTheDocument();
    expect(screen.getByText('MCP')).toBeInTheDocument();
    expect(screen.getByText('目标 3 人')).toBeInTheDocument();
  });

  it('shows the description summary, claim hint and overdue date for open tasks', () => {
    renderCard(
      makeTask({
        status: 'open',
        ownerId: null,
        description: '等待认领的描述',
        dueDate: '2000-01-01',
      }),
      outsider,
    );
    expect(screen.getByText('等待认领的描述')).toBeInTheDocument();
    expect(screen.getByText('待认领')).toBeInTheDocument();
    expect(screen.getByText(/逾期/)).toBeInTheDocument();
    expect(screen.queryByText('已验收')).not.toBeInTheDocument();
  });


  it('shows due date (and overdue highlight) on non-open task cards', () => {
    renderCard(
      makeTask({
        status: 'in_progress',
        ownerId: 'u-owner',
        dueDate: '2000-01-01',
      }),
      outsider,
    );
    expect(screen.getByText('01-01 逾期')).toBeInTheDocument();
  });
});
