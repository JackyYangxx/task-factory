import { useMemo, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import {
  CheckCircle2,
  ChevronDown,
  Kanban,
  List,
  Plus,
  Search,
} from 'lucide-react';
import { useCurrentUser, useDb } from '../lib/hooks';
import { ApiError, latestEntry, moveTaskStatus, refreshAll } from '../lib/api';
import { getDb, setSnapshot } from '../lib/db';
import type { Priority, Task, TaskStatus, User } from '../lib/types';
import { BOARD_COLUMNS, STATUS_LABEL } from '../lib/types';
import { cn, formatCompact } from '../lib/format';
import { TaskCard, TaskCardContent } from '../components/TaskCard';
import { NewTaskDrawer } from '../components/NewTaskDrawer';
import { PriorityBadge, StatusBadge, TagChip, statusDotClass } from '../components/ui/Badges';
import { useToast } from '../components/ui/Toast';

function Column({
  status,
  count,
  children,
}: {
  status: TaskStatus;
  count: number;
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  return (
    <div
      ref={setNodeRef}
      data-column={STATUS_LABEL[status]}
      className={cn(
        'tech-column w-[300px] lg:w-auto min-w-0 rounded-md bg-light-surface-container-low/80 dark:bg-dark-surface-container-low/80 border p-gutter-sm flex flex-col gap-gutter-sm transition-colors duration-state-change',
        isOver
          ? 'border-ring ring-2 ring-ring/40'
          : 'border-light-outline-variant dark:border-dark-outline-variant',
      )}
    >
      <div className="flex items-center justify-between px-gutter-xs py-1">
        <div className="flex items-center gap-gutter-sm">
          <span className={cn('status-dot w-2.5 h-2.5 rounded-full', statusDotClass(status))} aria-hidden="true" />
          <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
            {STATUS_LABEL[status]}
          </h2>
          <span className="inline-flex items-center justify-center min-w-[24px] h-6 px-gutter-sm rounded-full bg-light-surface-container-high dark:bg-dark-surface-container-high text-light-on-surface dark:text-dark-on-surface font-label text-label-sm tabular-nums">
            {count}
          </span>
        </div>
      </div>
      <div className="flex flex-col gap-gutter-sm">
        {children}
        {count === 0 && (
          <div className="rounded border border-dashed border-light-outline-variant dark:border-dark-outline-variant px-gutter-sm py-gutter-lg text-center text-label-sm font-label text-light-on-surface-variant dark:text-dark-on-surface-variant">
            暂无{STATUS_LABEL[status]}的 Task
          </div>
        )}
      </div>
    </div>
  );
}

function peopleSummary(task: Task, usersMap: Map<string, User>): string {
  const owner = task.ownerId ? usersMap.get(task.ownerId) : undefined;
  const members = task.members
    .map((m) => usersMap.get(m.userId)?.name ?? '未知成员')
    .filter(Boolean);
  return [owner ? `${owner.name}（Owner）` : '未指派', ...members].join('、');
}

function CompletedTable({
  tasks,
  usersMap,
}: {
  tasks: Task[];
  usersMap: Map<string, User>;
}) {
  const location = useLocation();
  return (
    <section aria-label="已完成的 Task" className="flex-1 flex flex-col gap-gutter-md">
      <div className="flex items-center gap-gutter-sm">
        <span className="w-2.5 h-2.5 rounded-full bg-status-done" aria-hidden="true" />
        <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
          已完成（{tasks.length}）
        </h2>
        <span className="text-label-sm font-label text-light-on-surface-variant dark:text-dark-on-surface-variant">
          已完成的任务统一归档在此页签
        </span>
      </div>
      <div className="tech-card rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="tech-table w-full text-left border-collapse text-body-sm">
            <thead>
              <tr className="border-b border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm">
                <th className="px-gutter-md py-gutter-sm whitespace-nowrap">ID</th>
                <th className="px-gutter-md py-gutter-sm">任务标题</th>
                <th className="px-gutter-md py-gutter-sm whitespace-nowrap">优先级</th>
                <th className="px-gutter-md py-gutter-sm whitespace-nowrap">标签</th>
                <th className="px-gutter-md py-gutter-sm whitespace-nowrap">负责人 / 成员</th>
                <th className="px-gutter-md py-gutter-sm whitespace-nowrap">完成时间</th>
                <th className="px-gutter-md py-gutter-sm whitespace-nowrap text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
              {tasks.map((task) => {
                const people = peopleSummary(task, usersMap);
                return (
                  <tr
                    key={task.id}
                    className="hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container transition-colors"
                  >
                    <td className="px-gutter-md py-gutter-sm font-label text-label-sm tabular-nums whitespace-nowrap text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {task.id}
                    </td>
                    <td className="px-gutter-md py-gutter-sm">
                      <span className="inline-flex items-center gap-2 flex-wrap">
                        <Link
                          to={`/tasks/${task.id}`}
                          state={{ from: location.pathname + location.search }}
                          className="font-title text-light-on-surface dark:text-dark-on-surface hover:text-light-primary dark:hover:text-dark-primary"
                        >
                          {task.title}
                        </Link>
                        {task.archivedAt && (
                          <span className="px-1.5 py-0.5 rounded bg-light-surface-container-low dark:bg-dark-surface-container-high text-label-sm font-label text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            已归档
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="px-gutter-md py-gutter-sm">
                      <PriorityBadge priority={task.priority} />
                    </td>
                    <td className="px-gutter-md py-gutter-sm">
                      <div className="flex flex-wrap gap-1">
                        {task.tags.map((t) => (
                          <TagChip key={t} tag={t} />
                        ))}
                      </div>
                    </td>
                    <td className="px-gutter-md py-gutter-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      <span className="block max-w-[220px] truncate" title={people}>
                        {people}
                      </span>
                    </td>
                    <td className="px-gutter-md py-gutter-sm font-label text-label-sm tabular-nums whitespace-nowrap text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {formatCompact(task.updatedAt)} 完成
                    </td>
                    <td className="px-gutter-md py-gutter-sm text-right">
                      <Link
                        to={`/tasks/${task.id}`}
                        state={{ from: location.pathname + location.search }}
                        className="font-title text-label-lg text-light-primary dark:text-dark-primary hover:underline"
                      >
                        查看
                      </Link>
                    </td>
                  </tr>
                );
              })}
              {tasks.length === 0 && (
                <tr>
                  <td
                    colSpan={7}
                    className="px-gutter-md py-gutter-xl text-center text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant"
                  >
                    暂无已完成的 Task
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

const selectClass =
  'appearance-none bg-none min-h-[40px] pl-3.5 pr-9 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface text-body-sm focus:border-brand-teal focus:outline-none focus:ring-2 focus:ring-ring cursor-pointer';

type ViewMode = 'board' | 'list' | 'done';
const VIEW_STORAGE_KEY = 'tf.board.view';

export function BoardPage() {
  const db = useDb();
  const user = useCurrentUser();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [savedView, setSavedView] = useState<ViewMode>(() => {
    try {
      const saved = localStorage.getItem(VIEW_STORAGE_KEY);
      return saved === 'list' || saved === 'done' ? saved : 'board';
    } catch {
      return 'board';
    }
  });

  const q = searchParams.get('q') ?? '';
  const ownerFilter = searchParams.get('owner') ?? '';
  const tagFilter = searchParams.get('tag') ?? '';
  const priorityFilter = (searchParams.get('priority') ?? '') as Priority | '';
  const showArchived = searchParams.get('archived') === '1';
  const viewParam = searchParams.get('view');
  const view: ViewMode =
    viewParam === 'list' || viewParam === 'done'
      ? viewParam
      : viewParam === 'board'
        ? 'board'
        : savedView;

  function setParam(key: string, value: string) {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key === 'view') {
      const nextView: ViewMode = value === 'list' ? 'list' : value === 'done' ? 'done' : 'board';
      setSavedView(nextView);
      try {
        localStorage.setItem(VIEW_STORAGE_KEY, nextView);
      } catch {
        // ignore
      }
    }
    setSearchParams(next, { replace: true });
  }

  const usersMap = useMemo(() => new Map(db.users.map((u) => [u.id, u])), [db.users]);
  const allTags = useMemo(
    () => Array.from(new Set(db.tasks.flatMap((t) => t.tags))).sort(),
    [db.tasks],
  );
  const activeUsers = useMemo(() => db.users.filter((u) => u.isActive), [db.users]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return db.tasks
      .filter((t) => {
        const owner = t.ownerId ? usersMap.get(t.ownerId) : undefined;
        if (
          needle &&
          !`${t.id} ${t.title} ${owner?.name ?? ''}`.toLowerCase().includes(needle)
        ) {
          return false;
        }
        if (ownerFilter && t.ownerId !== ownerFilter) return false;
        if (tagFilter && !t.tags.includes(tagFilter)) return false;
        if (priorityFilter && t.priority !== priorityFilter) return false;
        if (!showArchived && (t.archivedAt || t.status === 'cancelled')) return false;
        return true;
      })
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }, [db.tasks, q, ownerFilter, tagFilter, priorityFilter, showArchived, usersMap]);

  const boardTasks = filtered.filter(
    (t) => !t.archivedAt && t.status !== 'cancelled' && t.status !== 'done',
  );
  const listTasks = filtered.filter((t) => t.status !== 'done');
  const completedTasks = filtered.filter((t) => t.status === 'done');
  const archivedTasks = filtered.filter((t) => t.archivedAt || t.status === 'cancelled');

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor),
  );

  const activeTask = activeId ? db.tasks.find((t) => t.id === activeId) ?? null : null;

  async function attemptMove(taskId: string, target: TaskStatus) {
    const snapshot = getDb();
    const task = snapshot.tasks.find((t) => t.id === taskId);
    if (!task || task.status === target) return;
    const now = new Date().toISOString();
    setSnapshot({
      tasks: snapshot.tasks.map((t) =>
        t.id === taskId ? { ...t, status: target, updatedAt: now } : t,
      ),
    });
    try {
      await moveTaskStatus(taskId, target);
      showToast(`${taskId} 已移动到「${STATUS_LABEL[target]}」`);
    } catch (e) {
      await refreshAll().catch(() => undefined);
      showToast(e instanceof ApiError ? e.message : '状态流转失败。', 'error');
    }
  }

  function onDragStart(event: DragStartEvent) {
    setActiveId(String(event.active.id));
  }

  function onDragEnd(event: DragEndEvent) {
    setActiveId(null);
    const taskId = String(event.active.id);
    const overId = event.over?.id ? String(event.over.id) : null;
    if (!overId) return;
    if ((BOARD_COLUMNS as string[]).includes(overId)) {
      attemptMove(taskId, overId as TaskStatus);
    }
  }

  const hasFilters = !!(q || ownerFilter || tagFilter || priorityFilter || showArchived);

  return (
    <div className="page-enter flex-1 flex flex-col px-gutter-md lg:px-gutter-lg py-gutter-lg gap-gutter-md min-w-0">
      <div className="flex flex-wrap items-center gap-2" aria-label="看板实时概览">
        <span className="tech-chip tech-chip-live">
          <span className="relative flex h-2 w-2" aria-hidden="true">
            <span className="motion-safe:animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-cyan-500" />
          </span>
          LIVE · 30s 自动同步
        </span>
        <span className="tech-chip">待认领 {boardTasks.filter((t) => t.status === 'open').length}</span>
        <span className="tech-chip">组队中 {boardTasks.filter((t) => t.status === 'forming').length}</span>
        <span className="tech-chip">进行中 {boardTasks.filter((t) => t.status === 'in_progress').length}</span>
        <span className="tech-chip">待验收 {boardTasks.filter((t) => t.status === 'in_review').length}</span>
        {boardTasks.some((t) => t.blocked) && (
          <span className="tech-chip border-status-blocked/40 text-status-blocked dark:text-red-300">
            阻塞 {boardTasks.filter((t) => t.blocked).length}
          </span>
        )}
        <span className="tech-chip">完成 {completedTasks.length}</span>
      </div>
      <section
        aria-label="看板筛选与操作"
        className="tech-toolbar flex flex-col lg:flex-row lg:items-center justify-between gap-gutter-md"
      >
        <div className="flex flex-wrap items-center gap-gutter-sm flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-xs">
            <label htmlFor="board-search" className="sr-only">
              搜索 Task
            </label>
            <span className="absolute left-gutter-md top-1/2 -translate-y-1/2 text-light-on-surface-variant dark:text-dark-on-surface-variant pointer-events-none">
              <Search className="w-4 h-4" aria-hidden="true" />
            </span>
            <input
              id="board-search"
              type="search"
              value={q}
              onChange={(e) => setParam('q', e.target.value)}
              placeholder="搜索标题、TF-ID 或负责人..."
              className="w-full min-h-[40px] pl-10 pr-3.5 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface text-body-sm placeholder:text-light-on-surface-variant dark:placeholder:text-dark-on-surface-variant focus:border-brand-teal focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>

          <div className="relative">
            <label className="sr-only" htmlFor="filter-owner">
              按 Owner 筛选
            </label>
            <select
              id="filter-owner"
              value={ownerFilter}
              onChange={(e) => setParam('owner', e.target.value)}
              className={selectClass}
            >
              <option value="">Owner: 全部</option>
              {activeUsers.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
            <ChevronDown
              className="w-4 h-4 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-light-on-surface-variant dark:text-dark-on-surface-variant"
              aria-hidden="true"
            />
          </div>

          <div className="relative">
            <label className="sr-only" htmlFor="filter-tag">
              按标签筛选
            </label>
            <select
              id="filter-tag"
              value={tagFilter}
              onChange={(e) => setParam('tag', e.target.value)}
              className={selectClass}
            >
              <option value="">标签: 全部</option>
              {allTags.map((tag) => (
                <option key={tag} value={tag}>
                  {tag}
                </option>
              ))}
            </select>
            <ChevronDown
              className="w-4 h-4 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-light-on-surface-variant dark:text-dark-on-surface-variant"
              aria-hidden="true"
            />
          </div>

          <div className="relative">
            <label className="sr-only" htmlFor="filter-priority">
              按优先级筛选
            </label>
            <select
              id="filter-priority"
              value={priorityFilter}
              onChange={(e) => setParam('priority', e.target.value)}
              className={selectClass}
            >
              <option value="">优先级: 全部</option>
              <option value="high">高优先级</option>
              <option value="medium">中优先级</option>
              <option value="low">低优先级</option>
            </select>
            <ChevronDown
              className="w-4 h-4 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-light-on-surface-variant dark:text-dark-on-surface-variant"
              aria-hidden="true"
            />
          </div>

          <label className="inline-flex items-center gap-gutter-xs min-h-[40px] px-gutter-sm text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant cursor-pointer whitespace-nowrap">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => setParam('archived', e.target.checked ? '1' : '')}
              className="w-4 h-4 rounded border-light-outline accent-light-primary dark:accent-dark-primary cursor-pointer"
            />
            <span>显示已归档和已取消</span>
          </label>
        </div>

        <div className="flex items-center gap-gutter-sm shrink-0">
          <div
            role="group"
            aria-label="视图切换"
            className="inline-flex items-center p-1 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container"
          >
            <button
              type="button"
              aria-pressed={view === 'board'}
              onClick={() => setParam('view', '')}
              className={cn(
                'min-h-[36px] inline-flex items-center gap-1.5 px-gutter-sm rounded font-title text-label-lg whitespace-nowrap cursor-pointer transition-colors',
                view === 'board'
                  ? 'tech-tab-active text-light-primary dark:text-dark-primary shadow-sm'
                  : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface',
              )}
            >
              <Kanban className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>看板</span>
            </button>
            <button
              type="button"
              aria-pressed={view === 'list'}
              onClick={() => setParam('view', 'list')}
              className={cn(
                'min-h-[36px] inline-flex items-center gap-1.5 px-gutter-sm rounded font-title text-label-lg whitespace-nowrap cursor-pointer transition-colors',
                view === 'list'
                  ? 'tech-tab-active text-light-primary dark:text-dark-primary shadow-sm'
                  : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface',
              )}
            >
              <List className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>列表</span>
            </button>
            <button
              type="button"
              aria-pressed={view === 'done'}
              onClick={() => setParam('view', 'done')}
              className={cn(
                'min-h-[36px] inline-flex items-center gap-1.5 px-gutter-sm rounded font-title text-label-lg whitespace-nowrap cursor-pointer transition-colors',
                view === 'done'
                  ? 'tech-tab-active text-light-primary dark:text-dark-primary shadow-sm'
                  : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface',
              )}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>已完成</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="inline-flex items-center justify-center gap-gutter-sm min-h-[40px] px-3.5 py-2 rounded bg-accent text-white font-title text-label-lg whitespace-nowrap cursor-pointer transition-colors duration-state-change hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>新建 Task</span>
          </button>
        </div>
      </section>

      {view === 'board' ? (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCorners}
          onDragStart={onDragStart}
          onDragEnd={onDragEnd}
          onDragCancel={() => setActiveId(null)}
        >
          <section aria-label="Task 状态看板" className="flex-1 overflow-x-auto pb-gutter-md">
            <div className="flex lg:grid lg:grid-cols-4 gap-gutter-md min-w-max lg:min-w-0 items-start">
              {BOARD_COLUMNS.filter((status) => status !== 'done').map((status) => {
                const tasks = boardTasks.filter((t) => t.status === status);
                return (
                  <Column key={status} status={status} count={tasks.length}>
                    {tasks.map((task) => (
                      <TaskCard
                        key={task.id}
                        task={task}
                        owner={task.ownerId ? usersMap.get(task.ownerId) : undefined}
                        latestEntry={latestEntry(db, task.id)}
                        user={user}
                        onMove={attemptMove}
                      />
                    ))}
                  </Column>
                );
              })}
            </div>
          </section>

          {showArchived && archivedTasks.length > 0 && (
            <section aria-label="已取消和已归档的 Task" className="flex flex-col gap-gutter-sm">
              <h2 className="font-title text-title-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                已取消 / 已归档（{archivedTasks.length}）
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-gutter-md">
                {archivedTasks.map((task) => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    owner={task.ownerId ? usersMap.get(task.ownerId) : undefined}
                    latestEntry={latestEntry(db, task.id)}
                    user={user}
                    onMove={attemptMove}
                  />
                ))}
              </div>
            </section>
          )}

          <DragOverlay>
            {activeTask ? (
              <TaskCardContent
                task={activeTask}
                owner={activeTask.ownerId ? usersMap.get(activeTask.ownerId) : undefined}
                latestEntry={latestEntry(db, activeTask.id)}
                user={user}
                onMove={attemptMove}
                overlay
              />
            ) : null}
          </DragOverlay>
        </DndContext>
      ) : view === 'list' ? (
        <section aria-label="Task 列表视图" className="flex-1 flex flex-col gap-gutter-md">
          <div className="tech-card rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="tech-table w-full text-left border-collapse text-body-sm">
                <thead>
                  <tr className="border-b border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm">
                    <th className="px-gutter-md py-gutter-sm whitespace-nowrap">ID</th>
                    <th className="px-gutter-md py-gutter-sm">任务标题</th>
                    <th className="px-gutter-md py-gutter-sm whitespace-nowrap">状态</th>
                    <th className="px-gutter-md py-gutter-sm whitespace-nowrap">优先级</th>
                    <th className="px-gutter-md py-gutter-sm whitespace-nowrap">标签</th>
                    <th className="px-gutter-md py-gutter-sm whitespace-nowrap">负责人 / 成员</th>
                    <th className="px-gutter-md py-gutter-sm whitespace-nowrap text-right">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                  {listTasks.map((task) => {
                    const owner = task.ownerId ? usersMap.get(task.ownerId) : undefined;
                    return (
                      <tr
                        key={task.id}
                        className="hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container transition-colors"
                      >
                        <td className="px-gutter-md py-gutter-sm font-label text-label-sm tabular-nums whitespace-nowrap text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          {task.id}
                        </td>
                        <td className="px-gutter-md py-gutter-sm">
                          <Link
                            to={`/tasks/${task.id}`}
                            state={{ from: location.pathname + location.search }}
                            className="font-title text-light-on-surface dark:text-dark-on-surface hover:text-light-primary dark:hover:text-dark-primary"
                          >
                            {task.title}
                          </Link>
                        </td>
                        <td className="px-gutter-md py-gutter-sm">
                          <StatusBadge status={task.status} />
                        </td>
                        <td className="px-gutter-md py-gutter-sm">
                          <PriorityBadge priority={task.priority} />
                        </td>
                        <td className="px-gutter-md py-gutter-sm">
                          <div className="flex flex-wrap gap-1">
                            {task.tags.map((t) => (
                              <TagChip key={t} tag={t} />
                            ))}
                          </div>
                        </td>
                        <td className="px-gutter-md py-gutter-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          <span
                            className="block max-w-[220px] truncate"
                            title={peopleSummary(task, usersMap)}
                          >
                            {peopleSummary(task, usersMap)}
                          </span>
                        </td>
                        <td className="px-gutter-md py-gutter-sm text-right">
                          <Link
                            to={`/tasks/${task.id}`}
                            state={{ from: location.pathname + location.search }}
                            className="font-title text-label-lg text-light-primary dark:text-dark-primary hover:underline"
                          >
                            查看
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                  {listTasks.length === 0 && (
                    <tr>
                      <td
                        colSpan={7}
                        className="px-gutter-md py-gutter-xl text-center text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant"
                      >
                        没有符合筛选条件的 Task
                        {hasFilters ? '，试试清空搜索或筛选。' : '，点击「新建 Task」开始。'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      ) : (
        <CompletedTable tasks={completedTasks} usersMap={usersMap} />
      )}

      <NewTaskDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} />
    </div>
  );
}
