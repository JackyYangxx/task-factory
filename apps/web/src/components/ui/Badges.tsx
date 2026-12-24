import type { ComponentType } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Circle,
  CircleDot,
  Eye,
  Globe,
  Minus,
  Radio,
  Terminal,
  Users,
  XCircle,
} from 'lucide-react';
import type {
  EntrySource,
  EntryType,
  Priority,
  TaskStatus,
  User,
} from '../../lib/types';
import {
  ENTRY_TYPE_LABEL,
  PRIORITY_LABEL,
  STATUS_LABEL,
} from '../../lib/types';
import { cn } from '../../lib/format';

export function Avatar({
  user,
  size = 'sm',
  className,
}: {
  user: Pick<User, 'name'> | null | undefined;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}) {
  const sizes = {
    xs: 'w-5 h-5 text-[12px]',
    sm: 'w-7 h-7 text-label-sm',
    md: 'w-9 h-9 text-label-lg',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center justify-center rounded-full shrink-0 bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label',
        sizes[size],
        className,
      )}
      aria-hidden="true"
    >
      {user?.name?.slice(0, 1) ?? '?'}
    </span>
  );
}

const STATUS_META: Record<
  TaskStatus,
  { dot: string; badge: string; icon: ComponentType<{ className?: string }> }
> = {
  open: {
    dot: 'bg-status-todo',
    badge:
      'bg-light-surface-container-low text-light-on-surface-variant dark:bg-dark-surface-container-high dark:text-dark-on-surface-variant',
    icon: Circle,
  },
  forming: {
    dot: 'bg-status-teaming',
    badge:
      'bg-light-secondary-container text-light-on-secondary-container dark:bg-dark-secondary-container dark:text-dark-on-secondary-container',
    icon: Users,
  },
  in_progress: {
    dot: 'bg-status-progress',
    badge:
      'bg-light-primary-container text-light-on-primary-container dark:bg-dark-primary-container dark:text-dark-on-primary-container',
    icon: CircleDot,
  },
  in_review: {
    dot: 'bg-status-review',
    badge:
      'bg-[#FEF3C7] text-[#92400E] dark:bg-[#78350F] dark:text-[#FDE68A]',
    icon: Eye,
  },
  done: {
    dot: 'bg-status-done',
    badge:
      'bg-light-primary-container text-light-on-primary-container dark:bg-dark-primary-container dark:text-dark-on-primary-container',
    icon: CheckCircle2,
  },
  cancelled: {
    dot: 'bg-light-outline',
    badge:
      'bg-light-surface-container-low text-light-on-surface-variant dark:bg-dark-surface-container-high dark:text-dark-on-surface-variant',
    icon: XCircle,
  },
};

export function statusDotClass(status: TaskStatus): string {
  return STATUS_META[status].dot;
}

export function StatusBadge({
  status,
  className,
}: {
  status: TaskStatus;
  className?: string;
}) {
  const meta = STATUS_META[status];
  const Icon = meta.icon;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 px-2 py-0.5 rounded-full whitespace-nowrap font-label text-label-sm',
        meta.badge,
        className,
      )}
    >
      <Icon className="w-3 h-3 shrink-0" />
      {STATUS_LABEL[status]}
    </span>
  );
}

const PRIORITY_META: Record<
  Priority,
  { className: string; icon: ComponentType<{ className?: string }> }
> = {
  high: {
    className:
      'bg-light-error-container text-light-on-error-container dark:bg-dark-error-container dark:text-dark-on-error-container',
    icon: ArrowUp,
  },
  medium: {
    className:
      'bg-light-surface-container-low text-light-on-surface dark:bg-dark-surface-container-high dark:text-dark-on-surface',
    icon: Minus,
  },
  low: {
    className:
      'bg-light-surface-container-low text-light-on-surface-variant dark:bg-dark-surface-container-high dark:text-dark-on-surface-variant',
    icon: ArrowDown,
  },
};

export function PriorityBadge({
  priority,
  verbose = false,
  className,
}: {
  priority: Priority;
  verbose?: boolean;
  className?: string;
}) {
  const meta = PRIORITY_META[priority];
  const Icon = meta.icon;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 px-1.5 py-0.5 rounded whitespace-nowrap shrink-0 font-label text-label-sm',
        meta.className,
        className,
      )}
    >
      <Icon className="w-3 h-3" aria-hidden="true" />
      {verbose ? `${PRIORITY_LABEL[priority]}优先级` : PRIORITY_LABEL[priority]}
    </span>
  );
}

export function TagChip({ tag }: { tag: string }) {
  return (
    <span className="px-2 py-0.5 rounded whitespace-nowrap shrink-0 bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container font-label text-label-sm">
      {tag}
    </span>
  );
}

export function BlockedBadge() {
  return (
    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded whitespace-nowrap shrink-0 bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container font-label text-label-sm">
      <AlertCircle className="w-3 h-3" aria-hidden="true" />
      阻塞
    </span>
  );
}

const SOURCE_META: Record<
  EntrySource,
  { label: string; icon: ComponentType<{ className?: string }>; className: string }
> = {
  web: {
    label: 'Web',
    icon: Globe,
    className:
      'bg-light-surface-container-low text-light-on-surface-variant dark:bg-dark-surface-container-high dark:text-dark-on-surface-variant',
  },
  cli: {
    label: 'CLI',
    icon: Terminal,
    className:
      'bg-light-surface-container-low text-light-on-surface-variant dark:bg-dark-surface-container-high dark:text-dark-on-surface-variant',
  },
  mcp: {
    label: 'MCP',
    icon: Radio,
    className:
      'bg-light-primary-container text-light-on-primary-container dark:bg-dark-primary-container dark:text-dark-on-primary-container',
  },
  api: {
    label: 'API',
    icon: Globe,
    className:
      'bg-light-surface-container-low text-light-on-surface-variant dark:bg-dark-surface-container-high dark:text-dark-on-surface-variant',
  },
  system: {
    label: 'System',
    icon: Circle,
    className:
      'bg-light-surface-container-low text-light-on-surface-variant dark:bg-dark-surface-container-high dark:text-dark-on-surface-variant',
  },
};

export function SourceBadge({ source }: { source: EntrySource }) {
  const meta = SOURCE_META[source];
  const Icon = meta.icon;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 px-1.5 py-0.5 rounded whitespace-nowrap shrink-0 font-label text-label-sm',
        meta.className,
      )}
    >
      <Icon className="w-3 h-3" aria-hidden="true" />
      {meta.label}
    </span>
  );
}

const TYPE_CLASS: Record<EntryType, string> = {
  progress:
    'bg-light-primary-container text-light-on-primary-container dark:bg-dark-primary-container dark:text-dark-on-primary-container',
  block:
    'bg-light-error-container text-light-on-error-container dark:bg-dark-error-container dark:text-dark-on-error-container',
  milestone:
    'bg-light-secondary-container text-light-on-secondary-container dark:bg-dark-secondary-container dark:text-dark-on-secondary-container',
  system:
    'bg-light-surface-container-low text-light-on-surface-variant dark:bg-dark-surface-container-high dark:text-dark-on-surface-variant',
};

export function TypeBadge({ type }: { type: EntryType }) {
  return (
    <span
      className={cn(
        'inline-flex items-center px-2 py-0.5 rounded-full whitespace-nowrap font-label text-label-sm',
        TYPE_CLASS[type],
      )}
    >
      {ENTRY_TYPE_LABEL[type]}
    </span>
  );
}
