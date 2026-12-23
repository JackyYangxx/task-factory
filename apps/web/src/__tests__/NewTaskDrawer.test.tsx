// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NewTaskDrawer } from '../components/NewTaskDrawer';
import { ToastProvider } from '../components/ui/Toast';

const apiMocks = vi.hoisted(() => ({
  createTask: vi.fn(),
  uploadAttachment: vi.fn(),
  updateTask: vi.fn(),
}));

vi.mock('../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/api')>();
  return { ...actual, ...apiMocks };
});

beforeEach(() => {
  apiMocks.createTask.mockReset();
  apiMocks.uploadAttachment.mockReset();
  apiMocks.updateTask.mockReset();
  apiMocks.createTask.mockResolvedValue({ id: 'TF-110', title: '支持 Webhook 事件推送' });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('NewTaskDrawer validation', () => {
  it('shows a title error and keeps the form open when the title is empty', () => {
    const onClose = vi.fn();
    render(<NewTaskDrawer open onClose={onClose} />);

    fireEvent.click(screen.getByRole('button', { name: '创建 Task' }));

    expect(screen.getByRole('alert')).toHaveTextContent('请输入 Task 标题后再创建。');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(apiMocks.createTask).not.toHaveBeenCalled();

    // Whitespace-only titles are rejected too.
    const titleInput = screen.getByPlaceholderText('例如：支持 Webhook 事件推送');
    fireEvent.change(titleInput, { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: '创建 Task' }));
    expect(screen.getByRole('alert')).toHaveTextContent('请输入 Task 标题后再创建。');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('clears the title error when the user starts typing', () => {
    const onClose = vi.fn();
    render(<NewTaskDrawer open onClose={onClose} />);

    fireEvent.click(screen.getByRole('button', { name: '创建 Task' }));
    expect(screen.getByRole('alert')).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('例如：支持 Webhook 事件推送'), {
      target: { value: '支持 Webhook 事件推送' },
    });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText('例如：支持 Webhook 事件推送')).toHaveAttribute(
      'aria-invalid',
      'false',
    );
  });

  it('submits trimmed tags and default fields, then closes the drawer', async () => {
    const onClose = vi.fn();
    render(<NewTaskDrawer open onClose={onClose} />);

    fireEvent.change(screen.getByPlaceholderText('例如：支持 Webhook 事件推送'), {
      target: { value: '支持 Webhook 事件推送' },
    });
    fireEvent.change(screen.getByPlaceholderText('后端, 基础设施'), {
      target: { value: '后端, 基础设施' },
    });

    fireEvent.click(screen.getByRole('button', { name: '创建 Task' }));

    await waitFor(() => {
      expect(apiMocks.createTask).toHaveBeenCalledTimes(1);
    });
    expect(apiMocks.createTask).toHaveBeenCalledWith({
      title: '支持 Webhook 事件推送',
      description: '',
      priority: 'medium',
      dueDate: null,
      tags: ['后端', '基础设施'],
      repos: [],
    });
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  it('submits description, priority, due date and repositories', async () => {
    const onClose = vi.fn();
    render(<NewTaskDrawer open onClose={onClose} />);

    fireEvent.change(screen.getByPlaceholderText('例如：支持 Webhook 事件推送'), {
      target: { value: '支持 Webhook 事件推送' },
    });
    fireEvent.change(screen.getByLabelText('需求描述 (Markdown)'), {
      target: { value: '## 目标\n- 推送事件' },
    });
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'high' } });
    fireEvent.change(screen.getByLabelText('截止日期'), { target: { value: '2026-04-30' } });

    fireEvent.click(screen.getByRole('button', { name: '添加代码仓' }));
    fireEvent.change(screen.getByPlaceholderText('仓库名'), { target: { value: 'task-factory' } });
    fireEvent.change(screen.getByPlaceholderText('https://github.com/acme/repo'), {
      target: { value: 'https://github.com/acme/task-factory' },
    });

    fireEvent.click(screen.getByRole('button', { name: '创建 Task' }));

    await waitFor(() => {
      expect(apiMocks.createTask).toHaveBeenCalledWith({
        title: '支持 Webhook 事件推送',
        description: '## 目标\n- 推送事件',
        priority: 'high',
        dueDate: '2026-04-30',
        tags: [],
        repos: [{ name: 'task-factory', url: 'https://github.com/acme/task-factory' }],
      });
    });
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it('uploads pending images after creating the task and updates the description', async () => {
    const onClose = vi.fn();
    const onCreated = vi.fn();
    apiMocks.createTask.mockResolvedValue({ id: 'TF-110', title: '带图片的任务' });
    apiMocks.uploadAttachment.mockResolvedValue({
      id: 'att-1',
      taskId: 'TF-110',
      originalName: 'diagram.png',
      mimeType: 'image/png',
      size: 4,
      createdAt: '2026-01-01T00:00:00.000Z',
    });
    apiMocks.updateTask.mockResolvedValue({ id: 'TF-110' });

    render(<NewTaskDrawer open onClose={onClose} onCreated={onCreated} />);

    fireEvent.change(screen.getByPlaceholderText('例如：支持 Webhook 事件推送'), {
      target: { value: '带图片的任务' },
    });
    fireEvent.change(screen.getByLabelText('需求描述 (Markdown)'), {
      target: { value: '原有描述' },
    });
    const file = new File(['png!'], 'diagram.png', { type: 'image/png' });
    fireEvent.change(screen.getByLabelText('添加图片'), { target: { files: [file] } });

    expect(screen.getByText('diagram.png')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '创建 Task' }));

    await waitFor(() => {
      expect(apiMocks.uploadAttachment).toHaveBeenCalledWith('TF-110', file);
    });
    await waitFor(() => {
      expect(apiMocks.updateTask).toHaveBeenCalledWith('TF-110', {
        description: '原有描述\n\n![diagram.png](/api/v1/attachments/att-1)\n',
      });
    });
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith('TF-110'));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it('removes pending images before submitting', () => {
    render(<NewTaskDrawer open onClose={vi.fn()} />);
    const file = new File(['x'], 'draft.png', { type: 'image/png' });
    fireEvent.change(screen.getByLabelText('添加图片'), { target: { files: [file] } });
    expect(screen.getByText('draft.png')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '移除图片 draft.png' }));
    expect(screen.queryByText('draft.png')).not.toBeInTheDocument();
  });

  it('keeps the drawer open and shows a toast when creating fails', async () => {
    const onClose = vi.fn();
    apiMocks.createTask.mockRejectedValue(new Error('boom'));
    render(
      <ToastProvider>
        <NewTaskDrawer open onClose={onClose} />
      </ToastProvider>,
    );

    fireEvent.change(screen.getByPlaceholderText('例如：支持 Webhook 事件推送'), {
      target: { value: '失败任务' },
    });
    fireEvent.click(screen.getByRole('button', { name: '创建 Task' }));

    expect(await screen.findByText('创建失败，请重试。')).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});
