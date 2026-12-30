import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AuthContext } from '../features/auth/auth-store';
import { LandingPage } from '../features/landing/landing-page';

describe('LandingPage', () => {
  it('renders public Vietnamese SEO landing content with login and register CTAs for visitors', () => {
    render(
      <AuthContext.Provider
        value={{
          user: null,
          isLoading: false,
          login: vi.fn(),
          register: vi.fn(),
          logout: vi.fn(),
        }}
      >
        <MemoryRouter initialEntries={['/']}>
          <LandingPage />
        </MemoryRouter>
      </AuthContext.Provider>,
    );

    expect(
      screen.getByRole('heading', {
        level: 1,
        name: 'Lên lịch trình du lịch cho cả nhóm tại một nơi',
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Bắt đầu miễn phí' }),
    ).toHaveAttribute('href', '/register');
    expect(
      screen.getAllByRole('link', { name: 'Đăng nhập' })[0],
    ).toHaveAttribute('href', '/login');
    expect(screen.getByText('Đà Lạt 3 ngày cuối tuần')).toBeInTheDocument();
    expect(
      screen.getByText('TravelBag có miễn phí không?'),
    ).toBeInTheDocument();
  });

  it('shows direct trip workspace CTA when user is already authenticated', () => {
    render(
      <AuthContext.Provider
        value={{
          user: { id: 'u1', email: 'owner@travelbag.app' },
          isLoading: false,
          login: vi.fn(),
          register: vi.fn(),
          logout: vi.fn(),
        }}
      >
        <MemoryRouter initialEntries={['/']}>
          <LandingPage />
        </MemoryRouter>
      </AuthContext.Provider>,
    );

    expect(
      screen.getByRole('link', { name: 'Mở chuyến đi của bạn' }),
    ).toHaveAttribute('href', '/trips');
  });
});
