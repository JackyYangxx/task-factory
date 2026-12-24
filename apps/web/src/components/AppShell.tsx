import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  CheckSquare,
  ChevronDown,
  Kanban,
  Layers,
  LogOut,
  Moon,
  RefreshCw,
  Settings,
  Shield,
  Sun,
} from 'lucide-react';
import { useCurrentUser } from '../lib/hooks';
import { ApiError, logout, refreshAll } from '../lib/api';
import { Avatar } from './ui/Badges';
import { useToast } from './ui/Toast';
import { cn } from '../lib/format';
import { TechOrb3D } from './three/TechOrb3D';

function navClass({ isActive }: { isActive: boolean }) {
  return cn(
    'min-h-[40px] inline-flex items-center gap-gutter-xs px-gutter-md rounded font-title text-label-lg transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
    isActive
      ? 'nav-pill-active text-light-on-primary-container dark:text-dark-on-primary-container'
      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low/80 dark:hover:bg-dark-surface-container hover:text-light-on-surface dark:hover:text-dark-on-surface',
  );
}

export function AppShell() {
  const user = useCurrentUser();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [menuOpen, setMenuOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const refreshingRef = useRef(false);
  const [dark, setDark] = useState(() =>
    document.documentElement.classList.contains('dark'),
  );
  const menuRef = useRef<HTMLDivElement>(null);
  const userId = user?.id ?? null;

  // Silent 30s polling while logged in and tab is visible.
  useEffect(() => {
    if (!userId) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        refreshAll().catch(() => undefined);
      }
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [userId]);

  // Refresh when the window regains focus or the tab becomes visible again.
  useEffect(() => {
    if (!userId) return;
    const onFocus = () => {
      refreshAll().catch(() => undefined);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refreshAll().catch(() => undefined);
      }
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [userId]);

  async function handleRefresh() {
    if (refreshingRef.current) return;
    refreshingRef.current = true;
    setRefreshing(true);
    try {
      await refreshAll();
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : '刷新失败，请稍后重试。', 'error');
    } finally {
      refreshingRef.current = false;
      setRefreshing(false);
    }
  }

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  function toggleTheme() {
    const next = !dark;
    setDark(next);
    const root = document.documentElement;
    root.classList.add('theme-switching');
    root.classList.toggle('dark', next);
    root.style.colorScheme = next ? 'dark' : 'light';
    root.style.backgroundColor = next ? '#0B0F19' : '#F8FAFC';
    try {
      localStorage.setItem('tf.theme.v1', next ? 'dark' : 'light');
    } catch {
      // ignore
    }
    requestAnimationFrame(() => {
      requestAnimationFrame(() => root.classList.remove('theme-switching'));
    });
  }

  async function handleLogout() {
    try {
      await logout();
    } finally {
      navigate('/login', { replace: true });
    }
  }

  if (!user) return null;

  return (
    <div className="app-shell min-h-screen flex flex-col">
      <div className="ambient-orbs" aria-hidden="true">
        <span className="orb orb-a" />
        <span className="orb orb-b" />
        <span className="orb orb-c" />
        <span className="orb orb-d" />
      </div>
      <header className="tech-header sticky top-0 z-30 h-14 border-b border-light-outline-variant/70 dark:border-dark-outline-variant px-gutter-md lg:px-gutter-lg flex items-center justify-between gap-gutter-md">
        <div className="flex items-center gap-gutter-lg min-w-0">
          <NavLink
            to="/board"
            className="flex items-center gap-gutter-sm text-light-on-surface dark:text-dark-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded px-1 shrink-0"
          >
            <span className="brand-mark w-8 h-8 rounded text-white flex items-center justify-center">
              <Layers className="w-4 h-4" aria-hidden="true" />
            </span>
            <span className="brand-name font-headline text-headline-md tracking-tight">Task Factory</span>
          </NavLink>

          <nav aria-label="主导航" className="hidden md:flex items-center gap-gutter-xs">
            <NavLink to="/board" className={navClass}>
              <Kanban className="w-4 h-4" aria-hidden="true" />
              <span>看板</span>
            </NavLink>
            <NavLink to="/my-tasks" className={navClass}>
              <CheckSquare className="w-4 h-4" aria-hidden="true" />
              <span>我的 Task</span>
            </NavLink>
            {user.systemRole === 'admin' && (
              <NavLink to="/admin" className={navClass}>
                <Shield className="w-4 h-4" aria-hidden="true" />
                <span>管理后台</span>
              </NavLink>
            )}
          </nav>
        </div>

        <div className="flex items-center gap-gutter-sm shrink-0">
          <span className="hidden sm:inline-flex" title="3D 实时状态核心">
            <TechOrb3D size={28} />
          </span>
          <div className="hidden sm:inline-flex items-center gap-gutter-xs px-gutter-sm py-1 rounded-full border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-label-sm font-label text-light-on-surface-variant dark:text-dark-on-surface-variant">
            <span className="relative flex h-2 w-2" aria-hidden="true">
              <span className="motion-safe:animate-ping absolute inline-flex h-full w-full rounded-full bg-brand-secondary opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-brand-secondary" />
            </span>
            <span>MCP 在线</span>
          </div>

          <button
            type="button"
            onClick={handleRefresh}
            aria-label="刷新数据"
            title="刷新数据"
            disabled={refreshing}
            className="w-10 h-10 inline-flex items-center justify-center rounded-full text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high cursor-pointer transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-wait"
          >
            <RefreshCw
              className={cn('w-5 h-5', refreshing && 'motion-safe:animate-spin')}
              aria-hidden="true"
            />
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label="切换明暗主题"
            title={dark ? '切换到浅色模式' : '切换到深色模式'}
            className="w-10 h-10 inline-flex items-center justify-center rounded-full text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high cursor-pointer transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {dark ? (
              <Sun className="w-5 h-5" aria-hidden="true" />
            ) : (
              <Moon className="w-5 h-5" aria-hidden="true" />
            )}
          </button>

          <div className="relative" ref={menuRef}>
            <button
              type="button"
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              onClick={() => setMenuOpen((v) => !v)}
              className="min-h-[40px] inline-flex items-center gap-gutter-sm px-gutter-sm py-1 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high cursor-pointer transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Avatar user={user} size="sm" />
              <span className="hidden sm:inline font-title text-label-lg text-light-on-surface dark:text-dark-on-surface">
                {user.name}
              </span>
              {user.systemRole === 'admin' ? (
                <span className="hidden sm:inline px-1.5 py-0.5 rounded bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container font-label text-label-sm">
                  Admin
                </span>
              ) : null}
              <ChevronDown
                className="w-4 h-4 text-light-on-surface-variant dark:text-dark-on-surface-variant"
                aria-hidden="true"
              />
            </button>

            {menuOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-gutter-xs w-52 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low shadow-lg py-gutter-xs z-40"
              >
                <NavLink
                  to="/settings"
                  role="menuitem"
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center gap-gutter-sm px-gutter-md py-gutter-sm text-body-sm text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container"
                >
                  <Settings className="w-4 h-4" aria-hidden="true" />
                  <span>个人设置与 Token</span>
                </NavLink>
                <NavLink
                  to="/my-tasks"
                  role="menuitem"
                  onClick={() => setMenuOpen(false)}
                  className="md:hidden flex items-center gap-gutter-sm px-gutter-md py-gutter-sm text-body-sm text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container"
                >
                  <CheckSquare className="w-4 h-4" aria-hidden="true" />
                  <span>我的 Task</span>
                </NavLink>
                {user.systemRole === 'admin' && (
                  <NavLink
                    to="/admin"
                    role="menuitem"
                    onClick={() => setMenuOpen(false)}
                    className="md:hidden flex items-center gap-gutter-sm px-gutter-md py-gutter-sm text-body-sm text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container"
                  >
                    <Shield className="w-4 h-4" aria-hidden="true" />
                    <span>管理后台</span>
                  </NavLink>
                )}
                <div className="my-1 border-t border-light-outline-variant dark:border-dark-outline-variant" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleLogout}
                  className="w-full flex items-center gap-gutter-sm px-gutter-md py-gutter-sm text-body-sm text-light-error dark:text-dark-error hover:bg-light-error-container dark:hover:bg-dark-error-container cursor-pointer"
                >
                  <LogOut className="w-4 h-4" aria-hidden="true" />
                  <span>退出登录</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="relative z-10 flex-1 flex flex-col min-w-0">
        <Outlet />
      </main>
    </div>
  );
}
