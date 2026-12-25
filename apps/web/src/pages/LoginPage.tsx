import { Suspense, lazy, useEffect, useRef, useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Eye, EyeOff, Layers } from 'lucide-react';
import { ApiError, login, registerWithInvite } from '../lib/api';
import { useCurrentUser } from '../lib/hooks';
import { cn } from '../lib/format';
import { canUse3D } from '../components/three/canUse3D';

const LoginScene3D = lazy(() => import('../components/three/LoginScene3D'));

type Tab = 'login' | 'invite';

const inputClass =
  'tech-input-surface w-full min-h-[40px] px-3.5 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-body-md text-light-on-surface dark:text-dark-on-surface placeholder:text-light-on-surface-variant/70 dark:placeholder:text-dark-on-surface-variant/70 focus:border-brand-teal focus:outline-none focus:ring-2 focus:ring-ring transition-shadow';

const labelClass = 'font-title text-label-lg text-light-on-surface dark:text-dark-on-surface';

export function LoginPage() {
  const user = useCurrentUser();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const inviteCode = searchParams.get('code') ?? '';
  const isInvitePath = location.pathname === '/invite';
  const [tab, setTab] = useState<Tab>(isInvitePath || inviteCode ? 'invite' : 'login');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPwd, setShowPwd] = useState(false);
  const errorRef = useRef<HTMLDivElement>(null);
  const from = (location.state as { from?: string } | null)?.from;
  const [enable3d, setEnable3d] = useState(false);

  useEffect(() => {
    setEnable3d(canUse3D());
  }, []);

  useEffect(() => {
    if (isInvitePath || inviteCode) {
      setTab('invite');
      if (inviteCode) setCode(inviteCode);
    }
  }, [isInvitePath, inviteCode]);

  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  // Login fields
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  // Invite fields
  const [code, setCode] = useState(inviteCode);
  const [regName, setRegName] = useState('');
  const [regPassword, setRegPassword] = useState('');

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
    run(() => registerWithInvite({ code, name: regName, username: regName, password: regPassword }));
  }

  return (
    <div className="login-canvas min-h-screen flex flex-col items-center justify-center px-gutter-md py-gutter-xl">
      <div className="ambient-orbs" aria-hidden="true">
        <span className="orb orb-a" />
        <span className="orb orb-b" />
        <span className="orb orb-c" />
        <span className="orb orb-d" />
      </div>
      {enable3d && (
        <Suspense fallback={null}>
          <LoginScene3D />
        </Suspense>
      )}
      <div className="relative z-10 flex flex-col items-center w-full">
      <div className="flex flex-col items-center mb-gutter-lg">
        <span className="login-tech-pill inline-flex items-center gap-gutter-xs px-gutter-sm py-1 rounded-full border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
            <span className="motion-safe:animate-ping absolute inline-flex h-full w-full rounded-full bg-brand-secondary opacity-75" />
            <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-brand-secondary" />
          </span>
          ENGINEERED FOR DELIVERY · v2.4
        </span>

        <span className="login-emblem mt-gutter-md w-14 h-14 rounded-xl text-white flex items-center justify-center">
          <Layers className="w-7 h-7" aria-hidden="true" />
        </span>
        <h1 className="login-title-gradient mt-gutter-sm font-headline text-[32px] leading-10 font-bold tracking-tight">
          Task Factory
        </h1>
        <p className="mt-gutter-xs text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          小团队以 Task 为核心的交付协作看板 · 支持 CLI / MCP
        </p>
        <div className="mt-gutter-md flex flex-wrap items-center justify-center gap-2">
          <span className="tech-chip">Task 驱动</span>
          <span className="tech-chip">自由组队</span>
          <span className="tech-chip">CLI / MCP</span>
          <span className="tech-chip tech-chip-live">实时同步</span>
        </div>
      </div>

      <div className="login-glass-card w-full max-w-[448px] rounded-xl border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md">
        <div
          role="tablist"
          aria-label="登录或注册"
          className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-light-surface-container-low/80 dark:bg-dark-surface-container/80 mb-gutter-lg"
        >
          {(
            [
              ['login', '登录'],
              ['invite', '邀请注册'],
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
                  ? 'tech-tab-active text-light-on-surface dark:text-dark-on-surface shadow-sm'
                  : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface',
              )}
            >
              {label}
            </button>
          ))}
        </div>

        {error && (
          <div
            ref={errorRef}
            role="alert"
            tabIndex={-1}
            className="mb-gutter-md px-gutter-md py-gutter-sm rounded border border-light-error/30 dark:border-dark-error/30 bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container text-body-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {error}
          </div>
        )}

        {tab === 'login' && (
          <form onSubmit={handleLogin} className="flex flex-col gap-gutter-md" noValidate>
            <label className="flex flex-col gap-gutter-xs">
              <span className={labelClass}>姓名 / 账号</span>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="例如：admin"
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
              className="w-full min-h-[44px] rounded bg-accent text-white font-title text-title-md cursor-pointer transition-colors duration-state-change hover:bg-accent-hover disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              {busy ? '登录中…' : '登录进入看板'}
            </button>
            <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              首次部署默认管理员：admin / 1234，登录后请到「个人设置」修改密码。
            </p>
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
            <label className="flex flex-col gap-gutter-xs">
              <span className={labelClass}>姓名</span>
              <input
                type="text"
                value={regName}
                onChange={(e) => setRegName(e.target.value)}
                placeholder="例如：李夏"
                autoComplete="name"
                className={inputClass}
              />
              <span className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                可填写真实姓名或花名，同时作为登录名。
              </span>
            </label>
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
              className="w-full min-h-[44px] rounded bg-accent text-white font-title text-title-md cursor-pointer transition-colors duration-state-change hover:bg-accent-hover disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              {busy ? '注册中…' : '通过邀请注册并登录'}
            </button>
          </form>
        )}

      </div>

      {import.meta.env.DEV && (
        <p className="mt-gutter-md text-center font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          成员演示账号：linxiao / taskfactory
        </p>
      )}
      </div>
    </div>
  );
}
