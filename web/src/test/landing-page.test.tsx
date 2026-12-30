import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AuthContext } from '../features/auth/auth-store';
import { LandingPage } from '../features/landing/landing-page';
import { PrivacyPage } from '../features/legal/privacy-page';
import { TermsPage } from '../features/legal/terms-page';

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
    expect(
      screen.getByRole('link', { name: 'Chính sách bảo mật' }),
    ).toHaveAttribute('href', '/privacy');
    expect(
      screen.getByRole('link', { name: 'Điều khoản sử dụng' }),
    ).toHaveAttribute('href', '/terms');
    expect(
      screen.getByRole('link', { name: 'vietdung281104@gmail.com' }),
    ).toHaveAttribute('href', 'mailto:vietdung281104@gmail.com');
  });

  it('renders legal privacy and terms pages with contact email and footer attribution', () => {
    const authValue = {
      user: null,
      isLoading: false,
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
    };

    const { unmount } = render(
      <AuthContext.Provider value={authValue}>
        <MemoryRouter initialEntries={['/privacy']}>
          <PrivacyPage />
        </MemoryRouter>
      </AuthContext.Provider>,
    );

    expect(
      screen.getByRole('heading', { level: 1, name: 'Chính sách bảo mật' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: '© OpenStreetMap' }),
    ).toHaveAttribute('href', 'https://www.openstreetmap.org/copyright');
    unmount();

    render(
      <AuthContext.Provider value={authValue}>
        <MemoryRouter initialEntries={['/terms']}>
          <TermsPage />
        </MemoryRouter>
      </AuthContext.Provider>,
    );

    expect(
      screen.getByRole('heading', { level: 1, name: 'Điều khoản sử dụng' }),
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole('link', { name: 'vietdung281104@gmail.com' }).length,
    ).toBeGreaterThanOrEqual(2);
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
