import { useMemo, useState, type FormEvent } from 'react';
import { Copy, ExternalLink, KeyRound, Plus } from 'lucide-react';
import { useCurrentUser, useDb } from '../lib/hooks';
import {
  ApiError,
  changePassword,
  createToken,
  revokeToken,
  updateProfile,
} from '../lib/api';
import { cn, formatRelative } from '../lib/format';
import { Modal } from '../components/ui/Overlay';
import { useToast } from '../components/ui/Toast';

const inputClass =
  'tech-input-surface w-full min-h-[44px] px-gutter-md py-gutter-sm rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-body-sm text-light-on-surface dark:text-dark-on-surface disabled:bg-light-surface-container-low dark:disabled:bg-dark-surface-container-high disabled:text-light-on-surface-variant dark:disabled:text-dark-on-surface-variant focus:border-brand-teal focus:outline-none focus:ring-2 focus:ring-ring';

const labelClass = 'font-title text-label-lg text-light-on-surface dark:text-dark-on-surface';

const accentBtn =
  'inline-flex items-center justify-center gap-1.5 min-h-[44px] px-gutter-md py-gutter-sm rounded bg-accent text-white font-title text-label-lg whitespace-nowrap cursor-pointer transition-colors duration-state-change hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2';

const secondaryBtn =
  'inline-flex items-center justify-center gap-1.5 min-h-[44px] px-gutter-md py-gutter-sm rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-title text-label-lg whitespace-nowrap cursor-pointer hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

function CodeBlock({ code, onCopy }: { code: string; onCopy: () => void }) {
  return (
    <div className="relative">
      <pre className="font-label text-label-sm leading-6 px-gutter-md py-gutter-sm pr-12 rounded bg-light-surface-container-low dark:bg-dark-surface-container-high text-light-on-surface dark:text-dark-on-surface overflow-x-auto whitespace-pre">
        {code}
      </pre>
      <button
        type="button"
        onClick={onCopy}
        aria-label="复制代码"
        className="absolute right-1 top-1 w-8 h-8 inline-flex items-center justify-center rounded text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-highest cursor-pointer"
      >
        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}

export function SettingsPage() {
  const db = useDb();
  const user = useCurrentUser();
  const { showToast } = useToast();

  const [name, setName] = useState(user?.name ?? '');
  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [tokenModalOpen, setTokenModalOpen] = useState(false);
  const [tokenName, setTokenName] = useState('');
  const [createdToken, setCreatedToken] = useState<{ name: string; plainText: string } | null>(null);
  const [revokeId, setRevokeId] = useState<string | null>(null);

  const myTokens = useMemo(
    () =>
      db.apiTokens
        .filter((t) => t.userId === user?.id)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [db.apiTokens, user?.id],
  );

  if (!user) return null;

  const origin = window.location.origin;
  const cliExample = `tfactory login --server ${origin} --token tf_live_xxxx`;
  const cliProgressExample =
    'tfactory progress add TF-101 --type progress --message "已完成联调" --file ./report.pdf';
  const mcpExample = `export TASKFACTORY_API_URL="${origin}"\nexport TASKFACTORY_TOKEN="tf_live_xxxx"`;

  async function copy(text: string, msg: string) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(msg);
    } catch {
      showToast('复制失败，请手动复制。', 'error');
    }
  }

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    try {
      await updateProfile(name);
      showToast('资料已保存');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : '保存失败。', 'error');
    }
  }

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    try {
      await changePassword(currentPwd, newPwd);
      showToast('密码已更新');
      setCurrentPwd('');
      setNewPwd('');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : '更新失败。', 'error');
    }
  }

  async function handleCreateToken(e: FormEvent) {
    e.preventDefault();
    try {
      const { token, plainText } = await createToken(tokenName);
      setCreatedToken({ name: token.name, plainText });
      setTokenModalOpen(false);
      setTokenName('');
      showToast(`已生成 Token「${token.name}」`);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : '生成失败。', 'error');
    }
  }

  async function handleRevoke() {
    if (!revokeId) return;
    try {
      await revokeToken(revokeId);
      showToast('Token 已吊销');
      setRevokeId(null);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : '吊销失败。', 'error');
    }
  }

  return (
    <div className="flex-1 w-full max-w-4xl mx-auto px-gutter-md lg:px-gutter-lg py-gutter-lg flex flex-col gap-gutter-lg">
      <header>
        <h1 className="page-title font-headline text-[26px] leading-9 font-bold text-light-on-surface dark:text-dark-on-surface">
          个人设置与 CLI / MCP 接入
        </h1>
      </header>

      {/* Profile & password */}
      <section className="tech-card rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-gutter-lg grid grid-cols-1 md:grid-cols-2 gap-gutter-xl">
        <form onSubmit={handleSaveProfile} className="flex flex-col gap-gutter-md">
          <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
            基本资料
          </h2>
          <label className="flex flex-col gap-gutter-xs">
            <span className={labelClass}>姓名</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={inputClass}
            />
            <span className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              可填写真实姓名或花名，同时作为登录名。
            </span>
          </label>
          <div>
            <button type="submit" className={accentBtn}>
              保存资料
            </button>
          </div>
        </form>

        <form onSubmit={handleChangePassword} className="flex flex-col gap-gutter-md">
          <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
            修改密码
          </h2>
          <label className="flex flex-col gap-gutter-xs">
            <span className={labelClass}>当前密码</span>
            <input
              type="password"
              value={currentPwd}
              onChange={(e) => setCurrentPwd(e.target.value)}
              placeholder="输入当前密码"
              autoComplete="current-password"
              className={inputClass}
            />
          </label>
          <label className="flex flex-col gap-gutter-xs">
            <span className={labelClass}>新密码</span>
            <input
              type="password"
              value={newPwd}
              onChange={(e) => setNewPwd(e.target.value)}
              placeholder="至少 8 位字符"
              autoComplete="new-password"
              className={inputClass}
            />
          </label>
          <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            首次部署默认管理员初始密码为 1234，请登录后及时修改。
          </p>
          <div>
            <button type="submit" className={secondaryBtn}>
              更新密码
            </button>
          </div>
        </form>
      </section>

      {/* API tokens */}
      <section className="tech-card rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-gutter-lg flex flex-col gap-gutter-md">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-gutter-md">
          <div className="flex flex-col gap-1">
            <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
              个人访问令牌（CLI / MCP）
            </h2>
            <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              用于 CLI / MCP 客户端认证 Task Factory API（非外部 AI 模型 Key）。明文仅在生成时展示一次，请立即复制保存。
            </p>
          </div>
          <button type="button" onClick={() => setTokenModalOpen(true)} className={accentBtn}>
            <Plus className="w-4 h-4" aria-hidden="true" />
            生成新 Token
          </button>
        </div>

        {createdToken && (
          <div className="rounded-md border border-light-primary/40 dark:border-dark-primary/40 bg-light-primary-container/50 dark:bg-dark-primary-container/30 p-gutter-md flex flex-col gap-gutter-sm">
            <div className="flex items-center justify-between gap-gutter-sm">
              <span className="font-title text-label-lg text-light-on-primary-container dark:text-dark-on-primary-container">
                「{createdToken.name}」已生成，请立即复制保存（只显示一次）
              </span>
              <button
                type="button"
                onClick={() => setCreatedToken(null)}
                className="text-label-sm font-label text-light-on-primary-container dark:text-dark-on-primary-container hover:underline cursor-pointer"
              >
                我已保存
              </button>
            </div>
            <div className="flex items-center gap-gutter-sm">
              <code className="flex-1 min-w-0 break-all font-label text-label-sm px-gutter-sm py-gutter-sm rounded bg-light-surface-container-lowest dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface">
                {createdToken.plainText}
              </code>
              <button
                type="button"
                onClick={() => copy(createdToken.plainText, '已复制 Token')}
                className={secondaryBtn}
              >
                <Copy className="w-4 h-4" aria-hidden="true" />
                复制
              </button>
            </div>
          </div>
        )}

        <div className="border-t border-light-outline-variant dark:border-dark-outline-variant pt-gutter-sm">
          {myTokens.length === 0 ? (
            <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant py-gutter-sm">
              还没有个人访问令牌。生成后可用于 CLI / MCP 客户端接入。
            </p>
          ) : (
            <ul className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
              {myTokens.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-gutter-md py-gutter-md">
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <span
                      className={cn(
                        'font-title text-body-sm',
                        t.revokedAt
                          ? 'text-light-on-surface-variant dark:text-dark-on-surface-variant line-through'
                          : 'text-light-on-surface dark:text-dark-on-surface',
                      )}
                    >
                      {t.name}
                    </span>
                    <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {t.prefix} · 最近使用{' '}
                      {t.lastUsedAt ? formatRelative(t.lastUsedAt) : '从未使用'}
                    </span>
                  </div>
                  {t.revokedAt ? (
                    <span className="text-label-sm font-label text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0">
                      已吊销
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setRevokeId(t.id)}
                      className="text-body-sm font-title text-light-error dark:text-dark-error hover:underline cursor-pointer shrink-0"
                    >
                      吊销
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* CLI & MCP guide */}
      <section className="tech-card rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-gutter-lg flex flex-col gap-gutter-md">
        <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
          CLI 与 MCP 接入指南
        </h2>
        <div className="flex flex-col gap-gutter-sm">
          <h3 className="font-title text-label-lg text-light-on-surface dark:text-dark-on-surface">
            1. CLI 登录
          </h3>
          <CodeBlock code={cliExample} onCopy={() => copy(cliExample, '已复制 CLI 命令')} />
        </div>
        <div className="flex flex-col gap-gutter-sm">
          <h3 className="font-title text-label-lg text-light-on-surface dark:text-dark-on-surface">
            2. 提交进展（支持上传附件）
          </h3>
          <CodeBlock
            code={cliProgressExample}
            onCopy={() => copy(cliProgressExample, '已复制进展命令')}
          />
          <p className="text-label-sm font-label text-light-on-surface-variant dark:text-dark-on-surface-variant">
            使用 <code>--file</code> 上传的附件会随进展条目一起展示在时间线中。
          </p>
        </div>
        <div className="flex flex-col gap-gutter-sm">
          <h3 className="font-title text-label-lg text-light-on-surface dark:text-dark-on-surface">
            3. MCP Server 环境变量
          </h3>
          <CodeBlock code={mcpExample} onCopy={() => copy(mcpExample, '已复制环境变量')} />
        </div>
        <p className="flex items-start gap-1.5 text-label-sm font-label text-light-on-surface-variant dark:text-dark-on-surface-variant">
          <KeyRound className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
          将 Token 替换为上面刚生成的明文 Token；吊销后，使用该 Token 的客户端会立即失效。
        </p>
        <div className="border-t border-light-outline-variant dark:border-dark-outline-variant pt-gutter-sm flex flex-col gap-gutter-xs">
          <h3 className="font-title text-label-lg text-light-on-surface dark:text-dark-on-surface">
            API 文档
          </h3>
          <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            登录后可访问完整的 OpenAPI / Swagger UI 文档：
            <a
              href="/api/v1/docs"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 ml-1 text-light-primary dark:text-dark-primary hover:underline"
            >
              /api/v1/docs
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
          </p>
        </div>
      </section>

      {/* Create token modal */}
      <Modal
        open={tokenModalOpen}
        onClose={() => setTokenModalOpen(false)}
        title="生成新访问令牌"
        footer={
          <>
            <button type="button" onClick={() => setTokenModalOpen(false)} className={secondaryBtn}>
              取消
            </button>
            <button type="submit" form="new-token-form" className={accentBtn}>
              生成
            </button>
          </>
        }
      >
        <form id="new-token-form" onSubmit={handleCreateToken} className="flex flex-col gap-gutter-md">
          <label className="flex flex-col gap-gutter-xs">
            <span className={labelClass}>Token 名称</span>
            <input
              type="text"
              value={tokenName}
              onChange={(e) => setTokenName(e.target.value)}
              placeholder="例如：Claude Code MCP / 本地 CLI"
              className={inputClass}
              autoFocus
            />
          </label>
          <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            生成后明文只展示一次，请妥善保存。
          </p>
        </form>
      </Modal>

      {/* Revoke confirm */}
      <Modal
        open={!!revokeId}
        onClose={() => setRevokeId(null)}
        title="吊销这个访问令牌？"
        footer={
          <>
            <button type="button" onClick={() => setRevokeId(null)} className={secondaryBtn}>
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
          吊销后使用该令牌的 CLI / MCP 客户端将立即无法访问 Task Factory API，且不可恢复。
        </p>
      </Modal>
    </div>
  );
}
