import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from './features/auth/protected-route';

const LandingPage = lazy(() =>
  import('./features/landing/landing-page').then((m) => ({
    default: m.LandingPage,
  })),
);
const PrivacyPage = lazy(() =>
  import('./features/legal/privacy-page').then((m) => ({
    default: m.PrivacyPage,
  })),
);
const TermsPage = lazy(() =>
  import('./features/legal/terms-page').then((m) => ({
    default: m.TermsPage,
  })),
);
const LoginPage = lazy(() =>
  import('./features/auth/login-page').then((m) => ({ default: m.LoginPage })),
);
const RegisterPage = lazy(() =>
  import('./features/auth/register-page').then((m) => ({
    default: m.RegisterPage,
  })),
);
const ForgotPasswordPage = lazy(() =>
  import('./features/auth/forgot-password-page').then((m) => ({
    default: m.ForgotPasswordPage,
  })),
);
const ResetPasswordPage = lazy(() =>
  import('./features/auth/reset-password-page').then((m) => ({
    default: m.ResetPasswordPage,
  })),
);
const InvitePage = lazy(() =>
  import('./features/trips/invite-page').then((m) => ({
    default: m.InvitePage,
  })),
);
const TripsPage = lazy(() =>
  import('./features/trips/trips-page').then((m) => ({ default: m.TripsPage })),
);
const TripDetailPage = lazy(() =>
  import('./features/trips/trip-detail-page').then((m) => ({
    default: m.TripDetailPage,
  })),
);
const ProfilePage = lazy(() =>
  import('./features/profile/profile-page').then((m) => ({
    default: m.ProfilePage,
  })),
);
const FriendsPage = lazy(() =>
  import('./features/friends/friends-page').then((m) => ({
    default: m.FriendsPage,
  })),
);

const RouteFallback = () => (
  <div className="flex min-h-dvh items-center justify-center bg-paper text-sm text-ink-secondary">
    Đang tải trang…
  </div>
);

export const App = () => (
  <Suspense fallback={<RouteFallback />}>
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/privacy" element={<PrivacyPage />} />
      <Route path="/terms" element={<TermsPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/invite/:token" element={<InvitePage />} />

      <Route element={<ProtectedRoute />}>
        <Route path="/trips" element={<TripsPage />} />
        <Route path="/trips/:tripId" element={<TripDetailPage />} />
        <Route path="/friends" element={<FriendsPage />} />
        <Route path="/profile" element={<ProfilePage />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  </Suspense>
);
