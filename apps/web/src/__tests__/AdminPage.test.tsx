// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AdminPage } from '../pages/AdminPage';
import { ToastProvider } from '../components/ui/Toast';
import { setSnapshot } from '../lib/db';
import type { ApiToken, Invite, User } from '../lib/types';

const apiMocks = vi.hoisted(() => ({
  createInvite: vi.fn(),
  createUser: vi.fn(),
  resetUserPassword: vi.fn(),
  revokeToken: vi.fn(),
  setUserActive: vi.fn(),
}));

vi.mock('../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/api')>();
  return { ...actual, ...apiMocks };
});

const admin: User = {
  id: 'u-admin',
  username: 'zhangwei',
  name: '张伟',
  systemRole: 'admin',
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
};
const lin: User = {
  id: 'u-lin',
  username: 'linxiao',
  name: '林晓',
  systemRole: 'member',
  isActive: true,
  createdAt: '2026-01-02T00:00:00.000Z',
};

function makeInvite(overrides: Partial<Invite> = {}): Invite {
  return {
    id: 'inv-1',
    code: 'INV-2026-ABCD',
    createdBy: admin.id,
    expiresAt: new Date(Date.now() + 5 * 24 * 3600 * 1000).toISOString(),
    usedAt: null,
    usedBy: null,
    createdAt: new Date(Date.now() - 60_000).toISOString(),
    ...overrides,
  };
}

function makeToken(overrides: Partial<ApiToken> = {}): ApiToken {
  return {
    id: 'tok-1',
    userId: lin.id,
    name: 'CLI',
    prefix: 'tf_live_abc...',
    lastUsedAt: null,
    revokedAt: null,
    createdAt: new Date(Date.now() - 3600_000).toISOString(),
    ...overrides,
  };
}

function loadState(opts: {
  currentUser: User;
  users?: User[];
  invites?: Invite[];
  apiTokens?: ApiToken[];
}) {
  setSnapshot({
    users: opts.users ?? [admin, lin],
    tasks: [],
    entries: [],
    invites: opts.invites ?? [],
    apiTokens: opts.apiTokens ?? [],
    currentUser: opts.currentUser,
    ready: true,
  });
}

function renderAdmin() {
  return render(
    <MemoryRouter>
      <ToastProvider>
        <AdminPage />
      </ToastProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  for (const fn of Object.values(apiMocks)) {
    fn.mockReset();
    fn.mockResolvedValue(undefined);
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

describe('AdminPage access and invites', () => {
  it('blocks non-admin users from the admin console', () => {
    loadState({ currentUser: lin });
    renderAdmin();
    expect(screen.getByRole('heading', { name: '仅系统管理员可见' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '生成邀请链接' })).not.toBeInTheDocument();
    expect(screen.queryByText('团队成员（2）')).not.toBeInTheDocument();
  });

  it('shows the current active invite link and generates invites with clamped validity', async () => {
    const invite = makeInvite();
    apiMocks.createInvite
      .mockResolvedValueOnce({
        invite: makeInvite({ id: 'inv-2', code: 'INV-2026-NEW1' }),
        url: 'https://tf.example.com/invite?code=INV-2026-NEW1',
      })
      .mockResolvedValueOnce({
        invite: makeInvite({ id: 'inv-3', code: 'INV-2026-MAX9' }),
        url: 'https://tf.example.com/invite?code=INV-2026-MAX9',
      })
      .mockResolvedValueOnce({
        invite: makeInvite({ id: 'inv-4', code: 'INV-2026-MIN1' }),
        url: 'https://tf.example.com/invite?code=INV-2026-MIN1',
      });
    loadState({
      currentUser: admin,
      invites: [
        invite,
        makeInvite({ id: 'inv-used', code: 'INV-USED', usedAt: '2026-01-01T00:00:00.000Z' }),
        makeInvite({
          id: 'inv-expired',
          code: 'INV-EXPIRED',
          expiresAt: '2020-01-01T00:00:00.000Z',
        }),
      ],
    });
    renderAdmin();

    expect(screen.getByText(/当前有效邀请链接/)).toBeInTheDocument();
    expect(screen.getByText(`${window.location.origin}/invite?code=INV-2026-ABCD`)).toBeInTheDocument();
    expect(screen.getByText(/过期）/)).toBeInTheDocument();

    const daysInput = screen.getByLabelText('邀请链接有效期（天）');
    expect(daysInput).toHaveValue(7);
    fireEvent.change(daysInput, { target: { value: '30' } });
    fireEvent.click(screen.getByRole('button', { name: '生成邀请链接' }));
    await waitFor(() => expect(apiMocks.createInvite).toHaveBeenCalledWith(30));
    expect(
      await screen.findByText('https://tf.example.com/invite?code=INV-2026-NEW1'),
    ).toBeInTheDocument();
    expect(await screen.findByText(/已生成新的邀请链接（30 天有效）/)).toBeInTheDocument();

    fireEvent.change(daysInput, { target: { value: '120' } });
    fireEvent.click(screen.getByRole('button', { name: '生成邀请链接' }));
    await waitFor(() => expect(apiMocks.createInvite).toHaveBeenLastCalledWith(90));
    expect(daysInput).toHaveValue(90);

    fireEvent.change(daysInput, { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: '生成邀请链接' }));
    await waitFor(() => expect(apiMocks.createInvite).toHaveBeenLastCalledWith(1));
    expect(daysInput).toHaveValue(1);
  });

  it('falls back to 7 days for invalid invite input and shows a toast on failure', async () => {
    apiMocks.createInvite.mockRejectedValue(new Error('bad'));
    loadState({ currentUser: admin });
    renderAdmin();
    const daysInput = screen.getByLabelText('邀请链接有效期（天）');
    fireEvent.change(daysInput, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: '生成邀请链接' }));
    await waitFor(() => expect(apiMocks.createInvite).toHaveBeenCalledWith(7));
    expect(await screen.findByText('生成失败。')).toBeInTheDocument();
  });
});

describe('AdminPage member and token management', () => {
  it('creates a member account from the modal and resets the form', async () => {
    apiMocks.createUser.mockResolvedValue({ id: 'u-new', name: '新成员' });
    loadState({ currentUser: admin });
    renderAdmin();

    fireEvent.click(screen.getByRole('button', { name: '新建成员' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: '新建成员' })).toBeInTheDocument();
    fireEvent.change(within(dialog).getByPlaceholderText('例如：李夏'), {
      target: { value: '李夏' },
    });
    fireEvent.change(within(dialog).getByPlaceholderText('至少 8 位字符'), {
      target: { value: 'password123' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: '创建成员' }));

    await waitFor(() => {
      expect(apiMocks.createUser).toHaveBeenCalledWith({
        name: '李夏',
        username: '李夏',
        password: 'password123',
      });
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByText('已创建成员账号 李夏')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '新建成员' }));
    expect(screen.getByPlaceholderText('例如：李夏')).toHaveValue('');
  });

  it('renders member columns without exposing a separate account column', () => {
    loadState({ currentUser: admin });
    renderAdmin();

    const memberSection = screen.getByText('团队成员（2）').closest('section') as HTMLElement;
    const headers = within(memberSection)
      .getAllByRole('columnheader')
      .map((th) => th.textContent);
    expect(headers).toEqual(['姓名', '角色', '状态', '操作']);
    expect(within(memberSection).queryByText('linxiao')).not.toBeInTheDocument();
    expect(within(memberSection).queryByText('zhangwei')).not.toBeInTheDocument();
  });

  it('resets passwords, toggles active state and protects the current account row', async () => {
    apiMocks.resetUserPassword.mockResolvedValue('tf-abc123');
    loadState({ currentUser: admin });
    renderAdmin();

    const adminRow = screen.getByText('张伟').closest('tr') as HTMLElement;
    expect(within(adminRow).getByText('当前账号')).toBeInTheDocument();
    expect(within(adminRow).queryByRole('button', { name: '停用' })).not.toBeInTheDocument();

    const linRow = screen.getByText('林晓').closest('tr') as HTMLElement;
    fireEvent.click(within(linRow).getByRole('button', { name: '重置密码' }));
    await waitFor(() => expect(apiMocks.resetUserPassword).toHaveBeenCalledWith(lin.id));
    expect(await screen.findByText(/林晓 的密码已重置为：tf-abc123/)).toBeInTheDocument();

    fireEvent.click(within(linRow).getByRole('button', { name: '停用' }));
    await waitFor(() => expect(apiMocks.setUserActive).toHaveBeenCalledWith(lin.id, false));
    expect(await screen.findByText('成员已停用')).toBeInTheDocument();

    cleanup();
    loadState({ currentUser: admin, users: [admin, { ...lin, isActive: false }] });
    renderAdmin();
    const disabledRow = screen.getByText('林晓').closest('tr') as HTMLElement;
    expect(within(disabledRow).getByText('已停用')).toBeInTheDocument();
    fireEvent.click(within(disabledRow).getByRole('button', { name: '启用' }));
    await waitFor(() => expect(apiMocks.setUserActive).toHaveBeenCalledWith(lin.id, true));
  });

  it('lists active tokens with usage and lets admin revoke through confirmation', async () => {
    const active = makeToken({ id: 'tok-active', lastUsedAt: new Date().toISOString() });
    const neverUsed = makeToken({ id: 'tok-never', userId: admin.id, name: 'Admin MCP' });
    const revoked = makeToken({
      id: 'tok-revoked',
      name: '旧令牌',
      revokedAt: '2026-01-01T00:00:00.000Z',
    });
    apiMocks.revokeToken.mockResolvedValue(undefined);
    loadState({ currentUser: admin, apiTokens: [active, neverUsed, revoked] });
    renderAdmin();

    expect(screen.getByText('CLI')).toBeInTheDocument();
    expect(screen.getByText('Admin MCP')).toBeInTheDocument();
    expect(screen.queryByText('旧令牌')).not.toBeInTheDocument();
    const cliRow = screen.getByText('CLI').closest('tr') as HTMLElement;
    expect(within(cliRow).getByText('林晓')).toBeInTheDocument();
    expect(within(cliRow).getByText('tf_live_abc...')).toBeInTheDocument();
    expect(within(cliRow).getByText('刚刚')).toBeInTheDocument();
    const adminRow = screen.getByText('Admin MCP').closest('tr') as HTMLElement;
    expect(within(adminRow).getByText('从未使用')).toBeInTheDocument();

    fireEvent.click(within(cliRow).getByRole('button', { name: '吊销' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('吊销这个访问令牌？')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: '确认吊销' }));
    await waitFor(() => expect(apiMocks.revokeToken).toHaveBeenCalledWith('tok-active'));
    expect(await screen.findByText('Token 已吊销')).toBeInTheDocument();
  });
});
