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
      <div className="flex min-h-screen items-center justify-center bg-[#F7F6F2] p-6 text-[#1A1917]">
        <div className="w-full max-w-md rounded-2xl border border-black/8 bg-white p-6">
          <div className="flex items-center gap-2 text-[#B91C1C]">
            <AlertCircle className="h-5 w-5 shrink-0" strokeWidth={1.7} />
            <h1 className="text-base font-semibold">Đã xảy ra lỗi giao diện</h1>
          </div>
          <p className="mt-2 text-sm text-[#57534E]">
            Sự cố đã được ghi nhận. Bạn có thể tải lại trang để tiếp tục lập kế
            hoạch chuyến đi mà không mất dữ liệu đã lưu.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-[#C2410C] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#9A3412]"
          >
            <RefreshCw className="h-4 w-4" strokeWidth={1.7} />
            <span>Tải lại trang</span>
          </button>
        </div>
      </div>
    );
  }
}
