import { AlertCircle, RefreshCw } from 'lucide-react';
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { captureFrontendException } from '../lib/sentry';

type Props = {
  children: ReactNode;
};

type State = {
  hasError: boolean;
};

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    captureFrontendException(error, { componentStack: info.componentStack });
  }

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="flex min-h-dvh items-center justify-center bg-paper p-6 text-ink">
        <div className="tb-card w-full max-w-md rounded-2xl p-6">
          <div className="flex items-center gap-2 text-danger">
            <AlertCircle
              className="size-5 shrink-0"
              strokeWidth={1.75}
              absoluteStrokeWidth
              aria-hidden="true"
            />
            <h1 className="text-base leading-[1.3] font-semibold text-balance">
              Đã xảy ra lỗi giao diện
            </h1>
          </div>
          <p className="mt-2 max-w-[60ch] text-sm leading-normal text-pretty text-ink-secondary">
            Sự cố đã được ghi nhận. Bạn có thể tải lại trang để tiếp tục lập kế
            hoạch chuyến đi mà không mất dữ liệu đã lưu.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-accent py-2 ps-3.5 pe-4 text-sm font-medium text-white transition-colors hover:bg-accent-hover"
          >
            <RefreshCw
              className="size-4 shrink-0"
              strokeWidth={1.75}
              absoluteStrokeWidth
              aria-hidden="true"
            />
            <span>Tải lại trang</span>
          </button>
        </div>
      </div>
    );
  }
}
