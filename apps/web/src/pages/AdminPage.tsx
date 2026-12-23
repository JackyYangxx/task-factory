import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Copy, Link2, Plus, ShieldAlert } from 'lucide-react';
import { useCurrentUser, useDb } from '../lib/hooks';
import {
  ApiError,
  createInvite,
  createUser,
  isAdmin,
  resetUserPassword,
  revokeToken,
  setUserActive,
} from '../lib/api';
import { cn, formatDateTime, formatRelative } from '../lib/format';
import { Modal } from '../components/ui/Overlay';
import { useToast } from '../components/ui/Toast';

const inputClass =
  'min-h-[44px] px-gutter-md py-gutter-sm rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-body-sm text-light-on-surface dark:text-dark-on-surface focus:border-brand-teal focus:outline-none focus:ring-2 focus:ring-ring';

const accentBtn =
  'inline-flex items-center justify-center gap-1.5 min-h-[44px] px-gutter-md py-gutter-sm rounded bg-accent text-white font-title text-label-lg whitespace-nowrap cursor-pointer transition-colors duration-state-change hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2';

const secondaryBtn =
  'inline-flex items-center justify-center gap-1.5 min-h-[40px] px-gutter-md py-gutter-sm rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-title text-label-lg whitespace-nowrap cursor-pointer hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

export function AdminPage() {
  const db = useDb();
  const user = useCurrentUser();
  const { showToast } = useToast();
  const [memberModalOpen, setMemberModalOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [revokeTarget, setRevokeTarget] = useState<string | null>(null);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [inviteDays, setInviteDays] = useState('7');

  const activeInvite = useMemo(() => {
    const now = Date.now();
    const valid = db.invites
      .filter((i) => !i.usedAt && new Date(i.expiresAt).getTime() > now)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    return valid[0] ?? null;
  }, [db.invites]);

  if (!user) return null;

  if (!isAdmin(user)) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-gutter-md px-gutter-lg py-section text-center">
        <ShieldAlert className="w-8 h-8 text-light-on-surface-variant dark:text-dark-on-surface-variant" />
        <h1 className="font-headline text-headline-md">仅系统管理员可见</h1>
        <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          当前账号没有访问管理后台的权限。
        </p>
        <Link to="/board" className={accentBtn}>
          返回看板
        </Link>
      </div>
    );
  }

  const shownInviteUrl =
    inviteUrl ?? (activeInvite ? `${window.location.origin}/invite?code=${activeInvite.code}` : null);

  async function copyText(text: string, successMsg: string) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(successMsg);
    } catch {
      showToast('复制失败，请手动选择文本复制。', 'error');
    }
  }

  async function handleGenerateInvite() {
    const parsed = inviteDays.trim() === '' ? NaN : Number(inviteDays);
    const days = Number.isFinite(parsed)
      ? Math.min(90, Math.max(1, Math.round(parsed)))
      : 7;
    setInviteDays(String(days));
    try {
      const { url } = await createInvite(days);
      setInviteUrl(url);
      showToast(`已生成新的邀请链接（${days} 天有效）`);
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : '生成失败。', 'error');
    }
  }

  async function handleCreateMember(e: FormEvent) {
    e.preventDefault();
    try {
      await createUser({ name: newName, username: newUsername, password: newPassword });
      showToast(`已创建成员账号 ${newUsername.trim()}`);
      setMemberModalOpen(false);
      setNewName('');
      setNewUsername('');
      setNewPassword('');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : '创建失败。', 'error');
    }
  }

  async function handleResetPassword(userId: string, name: string) {
    try {
      const temp = await resetUserPassword(userId);
      showToast(`${name} 的密码已重置为：${temp}`, 'info');
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : '重置失败。', 'error');
    }
  }

  async function handleToggleActive(userId: string, active: boolean) {
    try {
      await setUserActive(userId, active);
      showToast(active ? '成员已启用' : '成员已停用');
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : '操作失败。', 'error');
    }
  }

  async function handleRevoke() {
    if (!revokeTarget) return;
    try {
      await revokeToken(revokeTarget);
      showToast('Token 已吊销');
      setRevokeTarget(null);
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : '吊销失败。', 'error');
    }
  }

  const activeTokens = db.apiTokens.filter((t) => !t.revokedAt);

  return (
    <div className="flex-1 w-full max-w-5xl mx-auto px-gutter-md lg:px-gutter-lg py-gutter-lg flex flex-col gap-gutter-lg">
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs">
          <h1 className="font-headline text-[26px] leading-9 font-bold text-light-on-surface dark:text-dark-on-surface">
            管理后台
          </h1>
          <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            仅系统管理员可见 · 管理团队成员、邀请链接与全局 API Token
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-gutter-sm">
          <label className="inline-flex items-center gap-2 text-body-sm text-light-on-surface dark:text-dark-on-surface">
            <span className="whitespace-nowrap">有效期</span>
            <input
              type="number"
              min={1}
              max={90}
              value={inviteDays}
              onChange={(e) => setInviteDays(e.target.value)}
              aria-label="邀请链接有效期（天）"
              className="w-20 min-h-[44px] px-gutter-sm py-gutter-sm rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-body-sm text-light-on-surface dark:text-dark-on-surface focus:border-brand-teal focus:outline-none focus:ring-2 focus:ring-ring"
            />
            <span className="whitespace-nowrap">天</span>
          </label>
          <button type="button" onClick={handleGenerateInvite} className={accentBtn}>
            <Link2 className="w-4 h-4" aria-hidden="true" />
            生成邀请链接
          </button>
        </div>
      </header>

      {/* Invite card */}
      <section className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-gutter-lg flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md">
        {shownInviteUrl ? (
          <>
            <div className="flex flex-col gap-1 min-w-0">
              <h2 className="font-title text-body-md text-light-on-surface dark:text-dark-on-surface">
                当前有效邀请链接
                {activeInvite ? `（${formatDateTime(activeInvite.expiresAt).slice(0, 10)} 过期）` : ''}
              </h2>
              <code className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant break-all">
                {shownInviteUrl}
              </code>
            </div>
            <button
              type="button"
              onClick={() => copyText(shownInviteUrl, '已复制邀请链接')}
              className={cn(secondaryBtn, 'shrink-0')}
            >
              <Copy className="w-4 h-4" aria-hidden="true" />
              复制链接
            </button>
          </>
        ) : (
          <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            暂无有效邀请链接，点击右上角「生成邀请链接」创建一条（默认 7 天有效，可选 1–90 天）。
          </p>
        )}
      </section>

      {/* Members table */}
      <section className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container shadow-sm overflow-hidden">
        <div className="flex items-center justify-between px-gutter-lg py-gutter-md border-b border-light-outline-variant dark:border-dark-outline-variant">
          <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
            团队成员（{db.users.length}）
          </h2>
          <button type="button" onClick={() => setMemberModalOpen(true)} className={secondaryBtn}>
            <Plus className="w-4 h-4" aria-hidden="true" />
            新建成员
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-body-sm">
            <thead>
              <tr className="border-b border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm">
                <th className="px-gutter-lg py-gutter-sm">姓名</th>
                <th className="px-gutter-lg py-gutter-sm">账号</th>
                <th className="px-gutter-lg py-gutter-sm">角色</th>
                <th className="px-gutter-lg py-gutter-sm">状态</th>
                <th className="px-gutter-lg py-gutter-sm text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
              {db.users.map((u) => (
                <tr key={u.id}>
                  <td className="px-gutter-lg py-gutter-sm font-title text-light-on-surface dark:text-dark-on-surface whitespace-nowrap">
                    {u.name}
                  </td>
                  <td className="px-gutter-lg py-gutter-sm font-label text-label-lg text-light-on-surface dark:text-dark-on-surface whitespace-nowrap">
                    {u.username}
                  </td>
                  <td className="px-gutter-lg py-gutter-sm whitespace-nowrap">
                    {u.systemRole === 'admin' ? (
                      <span className="px-2 py-0.5 rounded-full bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container font-label text-label-sm">
                        Admin
                      </span>
                    ) : (
                      <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">成员</span>
                    )}
                  </td>
                  <td
                    className={cn(
                      'px-gutter-lg py-gutter-sm whitespace-nowrap',
                      u.isActive
                        ? 'text-status-done'
                        : 'text-light-error dark:text-dark-error',
                    )}
                  >
                    {u.isActive ? '正常' : '已停用'}
                  </td>
                  <td className="px-gutter-lg py-gutter-sm text-right whitespace-nowrap">
                    {u.id === user.id ? (
                      <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        当前账号
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => handleResetPassword(u.id, u.name)}
                          className="text-light-primary dark:text-dark-primary hover:underline cursor-pointer"
                        >
                          重置密码
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleActive(u.id, !u.isActive)}
                          className="text-light-error dark:text-dark-error hover:underline cursor-pointer"
                        >
                          {u.isActive ? '停用' : '启用'}
                        </button>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Tokens audit */}
      <section className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container shadow-sm overflow-hidden">
        <div className="px-gutter-lg py-gutter-md border-b border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-1">
          <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
            成员访问令牌（CLI / MCP）
          </h2>
          <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            统计成员在个人设置中生成的 Task Factory 访问令牌，用于 CLI / MCP 客户端认证本系统 API，不是外部 AI 模型 API Key。
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-body-sm">
            <thead>
              <tr className="border-b border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm">
                <th className="px-gutter-lg py-gutter-sm">名称</th>
                <th className="px-gutter-lg py-gutter-sm">前缀</th>
                <th className="px-gutter-lg py-gutter-sm">所属成员</th>
                <th className="px-gutter-lg py-gutter-sm">最近使用</th>
                <th className="px-gutter-lg py-gutter-sm text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
              {activeTokens.map((t) => {
                const owner = db.users.find((u) => u.id === t.userId);
                return (
                  <tr key={t.id}>
                    <td className="px-gutter-lg py-gutter-sm text-light-on-surface dark:text-dark-on-surface">
                      {t.name}
                    </td>
                    <td className="px-gutter-lg py-gutter-sm font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap">
                      {t.prefix}
                    </td>
                    <td className="px-gutter-lg py-gutter-sm text-light-on-surface dark:text-dark-on-surface whitespace-nowrap">
                      {owner?.name ?? '未知成员'}
                    </td>
                    <td className="px-gutter-lg py-gutter-sm font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap">
                      {t.lastUsedAt ? formatRelative(t.lastUsedAt) : '从未使用'}
                    </td>
                    <td className="px-gutter-lg py-gutter-sm text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setRevokeTarget(t.id)}
                        className="text-light-error dark:text-dark-error hover:underline cursor-pointer"
                      >
                        吊销
                      </button>
                    </td>
                  </tr>
                );
              })}
              {activeTokens.length === 0 && (
                <tr>
                  <td
                    colSpan={5}
                    className="px-gutter-lg py-gutter-lg text-center text-light-on-surface-variant dark:text-dark-on-surface-variant"
                  >
                    暂无成员访问令牌
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* New member modal */}
      <Modal
        open={memberModalOpen}
        onClose={() => setMemberModalOpen(false)}
        title="新建成员"
        footer={
          <>
            <button type="button" onClick={() => setMemberModalOpen(false)} className={secondaryBtn}>
              取消
            </button>
            <button type="submit" form="new-member-form" className={accentBtn}>
              创建成员
            </button>
          </>
        }
      >
        <form id="new-member-form" onSubmit={handleCreateMember} className="flex flex-col gap-gutter-md" noValidate>
          <label className="flex flex-col gap-gutter-xs">
            <span className="font-title text-label-lg">姓名</span>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="显示名"
              className={inputClass}
              autoFocus
            />
          </label>
          <label className="flex flex-col gap-gutter-xs">
            <span className="font-title text-label-lg">账号</span>
            <input
              type="text"
              value={newUsername}
              onChange={(e) => setNewUsername(e.target.value)}
              placeholder="例如：lixia"
              className={inputClass}
            />
          </label>
          <label className="flex flex-col gap-gutter-xs">
            <span className="font-title text-label-lg">初始密码</span>
            <input
              type="text"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="至少 8 位字符"
              className={inputClass}
            />
          </label>
        </form>
      </Modal>

      {/* Revoke token confirm */}
      <Modal
        open={!!revokeTarget}
        onClose={() => setRevokeTarget(null)}
        title="吊销这个访问令牌？"
        footer={
          <>
            <button type="button" onClick={() => setRevokeTarget(null)} className={secondaryBtn}>
              取消
            </button>
            <button
              type="button"
              onClick={handleRevoke}
              className="inline-flex items-center justify-center min-h-[44px] px-gutter-md rounded bg-light-error dark:bg-dark-error text-white font-title text-label-lg cursor-pointer hover:opacity-90"
            >
              确认吊销
            </button>
          </>
        }
      >
        <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          吊销后，使用该令牌的 CLI / MCP 客户端将立即无法访问 Task Factory API，且不可恢复。
        </p>
      </Modal>
    </div>
  );
}
