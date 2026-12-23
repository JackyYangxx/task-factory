import { useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Inbox } from 'lucide-react';
import { useCurrentUser, useDb } from '../lib/hooks';
import { cn, formatRelative } from '../lib/format';
import { StatusBadge } from '../components/ui/Badges';

type TabKey = 'owned' | 'joined' | 'initiated';

const TABS: { key: TabKey; label: string }[] = [
  { key: 'owned', label: '我负责的' },
  { key: 'joined', label: '我参与的' },
  { key: 'initiated', label: '我发起的' },
];

export function MyTasksPage() {
  const db = useDb();
  const user = useCurrentUser();
  const location = useLocation();
  const [tab, setTab] = useState<TabKey>('owned');

  const groups = useMemo(() => {
    if (!user) return { owned: [], joined: [], initiated: [] };
    const base = db.tasks
      .filter((t) => !t.archivedAt && t.status !== 'cancelled')
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    return {
      owned: base.filter((t) => t.ownerId === user.id),
      joined: base.filter((t) => t.members.some((m) => m.userId === user.id)),
      initiated: base.filter((t) => t.initiatorId === user.id),
    };
  }, [db.tasks, user]);

  if (!user) return null;
  const tasks = groups[tab];

  return (
    <div className="flex-1 w-full max-w-5xl mx-auto px-gutter-md lg:px-gutter-lg py-gutter-lg flex flex-col gap-gutter-lg">
      <header className="flex flex-col gap-gutter-xs">
        <h1 className="font-headline text-[26px] leading-9 font-bold text-light-on-surface dark:text-dark-on-surface">
          我的 Task
        </h1>
        <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          按角色视角快速查看个人交付与待验收任务
        </p>
      </header>

      <div>
        <div
          role="tablist"
          aria-label="我的 Task 分类"
          className="flex items-center gap-gutter-lg border-b border-light-outline-variant dark:border-dark-outline-variant"
        >
          {TABS.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={cn(
                'relative min-h-[44px] px-1 pb-2 font-title text-label-lg cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-t',
                tab === key
                  ? 'text-light-primary dark:text-dark-primary'
                  : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface',
              )}
            >
              {label}（{groups[key].length}）
              {tab === key && (
                <span
                  className="absolute left-0 right-0 -bottom-px h-0.5 bg-light-primary dark:bg-dark-primary"
                  aria-hidden="true"
                />
              )}
            </button>
          ))}
        </div>

        <div className="mt-gutter-lg flex flex-col gap-gutter-sm">
          {tasks.length === 0 ? (
            <div className="flex flex-col items-center gap-gutter-sm rounded-md border border-dashed border-light-outline-variant dark:border-dark-outline-variant py-section text-center">
              <Inbox
                className="w-7 h-7 text-light-on-surface-variant dark:text-dark-on-surface-variant"
                aria-hidden="true"
              />
              <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                暂无{TABS.find((t) => t.key === tab)?.label.replace('我', '')}的 Task
              </p>
              <Link
                to="/board"
                className="text-label-sm font-label text-light-primary dark:text-dark-primary hover:underline"
              >
                去逛看板 →
              </Link>
            </div>
          ) : (
            tasks.map((task) => (
              <Link
                key={task.id}
                to={`/tasks/${task.id}`}
                state={{ from: location.pathname + location.search }}
                className="flex items-center justify-between gap-gutter-md rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container px-gutter-md py-gutter-md hover:border-light-primary/50 dark:hover:border-dark-primary/50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="flex flex-col gap-1 min-w-0">
                  <div className="flex items-center gap-gutter-sm">
                    <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                      {task.id}
                    </span>
                    <StatusBadge status={task.status} />
                  </div>
                  <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface truncate">
                    {task.title}
                  </h2>
                </div>
                <span className="text-label-sm font-label text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap shrink-0 tabular-nums">
                  {formatRelative(task.updatedAt)}更新
                </span>
              </Link>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
