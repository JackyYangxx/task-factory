// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { SettingsPage } from '../pages/SettingsPage';
import { ToastProvider } from '../components/ui/Toast';
import { setSnapshot } from '../lib/db';
import { ApiError } from '../lib/http';
import type { ApiToken, User } from '../lib/types';

const apiMocks = vi.hoisted(() => ({
  changePassword: vi.fn(),
  createToken: vi.fn(),
  revokeToken: vi.fn(),
  updateProfile: vi.fn(),
}));

vi.mock('../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/api')>();
  return { ...actual, ...apiMocks };
});

const lin: User = {
  id: 'u-lin',
  username: 'linxiao',
  name: '林晓',
  systemRole: 'member',
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
};
const other: User = {
  id: 'u-other',
  username: 'other',
  name: '其他人',
  systemRole: 'member',
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
};

function makeToken(overrides: Partial<ApiToken> = {}): ApiToken {
  return {
    id: 'tok-1',
    userId: lin.id,
    name: 'Claude Code MCP',
    prefix: 'tf_live_abc...',
    lastUsedAt: null,
    revokedAt: null,
    createdAt: new Date(Date.now() - 3600_000).toISOString(),
    ...overrides,
  };
}

function loadState(apiTokens: ApiToken[] = [], currentUser: User = lin) {
  setSnapshot({
    users: [lin, other],
    tasks: [],
    entries: [],
    invites: [],
    apiTokens,
    currentUser,
    ready: true,
  });
}

function renderSettings() {
  return render(
    <ToastProvider>
      <SettingsPage />
    </ToastProvider>,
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

describe('SettingsPage profile and password', () => {
  it('saves profile name and changes password, clearing the password inputs', async () => {
    apiMocks.updateProfile.mockResolvedValue({ ...lin, name: '林晓（新）' });
    loadState();
    renderSettings();

    expect(screen.queryByDisplayValue('linxiao')).not.toBeInTheDocument();
    expect(screen.getByText('可填写真实姓名或花名，同时作为登录名。')).toBeInTheDocument();
    expect(
      screen.getByText('首次部署默认管理员初始密码为 1234，请登录后及时修改。'),
    ).toBeInTheDocument();
    const nameInput = screen.getByDisplayValue('林晓');
    fireEvent.change(nameInput, { target: { value: '林晓（新）' } });
    fireEvent.click(screen.getByRole('button', { name: '保存资料' }));
    await waitFor(() => expect(apiMocks.updateProfile).toHaveBeenCalledWith('林晓（新）'));
    expect(await screen.findByText('资料已保存')).toBeInTheDocument();

    const currentPwd = screen.getByPlaceholderText('输入当前密码');
    const newPwd = screen.getByPlaceholderText('至少 8 位字符');
    fireEvent.change(currentPwd, { target: { value: 'password123' } });
    fireEvent.change(newPwd, { target: { value: 'newpassword123' } });
    fireEvent.click(screen.getByRole('button', { name: '更新密码' }));

    await waitFor(() =>
      expect(apiMocks.changePassword).toHaveBeenCalledWith('password123', 'newpassword123'),
    );
    await waitFor(() => {
      expect(currentPwd).toHaveValue('');
      expect(newPwd).toHaveValue('');
    });
    expect(await screen.findByText('密码已更新')).toBeInTheDocument();
  });

  it('shows a toast when changing password fails', async () => {
    apiMocks.changePassword.mockRejectedValue(
      new ApiError(400, 'WRONG_PASSWORD', '当前密码不正确。'),
    );
    loadState();
    renderSettings();

    fireEvent.change(screen.getByPlaceholderText('输入当前密码'), {
      target: { value: 'wrong' },
    });
    fireEvent.change(screen.getByPlaceholderText('至少 8 位字符'), {
      target: { value: 'newpassword123' },
    });
    fireEvent.click(screen.getByRole('button', { name: '更新密码' }));
    expect(await screen.findByText('当前密码不正确。')).toBeInTheDocument();
  });
});

describe('SettingsPage tokens and guides', () => {
  it('renders the CLI/MCP access guide and OpenAPI link', () => {
    loadState();
    renderSettings();
    expect(screen.getByText(/tfactory login --server/)).toBeInTheDocument();
    expect(screen.getByText(/tfactory progress add TF-101/)).toBeInTheDocument();
    expect(screen.getByText(/TASKFACTORY_API_URL/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /\/api\/v1\/docs/ })).toHaveAttribute(
      'href',
      '/api/v1/docs',
    );
  });

  it('generates a token, shows the plaintext once and dismisses it', async () => {
    apiMocks.createToken.mockResolvedValue({
      token: makeToken({ id: 'tok-new', name: '本地 CLI' }),
      plainText: 'tf_live_supersecret123456',
    });
    loadState();
    renderSettings();

    fireEvent.click(screen.getByRole('button', { name: '生成新 Token' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('生成新访问令牌')).toBeInTheDocument();
    fireEvent.change(within(dialog).getByPlaceholderText('例如：Claude Code MCP / 本地 CLI'), {
      target: { value: '本地 CLI' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: '生成' }));

    await waitFor(() => expect(apiMocks.createToken).toHaveBeenCalledWith('本地 CLI'));
    expect(await screen.findByText('tf_live_supersecret123456')).toBeInTheDocument();
    expect(screen.getByText(/已生成，请立即复制保存（只显示一次）/)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '我已保存' }));
    expect(screen.queryByText('tf_live_supersecret123456')).not.toBeInTheDocument();
  });

  it('lists only own tokens, marks revoked ones and revokes through confirmation', async () => {
    const active = makeToken({ id: 'tok-active' });
    const revoked = makeToken({
      id: 'tok-revoked',
      name: '旧 Token',
      revokedAt: '2026-01-01T00:00:00.000Z',
    });
    const foreign = makeToken({ id: 'tok-foreign', userId: other.id, name: '他人 Token' });
    loadState([active, revoked, foreign]);
    renderSettings();

    expect(screen.getByText('Claude Code MCP')).toBeInTheDocument();
    expect(screen.getByText('旧 Token')).toBeInTheDocument();
    expect(screen.queryByText('他人 Token')).not.toBeInTheDocument();

    const activeRow = screen.getByText('Claude Code MCP').closest('li') as HTMLElement;
    const revokedRow = screen.getByText('旧 Token').closest('li') as HTMLElement;
    expect(within(activeRow).getByText(/从未使用/)).toBeInTheDocument();
    expect(within(revokedRow).getByText('已吊销')).toBeInTheDocument();
    expect(within(revokedRow).queryByRole('button', { name: '吊销' })).not.toBeInTheDocument();

    fireEvent.click(within(activeRow).getByRole('button', { name: '吊销' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('吊销这个访问令牌？')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: '确认吊销' }));
    await waitFor(() => expect(apiMocks.revokeToken).toHaveBeenCalledWith('tok-active'));
    expect(await screen.findByText('Token 已吊销')).toBeInTheDocument();
  });

  it('shows a toast when creating a token fails', async () => {
    apiMocks.createToken.mockRejectedValue(
      new ApiError(400, 'VALIDATION', '请输入令牌名称'),
    );
    loadState();
    renderSettings();
    fireEvent.click(screen.getByRole('button', { name: '生成新 Token' }));
    fireEvent.change(screen.getByPlaceholderText('例如：Claude Code MCP / 本地 CLI'), {
      target: { value: '   ' },
    });
    fireEvent.click(screen.getByRole('button', { name: '生成' }));
    expect(await screen.findByText('请输入令牌名称')).toBeInTheDocument();
  });
});
