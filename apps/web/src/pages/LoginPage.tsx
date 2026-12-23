import { useEffect, useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Eye, EyeOff, Layers } from 'lucide-react';
import {
  ApiError,
  createFirstAdmin,
  fetchAuthStatus,
  login,
  registerWithInvite,
} from '../lib/api';
import { useCurrentUser, useDb } from '../lib/hooks';
import { cn } from '../lib/format';

type Tab = 'login' | 'invite' | 'admin';

const inputClass =
  'w-full min-h-[48px] px-gutter-md py-gutter-sm rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-body-md text-light-on-surface dark:text-dark-on-surface placeholder:text-light-on-surface-variant/70 dark:placeholder:text-dark-on-surface-variant/70 focus:border-brand-teal focus:outline-none focus:ring-2 focus:ring-ring';

const labelClass = 'font-title text-label-lg text-light-on-surface dark:text-dark-on-surface';

export function LoginPage() {
  const user = useCurrentUser();
  const db = useDb();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const inviteCode = searchParams.get('code') ?? '';
  const isInvitePath = location.pathname === '/invite';
  const [tab, setTab] = useState<Tab>(isInvitePath || inviteCode ? 'invite' : 'login');
  const [initialized, setInitialized] = useState<boolean | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPwd, setShowPwd] = useState(false);
  const from = (location.state as { from?: string } | null)?.from;

  useEffect(() => {
    let cancelled = false;
    fetchAuthStatus()
      .then((res) => {
        if (cancelled) return;
        setInitialized(res.initialized);
        if (!res.initialized && !isInvitePath && !inviteCode) {
          setTab('admin');
        }
      })
      .catch(() => {
        // Silently fall back to default login behavior; backend will validate on submit.
      });
    return () => {
      cancelled = true;
    };
  }, [isInvitePath, inviteCode]);

  useEffect(() => {
    if (isInvitePath || inviteCode) {
      setTab('invite');
      if (inviteCode) setCode(inviteCode);
    }
  }, [isInvitePath, inviteCode]);

  // Login fields
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  // Invite fields
  const [code, setCode] = useState(inviteCode);
  const [regName, setRegName] = useState('');
  const [regUsername, setRegUsername] = useState('');
  const [regPassword, setRegPassword] = useState('');
  // First admin fields
  const [adminName, setAdminName] = useState('');
  const [adminUsername, setAdminUsername] = useState('');
  const [adminPassword, setAdminPassword] = useState('');

  if (user) return <Navigate to={from || '/board'} replace />;

  function switchTab(next: Tab) {
    setTab(next);
    setError('');
  }

  async function run(fn: () => unknown | Promise<unknown>) {
    setError('');
    setBusy(true);
    try {
      await fn();
      navigate(from || '/board', { replace: true });
    } catch (e) {
      if (e instanceof ApiError) setError(e.message);
      else setError('操作失败，请稍后重试。');
    } finally {
      setBusy(false);
    }
  }

  function handleLogin(e: FormEvent) {
    e.preventDefault();
    run(() => login(username, password));
  }

  function handleRegister(e: FormEvent) {
    e.preventDefault();
    run(() => registerWithInvite({ code, name: regName, username: regUsername, password: regPassword }));
  }

  function handleCreateAdmin(e: FormEvent) {
    e.preventDefault();
    if (!adminName.trim() || !adminUsername.trim() || adminPassword.length < 8) {
      setError('请填写完整的姓名、账号，并设置至少 8 位密码。');
      return;
    }
    run(async () => {
      await createFirstAdmin({ name: adminName, username: adminUsername, password: adminPassword });
      setInitialized(true);
    });
  }

  return (
    <div className="min-h-screen dot-grid bg-light-surface dark:bg-dark-surface flex flex-col items-center justify-center px-gutter-md py-gutter-xl">
      <div className="flex flex-col items-center mb-gutter-lg">
        <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-1 rounded-full border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest/80 dark:bg-dark-surface-container-low/80 font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          <span className="w-1.5 h-1.5 rounded-full bg-brand-secondary" aria-hidden="true" />
          ENGINEERED FOR DELIVERY · v2.4
        </span>

        <span className="mt-gutter-md w-12 h-12 rounded-lg bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary flex items-center justify-center shadow-md">
          <Layers className="w-6 h-6" aria-hidden="true" />
        </span>
        <h1 className="mt-gutter-sm font-headline text-[28px] leading-9 font-bold text-light-on-surface dark:text-dark-on-surface">
          Task Factory
        </h1>
        <p className="mt-gutter-xs text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          小团队以 Task 为核心的交付协作看板 · 支持 CLI / MCP
        </p>
      </div>

      <div className="w-full max-w-[448px] rounded-lg border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low shadow-xl p-gutter-md">
        <div
          role="tablist"
          aria-label="登录或注册"
          className="grid grid-cols-3 gap-1 p-1 rounded bg-light-surface-container-low dark:bg-dark-surface-container mb-gutter-lg"
        >
          {(
            [
              ['login', '登录'],
              ['invite', '邀请注册'],
              ['admin', '创建管理员'],
            ] as [Tab, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => switchTab(key)}
              className={cn(
                'min-h-[40px] rounded font-title text-label-lg cursor-pointer transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                tab === key
                  ? 'bg-light-surface-container-lowest dark:bg-dark-surface-container-high text-light-on-surface dark:text-dark-on-surface shadow-sm'
                  : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface',
              )}
            >
              {label}
            </button>
          ))}
        </div>

        {error && (
          <div
            role="alert"
            className="mb-gutter-md px-gutter-md py-gutter-sm rounded border border-light-error/30 dark:border-dark-error/30 bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container text-body-sm"
          >
            {error}
          </div>
        )}

        {tab === 'login' && (
          <form onSubmit={handleLogin} className="flex flex-col gap-gutter-md" noValidate>
            <label className="flex flex-col gap-gutter-xs">
              <span className={labelClass}>账号 (Username)</span>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="例如：zhangwei"
                autoComplete="username"
                className={inputClass}
                autoFocus
              />
            </label>
            <label className="flex flex-col gap-gutter-xs">
              <span className={labelClass}>密码</span>
              <div className="relative">
                <input
                  type={showPwd ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="请输入密码"
                  autoComplete="current-password"
                  className={cn(inputClass, 'pr-12')}
                />
                <button
                  type="button"
                  onClick={() => setShowPwd((v) => !v)}
                  aria-label={showPwd ? '隐藏密码' : '显示密码'}
                  className="absolute right-1 top-1/2 -translate-y-1/2 w-[40px] h-[40px] inline-flex items-center justify-center rounded text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high cursor-pointer"
                >
                  {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </label>
            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[48px] rounded bg-accent text-white font-title text-title-md cursor-pointer transition-colors duration-state-change hover:bg-accent-hover disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              {busy ? '登录中…' : '登录进入看板'}
            </button>
          </form>
        )}

        {tab === 'invite' && (
          <form onSubmit={handleRegister} className="flex flex-col gap-gutter-md" noValidate>
            <label className="flex flex-col gap-gutter-xs">
              <span className={labelClass}>邀请码</span>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="例如：INV-2026-TF88"
                className={cn(inputClass, 'font-label text-label-lg')}
              />
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
              <label className="flex flex-col gap-gutter-xs">
                <span className={labelClass}>姓名</span>
                <input
                  type="text"
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                  placeholder="你的显示名"
                  className={inputClass}
                />
              </label>
              <label className="flex flex-col gap-gutter-xs">
                <span className={labelClass}>账号</span>
                <input
                  type="text"
                  value={regUsername}
                  onChange={(e) => setRegUsername(e.target.value)}
                  placeholder="例如：lixia"
                  autoComplete="username"
                  className={inputClass}
                />
              </label>
            </div>
            <label className="flex flex-col gap-gutter-xs">
              <span className={labelClass}>密码</span>
              <input
                type="password"
                value={regPassword}
                onChange={(e) => setRegPassword(e.target.value)}
                placeholder="至少 8 位字符"
                autoComplete="new-password"
                className={inputClass}
              />
              <span className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                至少 8 位字符。
              </span>
            </label>
            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[48px] rounded bg-accent text-white font-title text-title-md cursor-pointer transition-colors duration-state-change hover:bg-accent-hover disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              {busy ? '注册中…' : '通过邀请注册并登录'}
            </button>
          </form>
        )}

        {tab === 'admin' &&
          (initialized === true || db.users.length > 0 ? (
            <div className="flex flex-col gap-gutter-md text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              <p>系统已完成初始化，请直接使用账号登录。</p>
              <button
                type="button"
                onClick={() => switchTab('login')}
                className="min-h-[44px] px-gutter-md rounded border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface font-title text-label-lg hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container cursor-pointer"
              >
                前往登录
              </button>
            </div>
          ) : (
            <form onSubmit={handleCreateAdmin} className="flex flex-col gap-gutter-md" noValidate>
              <label className="flex flex-col gap-gutter-xs">
                <span className={labelClass}>姓名</span>
                <input
                  type="text"
                  value={adminName}
                  onChange={(e) => setAdminName(e.target.value)}
                  placeholder="管理员姓名"
                  className={inputClass}
                />
              </label>
              <label className="flex flex-col gap-gutter-xs">
                <span className={labelClass}>账号</span>
                <input
                  type="text"
                  value={adminUsername}
                  onChange={(e) => setAdminUsername(e.target.value)}
                  placeholder="例如：admin"
                  autoComplete="username"
                  className={inputClass}
                />
              </label>
              <label className="flex flex-col gap-gutter-xs">
                <span className={labelClass}>密码</span>
                <input
                  type="password"
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  placeholder="至少 8 位字符"
                  autoComplete="new-password"
                  className={inputClass}
                />
              </label>
              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[48px] rounded bg-accent text-white font-title text-title-md cursor-pointer transition-colors duration-state-change hover:bg-accent-hover disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                {busy ? '创建中…' : '创建管理员账号'}
              </button>
            </form>
          ))}
      </div>

      {import.meta.env.DEV && (
        <p className="mt-gutter-md text-center font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          演示账号：zhangwei / taskfactory（Admin） · linxiao / taskfactory（成员）
        </p>
      )}
    </div>
  );
}
