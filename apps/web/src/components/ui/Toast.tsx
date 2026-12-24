import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AlertCircle, CheckCircle2, Info } from 'lucide-react';

type ToastVariant = 'success' | 'error' | 'info';

interface ToastItem {
  id: number;
  message: string;
  variant: ToastVariant;
}

interface ToastContextValue {
  showToast: (message: string, variant?: ToastVariant) => void;
}

const ToastContext = createContext<ToastContextValue>({ showToast: () => {} });

export function useToast() {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const idRef = useRef(1);

  const showToast = useCallback((message: string, variant: ToastVariant = 'success') => {
    const id = idRef.current++;
    setToasts((prev) => [...prev.slice(-2), { id, message, variant }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  const value = useMemo(() => ({ showToast }), [showToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        className="fixed bottom-gutter-lg right-gutter-lg z-[100] flex flex-col gap-gutter-sm pointer-events-none"
        aria-live="polite"
        aria-atomic="true"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className="tech-toast pointer-events-auto flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest/95 dark:bg-dark-surface-container-high/95 shadow-lg text-body-sm text-light-on-surface dark:text-dark-on-surface max-w-sm animate-[toast-in_200ms_ease-out]"
          >
            {t.variant === 'success' && (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-status-done" aria-hidden="true" />
            )}
            {t.variant === 'error' && (
              <AlertCircle className="w-4 h-4 shrink-0 text-status-blocked" aria-hidden="true" />
            )}
            {t.variant === 'info' && (
              <Info className="w-4 h-4 shrink-0 text-brand-secondary" aria-hidden="true" />
            )}
            <span>{t.message}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
