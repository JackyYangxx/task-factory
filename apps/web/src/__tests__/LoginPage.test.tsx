// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { resetSnapshotLoggedOut } from '../lib/db';
import { LoginPage } from '../pages/LoginPage';

function jsonResponse(body: unknown, status = 200): Response {
  if (typeof Response !== 'undefined') {
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
}

function stubAuthStatus(initialized: boolean) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url =
      typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.endsWith('/auth/status')) {
      return jsonResponse({ initialized });
    }
    return jsonResponse({ error: { code: 'NOT_FOUND', message: 'not found' } }, 404);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function renderLoginPage() {
  return render(
    <MemoryRouter initialEntries={['/login']}>
      <LoginPage />
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  resetSnapshotLoggedOut();
});

describe('LoginPage first-run state', () => {
  it('defaults to the create-admin tab when the system is not initialized', async () => {
    resetSnapshotLoggedOut();
    const fetchMock = stubAuthStatus(false);
    renderLoginPage();

    expect(await screen.findByRole('button', { name: '创建管理员账号' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: '创建管理员' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.queryByRole('button', { name: '登录进入看板' })).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/auth/status', expect.anything());
  });

  it('shows the already-initialized notice instead of the form when initialized', async () => {
    resetSnapshotLoggedOut();
    stubAuthStatus(true);
    renderLoginPage();

    // Defaults to the login tab and does not auto-switch to admin.
    expect(await screen.findByRole('button', { name: '登录进入看板' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: '登录' })).toHaveAttribute('aria-selected', 'true');

    fireEvent.click(screen.getByRole('tab', { name: '创建管理员' }));

    expect(
      await screen.findByText('系统已完成初始化，请直接使用账号登录。'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '前往登录' })).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: '创建管理员账号' }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '前往登录' }));
    expect(screen.getByRole('button', { name: '登录进入看板' })).toBeInTheDocument();
  });
});
