import { createContext, useContext } from 'react';

export type ToastVariant = 'error' | 'success' | 'info';

export type ToastOptions = {
  title?: string;
  durationMs?: number;
};

export type ToastItem = {
  id: string;
  variant: ToastVariant;
  title?: string;
  message: string;
  durationMs: number;
};

export type ToastApi = {
  show: (
    variant: ToastVariant,
    message: string,
    options?: ToastOptions,
  ) => string;
  error: (message: string, options?: ToastOptions) => string;
  success: (message: string, options?: ToastOptions) => string;
  info: (message: string, options?: ToastOptions) => string;
  dismiss: (id: string) => void;
  clear: () => void;
};

const noop = () => '';

const FALLBACK_TOAST_API: ToastApi = {
  show: noop,
  error: noop,
  success: noop,
  info: noop,
  dismiss: () => undefined,
  clear: () => undefined,
};

export const ToastContext = createContext<ToastApi>(FALLBACK_TOAST_API);

export const useToast = (): ToastApi => useContext(ToastContext);
