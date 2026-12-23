// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { LoginPage } from '../pages/LoginPage';
import { resetSnapshotLoggedOut } from '../lib/db';
import { ApiError } from '../lib/http';
import type { User } from '../lib/types';

const apiMocks = vi.hoisted(() => ({
  fetchAuthStatus: vi.fn(),
  login: vi.fn(),
  registerWithInvite: vi.fn(),
  createFirstAdmin: vi.fn(),
}));

vi.mock('../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/api')>();
  return { ...actual, ...apiMocks };
});

const user: User = {
  id: 'u-1',
  username: 'zhangwei',
  name: '张伟',
  systemRole: 'admin',
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
};

function renderLogin(path = '/login') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/invite" element={<LoginPage />} />
        <Route path="/board" element={<div>看板占位</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  resetSnapshotLoggedOut();
  for (const fn of Object.values(apiMocks)) {
    fn.mockReset();
  }
  apiMocks.fetchAuthStatus.mockResolvedValue({ initialized: true });
  apiMocks.login.mockResolvedValue(user);
  apiMocks.registerWithInvite.mockResolvedValue({ ...user, systemRole: 'member' });
  apiMocks.createFirstAdmin.mockResolvedValue(user);
});

afterEach(() => {
  cleanup();
  resetSnapshotLoggedOut();
  vi.restoreAllMocks();
});

describe('LoginPage login flow', () => {
  it('submits credentials and navigates to the board on success', async () => {
    renderLogin();
    await screen.findByRole('button', { name: '登录进入看板' });

    fireEvent.change(screen.getByPlaceholderText('例如：zhangwei'), {
      target: { value: 'zhangwei' },
    });
    fireEvent.change(screen.getByPlaceholderText('请输入密码'), {
      target: { value: 'taskfactory' },
    });
    fireEvent.click(screen.getByRole('button', { name: '登录进入看板' }));

    await waitFor(() => {
      expect(apiMocks.login).toHaveBeenCalledWith('zhangwei', 'taskfactory');
    });
    expect(await screen.findByText('看板占位')).toBeInTheDocument();
  });

  it('shows the server error message on failed login and toggles password visibility', async () => {
    apiMocks.login.mockRejectedValue(
      new ApiError(401, 'INVALID_CREDENTIALS', '账号或密码不正确，请重试。'),
    );
    renderLogin();
    await screen.findByRole('button', { name: '登录进入看板' });

    const password = screen.getByPlaceholderText('请输入密码');
    expect(password).toHaveAttribute('type', 'password');
    fireEvent.click(screen.getByRole('button', { name: '显示密码' }));
    expect(password).toHaveAttribute('type', 'text');
    fireEvent.click(screen.getByRole('button', { name: '隐藏密码' }));
    expect(password).toHaveAttribute('type', 'password');

    fireEvent.change(screen.getByPlaceholderText('例如：zhangwei'), {
      target: { value: 'zhangwei' },
    });
    fireEvent.change(password, { target: { value: 'wrong' } });
    fireEvent.click(screen.getByRole('button', { name: '登录进入看板' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('账号或密码不正确，请重试。');
    expect(screen.queryByText('看板占位')).not.toBeInTheDocument();
  });
});

describe('LoginPage invite registration flow', () => {
  it('prefills the invite code from the URL and registers the member', async () => {
    renderLogin('/invite?code=INV-2026-TEST');
    await screen.findByRole('button', { name: '通过邀请注册并登录' });

    expect(screen.getByRole('tab', { name: '邀请注册' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByDisplayValue('INV-2026-TEST')).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('你的显示名'), { target: { value: '林晓' } });
    fireEvent.change(screen.getByPlaceholderText('例如：lixia'), {
      target: { value: 'linxiao' },
    });
    fireEvent.change(screen.getByPlaceholderText('至少 8 位字符'), {
      target: { value: 'password123' },
    });
    fireEvent.click(screen.getByRole('button', { name: '通过邀请注册并登录' }));

    await waitFor(() => {
      expect(apiMocks.registerWithInvite).toHaveBeenCalledWith({
        code: 'INV-2026-TEST',
        name: '林晓',
        username: 'linxiao',
        password: 'password123',
      });
    });
    expect(await screen.findByText('看板占位')).toBeInTheDocument();
  });

  it('shows invite errors and clears them when switching tabs', async () => {
    apiMocks.registerWithInvite.mockRejectedValue(
      new ApiError(400, 'INVITE_EXPIRED', '该邀请链接已过期，请联系 Admin 重新生成。'),
    );
    renderLogin('/invite?code=INV-OLD');
    await screen.findByRole('button', { name: '通过邀请注册并登录' });

    fireEvent.change(screen.getByPlaceholderText('你的显示名'), { target: { value: '林晓' } });
    fireEvent.change(screen.getByPlaceholderText('例如：lixia'), {
      target: { value: 'linxiao' },
    });
    fireEvent.change(screen.getByPlaceholderText('至少 8 位字符'), {
      target: { value: 'password123' },
    });
    fireEvent.click(screen.getByRole('button', { name: '通过邀请注册并登录' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('该邀请链接已过期');

    fireEvent.click(screen.getByRole('tab', { name: '登录' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('LoginPage first admin setup flow', () => {
  it('validates fields locally before calling the setup API', async () => {
    apiMocks.fetchAuthStatus.mockResolvedValue({ initialized: false });
    renderLogin();
    await screen.findByRole('button', { name: '创建管理员账号' });

    fireEvent.click(screen.getByRole('button', { name: '创建管理员账号' }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      '请填写完整的姓名、账号，并设置至少 8 位密码。',
    );
    expect(apiMocks.createFirstAdmin).not.toHaveBeenCalled();

    fireEvent.change(screen.getByPlaceholderText('管理员姓名'), { target: { value: '张伟' } });
    fireEvent.change(screen.getByPlaceholderText('例如：admin'), {
      target: { value: 'zhangwei' },
    });
    fireEvent.change(screen.getByPlaceholderText('至少 8 位字符'), {
      target: { value: 'short' },
    });
    fireEvent.click(screen.getByRole('button', { name: '创建管理员账号' }));
    expect(screen.getByRole('alert')).toHaveTextContent('至少 8 位密码');
    expect(apiMocks.createFirstAdmin).not.toHaveBeenCalled();

    fireEvent.change(screen.getByPlaceholderText('至少 8 位字符'), {
      target: { value: 'taskfactory' },
    });
    fireEvent.click(screen.getByRole('button', { name: '创建管理员账号' }));

    await waitFor(() => {
      expect(apiMocks.createFirstAdmin).toHaveBeenCalledWith({
        name: '张伟',
        username: 'zhangwei',
        password: 'taskfactory',
      });
    });
    expect(await screen.findByText('看板占位')).toBeInTheDocument();
  });

  it('shows a generic error when setup fails for a non-API reason', async () => {
    apiMocks.fetchAuthStatus.mockResolvedValue({ initialized: false });
    apiMocks.createFirstAdmin.mockRejectedValue(new Error('network'));
    renderLogin();
    await screen.findByRole('button', { name: '创建管理员账号' });

    fireEvent.change(screen.getByPlaceholderText('管理员姓名'), { target: { value: '张伟' } });
    fireEvent.change(screen.getByPlaceholderText('例如：admin'), {
      target: { value: 'zhangwei' },
    });
    fireEvent.change(screen.getByPlaceholderText('至少 8 位字符'), {
      target: { value: 'taskfactory' },
    });
    fireEvent.click(screen.getByRole('button', { name: '创建管理员账号' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('操作失败，请稍后重试。');
  });
});
