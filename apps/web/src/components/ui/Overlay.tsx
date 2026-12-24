import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { cn } from '../../lib/format';

interface BaseProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
}

function useEscape(open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, onClose]);
}

export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  className,
}: BaseProps & { className?: string }) {
  useEscape(open, onClose);
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-sm flex items-center justify-center p-gutter-md"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
        className={cn(
          'tech-modal w-full max-h-[90vh] flex flex-col rounded-lg border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low shadow-xl',
          className ?? 'max-w-md',
        )}
      >
        <header className="shrink-0 flex items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md border-b border-light-outline-variant dark:border-dark-outline-variant">
          <h2
            id="modal-title"
            className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface"
          >
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭弹窗"
            className="w-[44px] h-[44px] -mr-2 inline-flex items-center justify-center rounded hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container cursor-pointer text-light-on-surface-variant dark:text-dark-on-surface-variant focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </header>
        <div className="flex-1 overflow-y-auto px-gutter-lg py-gutter-md">{children}</div>
        {footer && (
          <footer className="shrink-0 px-gutter-lg py-gutter-md border-t border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-end gap-gutter-sm">
            {footer}
          </footer>
        )}
      </div>
    </div>
  );
}

export function Drawer({
  open,
  onClose,
  title,
  children,
  footer,
}: BaseProps) {
  useEscape(open, onClose);
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex justify-end"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="drawer-title"
        className="w-full max-w-lg h-full flex flex-col bg-light-surface-container-lowest dark:bg-dark-surface-container-low shadow-xl border-l border-light-outline-variant dark:border-dark-outline-variant"
      >
        <header className="px-gutter-lg py-gutter-md border-b border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between">
          <h2
            id="drawer-title"
            className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface"
          >
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭抽屉"
            className="w-[44px] h-[44px] -mr-2 inline-flex items-center justify-center rounded hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </header>
        <div className="flex-1 overflow-y-auto">{children}</div>
        {footer && (
          <footer className="px-gutter-lg py-gutter-md border-t border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-end gap-gutter-sm">
            {footer}
          </footer>
        )}
      </aside>
    </div>
  );
}
