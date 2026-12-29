import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  ToastContext,
  type ToastApi,
  type ToastItem,
  type ToastOptions,
  type ToastVariant,
} from './toast-store';

const DEFAULT_DURATION_MS = 4_500;
const MAX_VISIBLE_TOASTS = 4;

const createToastId = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `toast-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const VARIANT_STYLES: Record<
  ToastVariant,
  { container: string; icon: string; title: string }
> = {
  error: {
    container: 'border-danger/25 bg-danger-soft text-danger shadow-md',
    icon: 'text-danger',
    title: 'text-danger',
  },
  success: {
    container: 'border-success/25 bg-success-soft text-success shadow-md',
    icon: 'text-success',
    title: 'text-success',
  },
  info: {
    container: 'tb-popover text-ink',
    icon: 'text-accent',
    title: 'text-ink',
  },
};

const ToastIcon = ({ variant }: { variant: ToastVariant }) => {
  const className = `mt-0.5 size-4 shrink-0 ${VARIANT_STYLES[variant].icon}`;
  if (variant === 'error') {
    return (
      <AlertCircle className={className} strokeWidth={1.7} aria-hidden="true" />
    );
  }
  if (variant === 'success') {
    return (
      <CheckCircle2
        className={className}
        strokeWidth={1.7}
        aria-hidden="true"
      />
    );
  }
  return <Info className={className} strokeWidth={1.7} aria-hidden="true" />;
};

export const ToastProvider = ({ children }: { children: ReactNode }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<string, number>>(new Map());

  const dismiss = useCallback((id: string) => {
    const timer = timersRef.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((current) => current.filter((item) => item.id !== id));
  }, []);

  const clear = useCallback(() => {
    for (const timer of timersRef.current.values()) {
      window.clearTimeout(timer);
    }
    timersRef.current.clear();
    setToasts([]);
  }, []);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timer of timers.values()) {
        window.clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  const show = useCallback(
    (
      variant: ToastVariant,
      message: string,
      options?: ToastOptions,
    ): string => {
      const id = createToastId();
      const durationMs = options?.durationMs ?? DEFAULT_DURATION_MS;
      const entry: ToastItem = {
        id,
        variant,
        title: options?.title,
        message,
        durationMs,
      };

      setToasts((current) => {
        const next = [entry, ...current];
        if (next.length <= MAX_VISIBLE_TOASTS) {
          return next;
        }
        const overflow = next.slice(MAX_VISIBLE_TOASTS);
        for (const removed of overflow) {
          const timer = timersRef.current.get(removed.id);
          if (timer !== undefined) {
            window.clearTimeout(timer);
            timersRef.current.delete(removed.id);
          }
        }
        return next.slice(0, MAX_VISIBLE_TOASTS);
      });

      if (durationMs > 0) {
        const timer = window.setTimeout(() => {
          dismiss(id);
        }, durationMs);
        timersRef.current.set(id, timer);
      }

      return id;
    },
    [dismiss],
  );

  const api = useMemo<ToastApi>(
    () => ({
      show,
      error: (message, options) => show('error', message, options),
      success: (message, options) => show('success', message, options),
      info: (message, options) => show('info', message, options),
      dismiss,
      clear,
    }),
    [clear, dismiss, show],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        aria-label="Thông báo"
        style={{
          top: 'max(1rem, env(safe-area-inset-top))',
          right: 'max(1rem, env(safe-area-inset-right))',
        }}
        className="pointer-events-none fixed z-50 flex w-full max-w-sm flex-col gap-2.5 px-4 sm:px-0"
      >
        {toasts.map((item) => {
          const style = VARIANT_STYLES[item.variant];
          return (
            <div
              key={item.id}
              role="status"
              aria-live={item.variant === 'error' ? 'assertive' : 'polite'}
              data-testid="toast-item"
              data-toast-variant={item.variant}
              className={`pointer-events-auto flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-sm backdrop-blur-xs ${style.container}`}
            >
              <ToastIcon variant={item.variant} />
              <div className="min-w-0 flex-1 space-y-0.5">
                {item.title ? (
                  <p className={`text-xs font-semibold ${style.title}`}>
                    {item.title}
                  </p>
                ) : null}
                <p className="text-sm leading-normal text-pretty break-words">
                  {item.message}
                </p>
              </div>
              <button
                type="button"
                onClick={() => dismiss(item.id)}
                aria-label="Đóng thông báo"
                className="-me-1 shrink-0 rounded-md p-1 opacity-70 transition-opacity hover:opacity-100"
              >
                <X
                  className="size-3.5 shrink-0"
                  strokeWidth={1.75}
                  absoluteStrokeWidth
                  aria-hidden="true"
                />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
};
