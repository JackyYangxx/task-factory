// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { ToastProvider } from '../components/ui/Toast';
import { setSnapshot } from '../lib/db';
import { ApiError } from '../lib/http';
import type { User } from '../lib/types';

const apiMocks = vi.hoisted(() => ({
  logout: vi.fn(),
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
const member: User = {
  id: 'u-member',
  username: 'member',
  name: '普通成员',
  systemRole: 'member',
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
};

function loadUser(user: User) {
  setSnapshot({
    users: [admin, member],
    tasks: [],
    entries: [],
    invites: [],
    apiTokens: [],
    currentUser: user,
    ready: true,
  });
}

function renderShell() {
  return render(
    <MemoryRouter initialEntries={['/board']}>
      <ToastProvider>
        <Routes>
          <Route path="/login" element={<div>登录页占位</div>} />
          <Route element={<AppShell />}>
            <Route path="/board" element={<div>看板内容占位</div>} />
            <Route path="/my-tasks" element={<div>我的 Task 占位</div>} />
            <Route path="/settings" element={<div>设置页占位</div>} />
          </Route>
        </Routes>
      </ToastProvider>
    </MemoryRouter>,
  );
}

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => state,
  });
}

beforeEach(() => {
  apiMocks.logout.mockReset();
  apiMocks.refreshAll.mockReset();
  apiMocks.logout.mockResolvedValue(undefined);
  apiMocks.refreshAll.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.useRealTimers();
  cleanup();
  delete (document as unknown as { visibilityState?: unknown }).visibilityState;
  document.documentElement.classList.remove('dark');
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

describe('AppShell navigation, menu and theme', () => {
  it('renders navigation, admin-only entry, refresh button and toggles theme', () => {
    loadUser(admin);
    renderShell();

    expect(screen.getByRole('link', { name: '看板' })).toHaveAttribute('href', '/board');
    expect(screen.getByRole('link', { name: '我的 Task' })).toHaveAttribute('href', '/my-tasks');
    expect(screen.getByRole('link', { name: '管理后台' })).toHaveAttribute('href', '/admin');
    expect(screen.getByRole('button', { name: '刷新数据' })).toBeInTheDocument();
    expect(screen.getByText('MCP 在线')).toBeInTheDocument();
    expect(screen.getByText('管理员')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '切换明暗主题' }));
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(localStorage.getItem('tf.theme.v1')).toBe('dark');
    fireEvent.click(screen.getByRole('button', { name: '切换明暗主题' }));
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(localStorage.getItem('tf.theme.v1')).toBe('light');

    cleanup();
    localStorage.clear();
    loadUser(member);
    renderShell();
    expect(screen.queryByRole('link', { name: '管理后台' })).not.toBeInTheDocument();
  });

  it('opens the user menu, closes on Escape and logs out to the login page', async () => {
    loadUser(member);
    renderShell();

    const menuButton = screen.getByRole('button', { name: /普通成员/ });
    fireEvent.click(menuButton);
    expect(screen.getByRole('menu')).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /个人设置与 Token/ })).toHaveAttribute(
      'href',
      '/settings',
    );

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    fireEvent.click(menuButton);
    fireEvent.click(screen.getByRole('menuitem', { name: '退出登录' }));
    await waitFor(() => expect(apiMocks.logout).toHaveBeenCalled());
    expect(await screen.findByText('登录页占位')).toBeInTheDocument();
  });
});

describe('AppShell polling and refresh', () => {
  it('polls every 30 seconds only while the document is visible', () => {
    vi.useFakeTimers();
    setVisibility('visible');
    loadUser(admin);
    renderShell();

    expect(apiMocks.refreshAll).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(29_999);
    });
    expect(apiMocks.refreshAll).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(apiMocks.refreshAll).toHaveBeenCalledTimes(1);
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(apiMocks.refreshAll).toHaveBeenCalledTimes(2);
  });

  it('skips hidden intervals and refreshes on focus and visibilitychange', () => {
    vi.useFakeTimers();
    setVisibility('hidden');
    loadUser(admin);
    renderShell();

    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(apiMocks.refreshAll).not.toHaveBeenCalled();

    setVisibility('visible');
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(apiMocks.refreshAll).toHaveBeenCalledTimes(1);

    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    expect(apiMocks.refreshAll).toHaveBeenCalledTimes(2);

    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(apiMocks.refreshAll).toHaveBeenCalledTimes(3);
  });

  it('disables the manual refresh button while refreshing', async () => {
    let finish: () => void = () => {};
    apiMocks.refreshAll.mockReturnValue(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );
    loadUser(admin);
    renderShell();

    const button = screen.getByRole('button', { name: '刷新数据' });
    fireEvent.click(button);
    expect(button).toBeDisabled();
    expect(apiMocks.refreshAll).toHaveBeenCalledTimes(1);

    await act(async () => {
      finish();
    });
    await waitFor(() => expect(button).not.toBeDisabled());
  });

  it('shows an error toast and re-enables refresh when refreshing fails', async () => {
    apiMocks.refreshAll.mockRejectedValue(new ApiError(500, 'INTERNAL', '服务暂时不可用'));
    loadUser(admin);
    renderShell();

    const button = screen.getByRole('button', { name: '刷新数据' });
    fireEvent.click(button);
    expect(await screen.findByText('服务暂时不可用')).toBeInTheDocument();
    await waitFor(() => expect(button).not.toBeDisabled());
  });
});
