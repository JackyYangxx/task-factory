// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { resetSnapshotLoggedOut } from '../lib/db';
import { LoginPage } from '../pages/LoginPage';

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

describe('LoginPage default state', () => {
  it('offers only login and invite registration tabs without a create-admin flow', () => {
    resetSnapshotLoggedOut();
    renderLoginPage();

    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual(['登录', '邀请注册']);
    expect(screen.getByRole('tab', { name: '登录' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('tab', { name: '创建管理员' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '创建管理员账号' })).not.toBeInTheDocument();
    expect(
      screen.queryByText('系统已完成初始化，请直接使用账号登录。'),
    ).not.toBeInTheDocument();
  });

  it('shows the single name/account login field and the default admin hint', () => {
    resetSnapshotLoggedOut();
    renderLoginPage();

    expect(screen.getByText('姓名 / 账号')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('例如：admin')).toBeInTheDocument();
    expect(screen.queryByText('账号 (Username)')).not.toBeInTheDocument();
    expect(
      screen.getByText('首次部署默认管理员：admin / 1234，登录后请到「个人设置」修改密码。'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '登录进入看板' })).toBeInTheDocument();
  });

  it('shows only invite code, name and password inputs on the invite tab', () => {
    resetSnapshotLoggedOut();
    renderLoginPage();

    fireEvent.click(screen.getByRole('tab', { name: '邀请注册' }));

    expect(screen.getByRole('tab', { name: '邀请注册' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    const codeInput = screen.getByPlaceholderText('例如：INV-2026-TF88');
    const nameInput = screen.getByPlaceholderText('例如：李夏');
    const passwordInput = screen.getByPlaceholderText('至少 8 位字符');
    // Only the invite form inputs remain (login form is unmounted).
    expect(screen.getAllByRole('textbox')).toHaveLength(2);
    expect(codeInput).toBeInTheDocument();
    expect(nameInput).toBeInTheDocument();
    expect(passwordInput).toHaveAttribute('type', 'password');
    expect(screen.queryByText('账号')).not.toBeInTheDocument();
    expect(
      screen.getByText('可填写真实姓名或花名，同时作为登录名。'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '通过邀请注册并登录' })).toBeInTheDocument();
  });
});
