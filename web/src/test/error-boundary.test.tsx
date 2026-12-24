import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErrorBoundary } from '../components/error-boundary';
import * as sentry from '../lib/sentry';

const BrokenView = () => {
  throw new Error('Simulated render crash');
};

describe('ErrorBoundary', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('catches render errors, forwards to Sentry helper, and renders fallback recovery UI', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const captureSpy = vi
      .spyOn(sentry, 'captureFrontendException')
      .mockImplementation(() => undefined);

    render(
      <ErrorBoundary>
        <BrokenView />
      </ErrorBoundary>,
    );

    expect(screen.getByText('Đã xảy ra lỗi giao diện')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Tải lại trang' }),
    ).toBeInTheDocument();
    expect(captureSpy).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({ componentStack: expect.any(String) }),
    );
  });
});
