// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { EditTaskDrawer } from '../components/EditTaskDrawer';
import { ToastProvider } from '../components/ui/Toast';
import type { Task } from '../lib/types';

const apiMocks = vi.hoisted(() => ({
  updateTask: vi.fn(),
  uploadAttachment: vi.fn(),
}));

vi.mock('../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/api')>();
  return { ...actual, ...apiMocks };
});

const task: Task = {
  id: 'TF-101',
  title: '旧标题',
  description: '旧描述',
  techSolution: '旧方案',
  status: 'forming',
  priority: 'medium',
  dueDate: '2026-02-01',
  initiatorId: 'u-init',
  ownerId: 'u-owner',
  teamSizeTarget: null,
  teamNeeds: '',
  blocked: false,
  blockedReason: '',
  archivedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  tags: ['旧标签'],
  repos: [{ id: 'r1', name: 'repo-a', url: 'https://github.com/acme/repo-a' }],
  members: [],
};

beforeEach(() => {
  apiMocks.updateTask.mockReset();
  apiMocks.uploadAttachment.mockReset();
  apiMocks.updateTask.mockResolvedValue(task);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('EditTaskDrawer', () => {
  it('validates a non-empty title before saving', () => {
    const onClose = vi.fn();
    render(<EditTaskDrawer task={task} open onClose={onClose} />);
    const titleInput = screen.getByDisplayValue('旧标题');
    fireEvent.change(titleInput, { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: '保存修改' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Task 标题不能为空。');
    expect(apiMocks.updateTask).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.change(titleInput, { target: { value: '新标题' } });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('submits all editable fields including replaced tags and repos', async () => {
    const onClose = vi.fn();
    render(<EditTaskDrawer task={task} open onClose={onClose} />);

    fireEvent.change(screen.getByDisplayValue('旧标题'), { target: { value: '新标题' } });
    fireEvent.change(screen.getByLabelText('需求描述 (Markdown)'), {
      target: { value: '新描述' },
    });
    fireEvent.change(screen.getByLabelText('技术方案 (Markdown)'), {
      target: { value: '新方案' },
    });
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'high' } });
    fireEvent.change(screen.getByLabelText('截止日期'), { target: { value: '2026-05-01' } });
    fireEvent.change(screen.getByPlaceholderText('后端, 基础设施'), {
      target: { value: '后端，AI' },
    });
    fireEvent.change(screen.getByPlaceholderText('仓库名'), { target: { value: 'repo-b' } });
    fireEvent.change(screen.getByPlaceholderText('https://github.com/acme/repo'), {
      target: { value: 'https://github.com/acme/repo-b' },
    });
    fireEvent.click(screen.getByRole('button', { name: '添加代码仓' }));
    const nameInputs = screen.getAllByPlaceholderText('仓库名');
    const urlInputs = screen.getAllByPlaceholderText('https://github.com/acme/repo');
    fireEvent.change(nameInputs[1], { target: { value: 'repo-c' } });
    fireEvent.change(urlInputs[1], { target: { value: 'https://github.com/acme/repo-c' } });

    fireEvent.click(screen.getByRole('button', { name: '保存修改' }));
    await waitFor(() => {
      expect(apiMocks.updateTask).toHaveBeenCalledWith('TF-101', {
        title: '新标题',
        description: '新描述',
        techSolution: '新方案',
        priority: 'high',
        dueDate: '2026-05-01',
        tags: ['后端', 'AI'],
        repos: [
          { id: 'r1', name: 'repo-b', url: 'https://github.com/acme/repo-b' },
          { name: 'repo-c', url: 'https://github.com/acme/repo-c' },
        ],
      });
    });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it('uploads an image and appends markdown to the description', async () => {
    apiMocks.uploadAttachment.mockResolvedValue({
      id: 'att-9',
      taskId: 'TF-101',
      originalName: 'arch.png',
      mimeType: 'image/png',
      size: 5,
      createdAt: '2026-01-01T00:00:00.000Z',
    });
    const onClose = vi.fn();
    render(
      <ToastProvider>
        <EditTaskDrawer task={task} open onClose={onClose} />
      </ToastProvider>,
    );

    const file = new File(['image'], 'arch.png', { type: 'image/png' });
    fireEvent.change(screen.getByLabelText('上传图片到需求描述'), {
      target: { files: [file] },
    });
    await waitFor(() => expect(apiMocks.uploadAttachment).toHaveBeenCalledWith('TF-101', file));
    const description = screen.getByLabelText('需求描述 (Markdown)');
    await waitFor(() => {
      expect(description).toHaveValue(
        '旧描述\n![arch.png](/api/v1/attachments/att-9)\n',
      );
    });
    expect(await screen.findByText('图片已上传，保存修改后生效')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '保存修改' }));
    await waitFor(() => {
      expect(apiMocks.updateTask).toHaveBeenCalledWith(
        'TF-101',
        expect.objectContaining({
          description: '旧描述\n![arch.png](/api/v1/attachments/att-9)\n',
        }),
      );
    });
  });
});
