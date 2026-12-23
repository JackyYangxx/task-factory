// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { BoardPage } from '../pages/BoardPage';
import { setSnapshot } from '../lib/db';
import { ToastProvider } from '../components/ui/Toast';
import { ApiError } from '../lib/http';
import type { ProgressEntry, Task, User } from '../lib/types';

const apiMocks = vi.hoisted(() => ({
  moveTaskStatus: vi.fn(),
  refreshAll: vi.fn(),
}));

vi.mock('../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/api')>();
  return { ...actual, ...apiMocks };
});

const admin: User = {
  id: 'u-admin',
  username: 'admin',
  name: '管理员',
  systemRole: 'admin',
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
const initiator: User = {
  id: 'u-init',
  username: 'init',
  name: '发起人',
  systemRole: 'member',
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
};
const member: User = {
  id: 'u-member',
  username: 'member',
  name: '协作成员',
  systemRole: 'member',
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
};

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 'TF-101',
    title: '看板任务',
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

function snapshotState(tasks: Task[], currentUser: User = owner, entries: ProgressEntry[] = []) {
  return {
    users: [admin, owner, initiator, member],
    tasks,
    entries,
    invites: [],
    apiTokens: [],
    currentUser,
    ready: true,
  };
}

function loadState(tasks: Task[], currentUser: User = owner, entries: ProgressEntry[] = []) {
  setSnapshot(snapshotState(tasks, currentUser, entries));
}

function renderBoard(entries = ['/board']) {
  return render(
    <MemoryRouter initialEntries={entries}>
      <ToastProvider>
        <Routes>
          <Route path="/board" element={<BoardPage />} />
        </Routes>
      </ToastProvider>
    </MemoryRouter>,
  );
}

function column(name: string): HTMLElement {
  const el = document.querySelector(`[data-column="${name}"]`);
  if (!el) throw new Error(`column ${name} not found`);
  return el as HTMLElement;
}

beforeEach(() => {
  apiMocks.moveTaskStatus.mockReset();
  apiMocks.refreshAll.mockReset();
  apiMocks.moveTaskStatus.mockResolvedValue({});
  apiMocks.refreshAll.mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  setSnapshot({
    users: [],
    tasks: [],
    entries: [],
    invites: [],
    apiTokens: [],
    currentUser: null,
    ready: true,
  });
  vi.restoreAllMocks();
});

describe('BoardPage layout and filtering', () => {
  it('places active tasks into the four columns and completed tasks into a separate tab', () => {
    const tasks = [
      makeTask({ id: 'TF-101', title: '待认领任务', status: 'open', ownerId: null }),
      makeTask({ id: 'TF-102', title: '组队中任务', status: 'forming' }),
      makeTask({ id: 'TF-103', title: '进行中任务', status: 'in_progress' }),
      makeTask({ id: 'TF-104', title: '待验收任务', status: 'in_review' }),
      makeTask({
        id: 'TF-105',
        title: '已完成任务',
        status: 'done',
        priority: 'high',
        tags: ['后端'],
        members: [{ userId: member.id, responsibility: '联调' }],
        updatedAt: '2026-01-05T00:00:00.000Z',
      }),
      makeTask({ id: 'TF-106', title: '已取消任务', status: 'cancelled', ownerId: null }),
      makeTask({
        id: 'TF-107',
        title: '已归档任务',
        status: 'done',
        archivedAt: '2026-01-06T00:00:00.000Z',
      }),
    ];
    loadState(tasks);
    renderBoard();

    expect(within(column('待认领')).getByText('待认领任务')).toBeInTheDocument();
    expect(within(column('组队中')).getByText('组队中任务')).toBeInTheDocument();
    expect(within(column('进行中')).getByText('进行中任务')).toBeInTheDocument();
    expect(within(column('待验收')).getByText('待验收任务')).toBeInTheDocument();
    expect(screen.queryByText('已取消任务')).not.toBeInTheDocument();
    expect(screen.queryByText('已归档任务')).not.toBeInTheDocument();

    // Completed tasks are no longer on the board view.
    expect(screen.queryByText('已完成任务')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: '已完成的 Task' })).not.toBeInTheDocument();
    const doneTab = screen.getByRole('button', { name: '已完成' });
    expect(doneTab).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(doneTab);
    expect(doneTab).toHaveAttribute('aria-pressed', 'true');

    const doneSection = screen.getByRole('region', { name: '已完成的 Task' });
    expect(within(doneSection).getByText('已完成（1）')).toBeInTheDocument();
    expect(within(doneSection).getByText('已完成任务')).toBeInTheDocument();
    expect(within(doneSection).queryByText('进行中任务')).not.toBeInTheDocument();
    const table = within(doneSection).getByRole('table');
    for (const header of ['ID', '任务标题', '优先级', '标签', '负责人 / 成员', '完成时间', '操作']) {
      expect(within(table).getByRole('columnheader', { name: header })).toBeInTheDocument();
    }
    const row = within(table).getByText('已完成任务').closest('tr') as HTMLElement;
    expect(within(row).getByText('TF-105')).toBeInTheDocument();
    expect(within(row).getByText('高')).toBeInTheDocument();
    expect(within(row).getByText('后端')).toBeInTheDocument();
    expect(within(row).getByText('负责人（Owner）、协作成员')).toBeInTheDocument();
    expect(within(row).getByRole('link', { name: '查看' })).toHaveAttribute(
      'href',
      '/tasks/TF-105',
    );
  });

  it('filters by search, owner, tag, priority and archived toggle, and switches to list view', () => {
    const tasks = [
      makeTask({
        id: 'TF-101',
        title: 'MCP 集成',
        status: 'in_progress',
        priority: 'high',
        tags: ['AI', '后端'],
        ownerId: owner.id,
      }),
      makeTask({
        id: 'TF-102',
        title: '文档编写',
        status: 'open',
        priority: 'low',
        tags: ['文档'],
        ownerId: null,
      }),
      makeTask({ id: 'TF-103', title: '取消任务', status: 'cancelled', ownerId: null }),
      makeTask({
        id: 'TF-104',
        title: '归档任务',
        status: 'done',
        archivedAt: '2026-01-06T00:00:00.000Z',
      }),
    ];
    loadState(tasks);
    renderBoard();

    expect(screen.getByText('MCP 集成')).toBeInTheDocument();
    expect(screen.getByText('文档编写')).toBeInTheDocument();

    const search = screen.getByPlaceholderText('搜索标题、TF-ID 或负责人...');
    fireEvent.change(search, { target: { value: 'MCP' } });
    expect(within(column('进行中')).getByText('MCP 集成')).toBeInTheDocument();
    expect(screen.queryByText('文档编写')).not.toBeInTheDocument();
    fireEvent.change(search, { target: { value: 'TF-102' } });
    expect(within(column('待认领')).getByText('文档编写')).toBeInTheDocument();
    expect(screen.queryByText('MCP 集成')).not.toBeInTheDocument();
    fireEvent.change(search, { target: { value: '' } });

    fireEvent.change(screen.getByLabelText('按优先级筛选'), { target: { value: 'high' } });
    expect(screen.getByText('MCP 集成')).toBeInTheDocument();
    expect(screen.queryByText('文档编写')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('按优先级筛选'), { target: { value: '' } });

    fireEvent.change(screen.getByLabelText('按标签筛选'), { target: { value: '文档' } });
    expect(screen.getByText('文档编写')).toBeInTheDocument();
    expect(screen.queryByText('MCP 集成')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('按标签筛选'), { target: { value: '' } });

    fireEvent.change(screen.getByLabelText('按 Owner 筛选'), { target: { value: owner.id } });
    expect(screen.getByText('MCP 集成')).toBeInTheDocument();
    expect(screen.queryByText('文档编写')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('按 Owner 筛选'), { target: { value: '' } });

    fireEvent.click(screen.getByLabelText('显示已归档和已取消'));
    const archivedSection = screen.getByRole('region', { name: '已取消和已归档的 Task' });
    expect(within(archivedSection).getByText('取消任务')).toBeInTheDocument();
    expect(within(archivedSection).getByText('归档任务')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '列表' }));
    expect(screen.getByRole('button', { name: '列表' })).toHaveAttribute('aria-pressed', 'true');
    const listSection = screen.getByRole('region', { name: 'Task 列表视图' });
    expect(within(listSection).getByText('MCP 集成')).toBeInTheDocument();
    expect(within(listSection).getByText('取消任务')).toBeInTheDocument();
    // Archived done task belongs to the completed tab, not the active list.
    expect(within(listSection).queryByText('归档任务')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '已完成' }));
    const doneSection = screen.getByRole('region', { name: '已完成的 Task' });
    expect(within(doneSection).getByText('归档任务')).toBeInTheDocument();
    expect(within(doneSection).getByText('已归档')).toBeInTheDocument();
    expect(within(doneSection).queryByText('MCP 集成')).not.toBeInTheDocument();
  });

  it('opens the new task drawer from the toolbar', () => {
    loadState([]);
    renderBoard();
    fireEvent.click(screen.getByRole('button', { name: '新建 Task' }));
    expect(screen.getByRole('heading', { name: '新建 Task' })).toBeInTheDocument();
  });
});

describe('BoardPage optimistic moves', () => {
  it('moves the card immediately and shows a toast on success', async () => {
    let resolveMove: (value: unknown) => void = () => {};
    apiMocks.moveTaskStatus.mockReturnValue(
      new Promise((resolve) => {
        resolveMove = resolve;
      }),
    );
    loadState([makeTask({ id: 'TF-101', title: '乐观移动', status: 'in_progress' })]);
    renderBoard();

    fireEvent.click(screen.getByRole('button', { name: 'TF-101 更多操作' }));
    fireEvent.click(screen.getByRole('menuitem', { name: '提交验收' }));

    // Optimistically placed in the target column before the request resolves.
    expect(within(column('待验收')).getByText('乐观移动')).toBeInTheDocument();
    expect(within(column('进行中')).queryByText('乐观移动')).not.toBeInTheDocument();
    expect(apiMocks.moveTaskStatus).toHaveBeenCalledWith('TF-101', 'in_review');

    await act(async () => {
      resolveMove({});
    });
    expect(await screen.findByText('TF-101 已移动到「待验收」')).toBeInTheDocument();
  });

  it('rolls back the card and shows an error toast when the move fails', async () => {
    const original = [makeTask({ id: 'TF-101', title: '回滚任务', status: 'in_progress' })];
    loadState(original);
    apiMocks.moveTaskStatus.mockRejectedValue(
      new ApiError(409, 'STATE_CONFLICT', '当前状态不能直接流转到目标状态。'),
    );
    apiMocks.refreshAll.mockImplementation(async () => {
      loadState(original);
    });
    renderBoard();

    fireEvent.click(screen.getByRole('button', { name: 'TF-101 更多操作' }));
    fireEvent.click(screen.getByRole('menuitem', { name: '提交验收' }));

    expect(within(column('待验收')).getByText('回滚任务')).toBeInTheDocument();

    await waitFor(() => {
      expect(apiMocks.refreshAll).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(within(column('进行中')).getByText('回滚任务')).toBeInTheDocument();
    });
    expect(within(column('待验收')).queryByText('回滚任务')).not.toBeInTheDocument();
    expect(
      await screen.findByText('当前状态不能直接流转到目标状态。'),
    ).toBeInTheDocument();
  });

  it('accepts a review card through the menu into the completed tab', async () => {
    loadState(
      [makeTask({ id: 'TF-101', title: '待验收任务', status: 'in_review' })],
      initiator,
    );
    renderBoard();

    fireEvent.click(screen.getByRole('button', { name: 'TF-101 更多操作' }));
    fireEvent.click(screen.getByRole('menuitem', { name: '验收通过' }));

    expect(apiMocks.moveTaskStatus).toHaveBeenCalledWith('TF-101', 'done');
    // Optimistically removed from the review column.
    expect(within(column('待验收')).queryByText('待验收任务')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '已完成' }));
    const doneSection = screen.getByRole('region', { name: '已完成的 Task' });
    expect(within(doneSection).getByText('待验收任务')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText('TF-101 已移动到「已完成」')).toBeInTheDocument();
    });
  });
});
