// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { setSnapshot } from '../lib/db';
import type { ProgressEntry, Task, User } from '../lib/types';
import { TaskDetailPage } from '../pages/TaskDetailPage';

const apiMocks = vi.hoisted(() => ({
  addEntry: vi.fn(),
  addMember: vi.fn(),
  archiveTask: vi.fn(),
  cancelTask: vi.fn(),
  claimTask: vi.fn(),
  deleteEntry: vi.fn(),
  leaveTask: vi.fn(),
  moveTaskStatus: vi.fn(),
  removeMember: vi.fn(),
  setOwner: vi.fn(),
  unblockTask: vi.fn(),
  updateEntry: vi.fn(),
  updateMemberResponsibility: vi.fn(),
  uploadAttachment: vi.fn(),
}));

vi.mock('../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/api')>();
  return { ...actual, ...apiMocks };
});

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

const admin: User = {
  id: 'u-admin',
  username: 'admin',
  name: '管理员',
  systemRole: 'admin',
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
};

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 'TF-101',
    title: '支持 Webhook 事件推送',
    description: '需求描述内容',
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

function makeEntry(overrides: Partial<ProgressEntry> = {}): ProgressEntry {
  return {
    id: 'e',
    taskId: 'TF-101',
    authorId: owner.id,
    type: 'progress',
    content: '进展内容',
    source: 'web',
    editedAt: null,
    deletedAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

// Intentionally unsorted in the snapshot: visibleEntries sorts newest first.
const timelineEntries: ProgressEntry[] = [
  makeEntry({
    id: 'e-old',
    content: '## 旧进展标题\n\n详细说明 OLD-BODY',
    createdAt: '2026-01-01T00:00:00.000Z',
  }),
  makeEntry({
    id: 'e-sys',
    authorId: null,
    type: 'system',
    source: 'system',
    content: 'Owner 认领了 Task',
    createdAt: '2026-01-02T00:00:00.000Z',
  }),
  makeEntry({
    id: 'e-new',
    content: '## 最新进展标题\n\n最新说明 NEW-BODY',
    createdAt: '2026-01-03T00:00:00.000Z',
  }),
];

function loadSnapshot(
  currentUser: User,
  task: Task = makeTask(),
  entries: ProgressEntry[] = timelineEntries,
) {
  setSnapshot({
    users: [admin, owner, initiator, member],
    tasks: [task],
    entries,
    invites: [],
    apiTokens: [],
    currentUser,
    ready: true,
  });
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/tasks/TF-101']}>
      <Routes>
        <Route path="/tasks/:id" element={<TaskDetailPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  for (const fn of Object.values(apiMocks)) {
    fn.mockReset();
    fn.mockResolvedValue({});
  }
});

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
  vi.restoreAllMocks();
});

describe('TaskDetailPage timeline', () => {
  it('expands only the latest non-system entry by default and can expand older ones', async () => {
    loadSnapshot(owner);
    renderPage();

    // Latest non-system entry (e-new) is expanded; system event is plain text; e-old is collapsed.
    expect(screen.getAllByRole('button', { name: '收起进展详情' })).toHaveLength(1);
    expect(screen.getByRole('heading', { name: '最新进展标题' })).toBeInTheDocument();
    expect(screen.getByText(/系统事件：Owner 认领了 Task/)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '旧进展标题' })).not.toBeInTheDocument();

    const collapsed = screen.getByRole('button', { name: /旧进展标题/ });
    expect(collapsed).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(collapsed);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: '旧进展标题' })).toBeInTheDocument();
    });
    expect(screen.getByText('详细说明 OLD-BODY')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: '收起进展详情' })).toHaveLength(2);
    expect(screen.queryByRole('button', { name: /旧进展标题/ })).not.toBeInTheDocument();
  });
});

describe('TaskDetailPage permissions', () => {
  it('hides acceptance buttons from the owner when the task is in review', () => {
    loadSnapshot(owner, makeTask({ status: 'in_review', ownerId: owner.id }));
    renderPage();

    expect(screen.getByText('待验收')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '验收通过' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '打回进行中' })).not.toBeInTheDocument();
  });

  it('lets the initiator accept or reject a task in review and calls moveTaskStatus', async () => {
    loadSnapshot(initiator, makeTask({ status: 'in_review', ownerId: owner.id }));
    renderPage();

    expect(screen.getByRole('button', { name: '验收通过' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '打回进行中' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '验收通过' }));
    await waitFor(() => {
      expect(apiMocks.moveTaskStatus).toHaveBeenCalledWith('TF-101', 'done');
    });
  });

  it('lets an admin accept or reject a task in review', () => {
    loadSnapshot(admin, makeTask({ status: 'in_review', ownerId: owner.id }));
    renderPage();

    expect(screen.getByRole('button', { name: '验收通过' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '打回进行中' })).toBeInTheDocument();
  });

  it('shows 退出协作 to a task member and lets them confirm leaving', async () => {
    const task = makeTask({
      members: [{ userId: member.id, responsibility: '后端实现' }],
    });
    loadSnapshot(member, task);
    renderPage();

    const leaveButton = screen.getByRole('button', { name: '退出协作' });
    expect(leaveButton).toBeInTheDocument();

    fireEvent.click(leaveButton);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('退出协作？')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '确认退出' }));
    await waitFor(() => {
      expect(apiMocks.leaveTask).toHaveBeenCalledWith('TF-101');
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('does not show 退出协作 to the owner', () => {
    const task = makeTask({
      status: 'in_progress',
      ownerId: owner.id,
      members: [{ userId: member.id, responsibility: '后端实现' }],
    });
    loadSnapshot(owner, task);
    renderPage();

    expect(screen.queryByRole('button', { name: '退出协作' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '提交验收' })).toBeInTheDocument();
  });
});

describe('TaskDetailPage progress composer', () => {
  it('uploads attachments and publishes progress with attachmentIds', async () => {
    apiMocks.uploadAttachment.mockResolvedValue({
      id: 'att-1',
      taskId: 'TF-101',
      originalName: '截图.png',
      mimeType: 'image/png',
      size: 3,
      createdAt: '2026-01-01T00:00:00.000Z',
    });
    loadSnapshot(owner);
    renderPage();

    const publish = screen.getByRole('button', { name: '发布进展' });
    expect(publish).toBeDisabled();

    const file = new File(['png'], '截图.png', { type: 'image/png' });
    fireEvent.change(screen.getByLabelText('上传附件'), { target: { files: [file] } });
    expect(await screen.findByText('截图.png')).toBeInTheDocument();
    expect(apiMocks.uploadAttachment).toHaveBeenCalledWith('TF-101', file);

    fireEvent.change(screen.getByLabelText('进展类型'), { target: { value: 'block' } });
    fireEvent.change(screen.getByLabelText('记录最新进展'), {
      target: { value: '等待接口联调' },
    });
    fireEvent.click(publish);

    await waitFor(() => {
      expect(apiMocks.addEntry).toHaveBeenCalledWith('TF-101', {
        type: 'block',
        content: '等待接口联调',
        attachmentIds: ['att-1'],
      });
    });
    await waitFor(() => {
      expect(screen.getByLabelText('记录最新进展')).toHaveValue('');
    });
    expect(screen.queryByText('截图.png')).not.toBeInTheDocument();
  });

  it('removes a pending attachment before publishing', async () => {
    apiMocks.uploadAttachment.mockResolvedValue({
      id: 'att-2',
      taskId: 'TF-101',
      originalName: '待移除.txt',
      mimeType: 'text/plain',
      size: 1,
      createdAt: '2026-01-01T00:00:00.000Z',
    });
    loadSnapshot(owner);
    renderPage();
    const file = new File(['x'], '待移除.txt', { type: 'text/plain' });
    fireEvent.change(screen.getByLabelText('上传附件'), { target: { files: [file] } });
    expect(await screen.findByText('待移除.txt')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '移除附件 待移除.txt' }));
    expect(screen.queryByText('待移除.txt')).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('记录最新进展'), { target: { value: '无附件进展' } });
    fireEvent.click(screen.getByRole('button', { name: '发布进展' }));
    await waitFor(() => {
      expect(apiMocks.addEntry).toHaveBeenCalledWith('TF-101', {
        type: 'progress',
        content: '无附件进展',
        attachmentIds: [],
      });
    });
  });
});

describe('TaskDetailPage entry ownership, attachments and sources', () => {
  it('edits and deletes own entries through the UI', async () => {
    const ownEntry = makeEntry({
      id: 'e-own',
      content: '## 我的进展\n\n初始内容',
      createdAt: '2026-01-03T00:00:00.000Z',
    });
    const otherEntry = makeEntry({
      id: 'e-other',
      authorId: initiator.id,
      content: '## 发起人的进展\n\n内容',
      createdAt: '2026-01-01T00:00:00.000Z',
    });
    loadSnapshot(owner, makeTask(), [otherEntry, ownEntry]);
    renderPage();
    const timeline = screen.getByRole('region', { name: '进展时间线' });

    fireEvent.click(within(timeline).getByRole('button', { name: '编辑' }));
    const editor = screen.getByLabelText('编辑进展内容');
    expect(editor).toHaveValue(ownEntry.content);
    fireEvent.change(editor, { target: { value: '修改后的内容' } });
    fireEvent.click(screen.getByRole('button', { name: '保存修改' }));
    await waitFor(() => {
      expect(apiMocks.updateEntry).toHaveBeenCalledWith('e-own', '修改后的内容');
    });

    fireEvent.click(await within(timeline).findByRole('button', { name: '删除' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('删除这条进展？')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: '删除' }));
    await waitFor(() => {
      expect(apiMocks.deleteEntry).toHaveBeenCalledWith('e-own');
    });
  });

  it('does not offer edit/delete on other people entries or system events', () => {
    loadSnapshot(owner, makeTask(), [
      makeEntry({
        id: 'e-other',
        authorId: initiator.id,
        content: '## 别人的进展\n\n内容',
        createdAt: '2026-01-03T00:00:00.000Z',
      }),
      makeEntry({
        id: 'e-sys',
        authorId: null,
        type: 'system',
        source: 'system',
        content: '系统记录',
        createdAt: '2026-01-02T00:00:00.000Z',
      }),
    ]);
    renderPage();
    const timeline = screen.getByRole('region', { name: '进展时间线' });
    expect(within(timeline).queryByRole('button', { name: '编辑' })).not.toBeInTheDocument();
    expect(within(timeline).queryByRole('button', { name: '删除' })).not.toBeInTheDocument();
  });

  it('renders attachment downloads, image previews, source badges and AI author hint', () => {
    const entry = makeEntry({
      id: 'e-mcp',
      authorId: initiator.id,
      content: '## AI 总结\n\n本周完成联调',
      source: 'mcp',
      createdAt: '2026-01-03T00:00:00.000Z',
      attachments: [
        {
          id: 'att-pdf',
          taskId: 'TF-101',
          originalName: 'spec.pdf',
          mimeType: 'application/pdf',
          size: 128,
          createdAt: '2026-01-03T00:00:00.000Z',
        },
        {
          id: 'att-img',
          taskId: 'TF-101',
          originalName: 'shot.png',
          mimeType: 'image/png',
          size: 64,
          createdAt: '2026-01-03T00:00:00.000Z',
        },
      ],
    });
    loadSnapshot(owner, makeTask(), [entry]);
    renderPage();

    expect(screen.getByText('MCP')).toBeInTheDocument();
    expect(screen.getByText(/发起人 \(AI Agent\)/)).toBeInTheDocument();

    const pdfLink = screen.getByTitle('下载 spec.pdf');
    expect(pdfLink).toHaveAttribute('href', '/api/v1/attachments/att-pdf');
    expect(within(pdfLink).getByText('spec.pdf')).toBeInTheDocument();

    const img = screen.getByAltText('shot.png');
    expect(img).toHaveAttribute('src', '/api/v1/attachments/att-img');
    expect(screen.getByTitle('查看 shot.png')).toHaveAttribute(
      'href',
      '/api/v1/attachments/att-img',
    );
  });
});

describe('TaskDetailPage blocked, archive and workflow controls', () => {
  it('shows the blocked banner and only privileged roles can unblock', async () => {
    const blockedTask = makeTask({
      blocked: true,
      blockedReason: '等待接口联调',
      members: [{ userId: member.id, responsibility: '测试' }],
    });
    loadSnapshot(owner, blockedTask);
    renderPage();

    expect(screen.getByRole('status')).toHaveTextContent('当前处于阻塞状态：等待接口联调');
    fireEvent.click(screen.getByRole('button', { name: '解除阻塞' }));
    await waitFor(() => {
      expect(apiMocks.unblockTask).toHaveBeenCalledWith('TF-101');
    });

    cleanup();
    loadSnapshot(member, blockedTask);
    renderPage();
    expect(screen.getByRole('status')).toHaveTextContent('等待接口联调');
    expect(screen.queryByRole('button', { name: '解除阻塞' })).not.toBeInTheDocument();
  });

  it('shows cancel for unfinished tasks and archive only for done/cancelled tasks', async () => {
    loadSnapshot(owner, makeTask({ status: 'in_progress' }));
    renderPage();
    expect(screen.getByRole('button', { name: '取消 Task' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '归档' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '取消 Task' }));
    let dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('取消这个 Task？')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: '确认取消' }));
    await waitFor(() => expect(apiMocks.cancelTask).toHaveBeenCalledWith('TF-101'));

    cleanup();
    loadSnapshot(owner, makeTask({ status: 'done' }));
    renderPage();
    expect(screen.queryByRole('button', { name: '取消 Task' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '归档' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '归档' }));
    dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('归档这个 Task？')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: '确认归档' }));
    await waitFor(() => expect(apiMocks.archiveTask).toHaveBeenCalledWith('TF-101'));

    cleanup();
    loadSnapshot(initiator, makeTask({ status: 'cancelled' }));
    renderPage();
    expect(screen.getByRole('button', { name: '归档' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '取消 Task' })).not.toBeInTheDocument();

    cleanup();
    loadSnapshot(member, makeTask({
      status: 'in_progress',
      members: [{ userId: member.id, responsibility: '测试' }],
    }));
    renderPage();
    expect(screen.queryByRole('button', { name: '取消 Task' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '归档' })).not.toBeInTheDocument();
  });

  it('hides editing, publishing and archive actions on archived tasks', () => {
    loadSnapshot(
      owner,
      makeTask({
        status: 'done',
        archivedAt: '2026-01-06T00:00:00.000Z',
      }),
      [],
    );
    renderPage();
    expect(screen.getByText('已归档')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '归档' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '编辑' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('记录最新进展')).not.toBeInTheDocument();
  });

  it('lets a member claim an open task with team requirements', async () => {
    loadSnapshot(
      member,
      makeTask({ status: 'open', ownerId: null, initiatorId: initiator.id }),
    );
    renderPage();

    fireEvent.click(screen.getByRole('button', { name: '认领 Task' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('认领 TF-101')).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText('目标人数（可选）'), {
      target: { value: '3' },
    });
    fireEvent.change(within(dialog).getByLabelText('所需能力 / 角色（可选）'), {
      target: { value: '熟悉 dnd-kit' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: '认领 Task' }));

    await waitFor(() => {
      expect(apiMocks.claimTask).toHaveBeenCalledWith('TF-101', {
        teamSizeTarget: 3,
        teamNeeds: '熟悉 dnd-kit',
      });
    });

    cleanup();
    loadSnapshot(member, makeTask({ status: 'forming' }));
    renderPage();
    expect(screen.queryByRole('button', { name: '认领 Task' })).not.toBeInTheDocument();
  });

  it('shows move controls according to status and role', async () => {
    loadSnapshot(owner, makeTask({ status: 'forming' }));
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: '开始执行' }));
    await waitFor(() => {
      expect(apiMocks.moveTaskStatus).toHaveBeenCalledWith('TF-101', 'in_progress');
    });

    cleanup();
    loadSnapshot(owner, makeTask({ status: 'in_progress' }));
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: '提交验收' }));
    await waitFor(() => {
      expect(apiMocks.moveTaskStatus).toHaveBeenCalledWith('TF-101', 'in_review');
    });

    cleanup();
    loadSnapshot(initiator, makeTask({ status: 'in_review' }));
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: '打回进行中' }));
    await waitFor(() => {
      expect(apiMocks.moveTaskStatus).toHaveBeenCalledWith('TF-101', 'in_progress');
    });

    cleanup();
    loadSnapshot(
      member,
      makeTask({
        status: 'in_progress',
        members: [{ userId: member.id, responsibility: '测试' }],
      }),
    );
    renderPage();
    expect(screen.queryByRole('button', { name: '提交验收' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '开始执行' })).not.toBeInTheDocument();
  });
});

describe('TaskDetailPage member and owner management', () => {
  const memberTask = () =>
    makeTask({
      status: 'in_progress',
      ownerId: owner.id,
      members: [{ userId: member.id, responsibility: '后端实现' }],
    });

  it('shows edit and member controls only to permitted roles', () => {
    loadSnapshot(member, memberTask(), []);
    renderPage();
    expect(screen.queryByRole('button', { name: '编辑' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '添加' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '移除 协作成员' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '变更' })).not.toBeInTheDocument();

    cleanup();
    loadSnapshot(owner, memberTask(), []);
    renderPage();
    expect(screen.getByRole('button', { name: '编辑' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '添加' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '移除 协作成员' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '变更' })).not.toBeInTheDocument();
  });

  it('opens the edit drawer for eligible roles', () => {
    loadSnapshot(owner, memberTask(), []);
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: '编辑' }));
    expect(screen.getByRole('heading', { name: '编辑 TF-101' })).toBeInTheDocument();
  });

  it('adds, edits and removes members', async () => {
    loadSnapshot(owner, memberTask(), []);
    renderPage();

    fireEvent.click(screen.getByRole('button', { name: '添加' }));
    let dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('添加协作成员')).toBeInTheDocument();
    const select = within(dialog).getByRole('combobox');
    fireEvent.change(select, { target: { value: initiator.id } });
    fireEvent.change(within(dialog).getByPlaceholderText('例如：MCP 协议适配'), {
      target: { value: '编写测试' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: '添加成员' }));
    await waitFor(() => {
      expect(apiMocks.addMember).toHaveBeenCalledWith('TF-101', initiator.id, '编写测试');
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /协作成员 · 后端实现/ }));
    dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('编辑分工说明')).toBeInTheDocument();
    fireEvent.change(within(dialog).getByPlaceholderText('例如：MCP 协议适配'), {
      target: { value: '前端联调' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: '保存' }));
    await waitFor(() => {
      expect(apiMocks.updateMemberResponsibility).toHaveBeenCalledWith(
        'TF-101',
        member.id,
        '前端联调',
      );
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: '移除 协作成员' }));
    await waitFor(() => {
      expect(apiMocks.removeMember).toHaveBeenCalledWith('TF-101', member.id);
    });
  });

  it('lets admin change or clear the owner', async () => {
    loadSnapshot(admin, memberTask());
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: '变更' }));
    let dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('变更 Owner')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: /发起人/ }));
    await waitFor(() => {
      expect(apiMocks.setOwner).toHaveBeenCalledWith('TF-101', initiator.id);
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: '变更' }));
    dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: '重新设为待认领（清空 Owner）' }));
    await waitFor(() => {
      expect(apiMocks.setOwner).toHaveBeenCalledWith('TF-101', null);
    });
  });
});
