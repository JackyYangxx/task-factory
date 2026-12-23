import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useDraggable } from '@dnd-kit/core';
import {
  Check,
  ChevronRight,
  MoreHorizontal,
  XCircle,
} from 'lucide-react';
import type { ProgressEntry, Task, TaskStatus, User } from '../lib/types';
import { STATUS_LABEL } from '../lib/types';
import { allowedTransitions, moveLabel } from '../lib/api';
import {
  cn,
  formatCompact,
  formatRelative,
  isOverdue,
} from '../lib/format';
import {
  Avatar,
  BlockedBadge,
  PriorityBadge,
  TagChip,
} from './ui/Badges';

function plainSummary(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/^#+\s*/gm, '')
    .replace(/^-\s+/gm, '')
    .replace(/[*`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface TaskCardProps {
  task: Task;
  owner?: User;
  latestEntry: ProgressEntry | null;
  user: User | null;
  onMove: (taskId: string, target: TaskStatus) => void;
  overlay?: boolean;
}

export function TaskCardContent({
  task,
  owner,
  latestEntry,
  user,
  onMove,
  overlay = false,
}: TaskCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const transitions = allowedTransitions(user, task);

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

  const overdue = isOverdue(task.dueDate, task.status);
  const isDone = task.status === 'done';
  const isCancelled = task.status === 'cancelled';

  let summary: string | null = null;
  if (!isDone && !isCancelled) {
    if (task.status !== 'open' && latestEntry) summary = plainSummary(latestEntry.content);
    else summary = plainSummary(task.description);
  }

  return (
    <article
      className={cn(
        'group rounded-md border bg-light-surface-container-lowest dark:bg-dark-surface-container p-gutter-md shadow-sm transition-[transform,box-shadow,border-color] duration-state-change',
        task.blocked
          ? 'border-status-blocked/70 dark:border-status-blocked/80'
          : 'border-light-outline-variant dark:border-dark-outline-variant',
        overlay
          ? 'shadow-lg rotate-1'
          : 'hover:shadow-md hover:-translate-y-0.5 focus-within:ring-2 focus-within:ring-ring',
      )}
    >
      <div className="flex items-center justify-between gap-gutter-sm mb-gutter-xs">
        <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums whitespace-nowrap shrink-0">
          {task.id}
        </span>
        <div className="flex items-center gap-gutter-xs">
          {task.blocked && <BlockedBadge />}
          {isDone ? (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded whitespace-nowrap shrink-0 bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container font-label text-label-sm">
              <Check className="w-3 h-3" aria-hidden="true" />
              {task.archivedAt ? '已归档' : '已验收'}
            </span>
          ) : isCancelled ? (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded whitespace-nowrap shrink-0 bg-light-surface-container-low dark:bg-dark-surface-container-high text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm">
              <XCircle className="w-3 h-3" aria-hidden="true" />
              已取消
            </span>
          ) : (
            <PriorityBadge priority={task.priority} />
          )}

          {!isCancelled && (
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                data-card-menu-btn
                aria-label={`${task.id} 更多操作`}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                onClick={(e) => {
                  e.stopPropagation();
                  setMenuOpen((v) => !v);
                }}
                className="w-8 h-8 inline-flex items-center justify-center rounded hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high text-light-on-surface-variant dark:text-dark-on-surface-variant cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
              </button>
              {menuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-1 w-44 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low shadow-lg py-1 z-30 text-body-sm"
                >
                  <div className="px-3 py-1 text-label-sm font-label text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    移动到…
                  </div>
                  {transitions.length === 0 && (
                    <div className="px-3 py-1.5 text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      当前无可用流转
                    </div>
                  )}
                  {transitions.map((target) => (
                    <button
                      key={target}
                      type="button"
                      role="menuitem"
                      onClick={(e) => {
                        e.stopPropagation();
                        setMenuOpen(false);
                        onMove(task.id, target);
                      }}
                      className="w-full text-left px-3 py-1.5 hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container cursor-pointer text-light-on-surface dark:text-dark-on-surface"
                    >
                      {moveLabel(task.status, target)}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <Link
        to={`/tasks/${task.id}`}
        state={{ from: location.pathname + location.search }}
        className="block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
        onClick={(e) => {
          if (overlay) e.preventDefault();
        }}
      >
        <h3
          className={cn(
            'font-title text-title-md text-light-on-surface dark:text-dark-on-surface mb-gutter-sm',
            !isDone && !isCancelled && 'group-hover:text-light-primary dark:group-hover:text-dark-primary',
          )}
        >
          {task.title}
        </h3>
        {(task.tags.length > 0 ||
          task.teamSizeTarget ||
          (task.dueDate && task.status !== 'open')) && (
          <div className="flex flex-wrap items-center gap-1 mb-gutter-sm">
            {task.tags.map((tag) => (
              <TagChip key={tag} tag={tag} />
            ))}
            {task.teamSizeTarget && !isDone && !isCancelled ? (
              <span className="px-2 py-0.5 rounded whitespace-nowrap shrink-0 bg-light-surface-container-low dark:bg-dark-surface-container-high text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm">
                目标 {task.teamSizeTarget} 人
              </span>
            ) : null}
            {task.dueDate && task.status !== 'open' ? (
              <span
                className={cn(
                  'px-2 py-0.5 rounded whitespace-nowrap shrink-0 font-label text-label-sm tabular-nums',
                  overdue
                    ? 'bg-light-error-container text-light-on-error-container dark:bg-dark-error-container dark:text-dark-on-error-container'
                    : 'bg-light-surface-container-low text-light-on-surface-variant dark:bg-dark-surface-container-high dark:text-dark-on-surface-variant',
                )}
              >
                {formatCompact(new Date(`${task.dueDate}T00:00:00`).toISOString())}{' '}
                {overdue ? '逾期' : '截止'}
              </span>
            ) : null}
          </div>
        )}
        {summary && (
          <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant line-clamp-2 mb-gutter-sm">
            {summary}
          </p>
        )}
        <div className="flex items-center justify-between gap-gutter-sm pt-gutter-xs border-t border-light-outline-variant dark:border-dark-outline-variant text-label-sm font-label text-light-on-surface-variant dark:text-dark-on-surface-variant">
          {task.status === 'open' ? (
            <>
              <span>待认领</span>
              {task.dueDate ? (
                <span className={cn('tabular-nums', overdue && 'text-status-blocked')}>
                  {formatCompact(new Date(`${task.dueDate}T00:00:00`).toISOString())}{' '}
                  {overdue ? '逾期' : '截止'}
                </span>
              ) : (
                <span className="tabular-nums">{formatRelative(task.updatedAt)}</span>
              )}
            </>
          ) : isDone || isCancelled ? (
            <>
              <span>{owner?.name ?? '未指派'}</span>
              <span className="tabular-nums">
                {isDone
                  ? `${formatCompact(task.updatedAt)} 完成`
                  : `${formatCompact(task.updatedAt)} 取消`}
              </span>
            </>
          ) : (
            <>
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <Avatar user={owner} size="xs" />
                <span className="truncate">
                  {owner?.name ?? '未指派'}
                  {task.members.length > 0 ? ` +${task.members.length} 成员` : ''}
                </span>
              </span>
              <span className="tabular-nums shrink-0">{formatRelative(task.updatedAt)}</span>
            </>
          )}
        </div>
      </Link>
    </article>
  );
}

export function TaskCard(props: TaskCardProps) {
  const transitions = allowedTransitions(props.user, props.task);
  const canDrag =
    !props.task.archivedAt &&
    (transitions.includes('in_progress') ||
      transitions.includes('in_review') ||
      transitions.includes('forming') ||
      transitions.includes('done'));
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: props.task.id,
    disabled: !canDrag,
    data: { task: props.task },
  });

  const style = transform
    ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` }
    : undefined;

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...listeners}
      {...attributes}
      aria-label={canDrag ? `${props.task.id}，可拖拽或使用菜单移动状态` : props.task.id}
      className={cn(canDrag && 'cursor-grab active:cursor-grabbing', isDragging && 'opacity-40')}
    >
      <TaskCardContent {...props} />
    </div>
  );
}

export function MoveChevron() {
  return <ChevronRight className="w-3 h-3" aria-hidden="true" />;
}
