import { Navigate, Route, Routes } from 'react-router-dom';
import { ForgotPasswordPage } from './features/auth/forgot-password-page';
import { LoginPage } from './features/auth/login-page';
import { ProtectedRoute } from './features/auth/protected-route';
import { RegisterPage } from './features/auth/register-page';
import { ResetPasswordPage } from './features/auth/reset-password-page';
import { InvitePage } from './features/trips/invite-page';
import { TripDetailPage } from './features/trips/trip-detail-page';
import { TripsPage } from './features/trips/trips-page';

export const App = () => (
  <Routes>
    <Route path="/login" element={<LoginPage />} />
    <Route path="/register" element={<RegisterPage />} />
    <Route path="/forgot-password" element={<ForgotPasswordPage />} />
    <Route path="/reset-password" element={<ResetPasswordPage />} />
    <Route path="/invite/:token" element={<InvitePage />} />

    <Route element={<ProtectedRoute />}>
      <Route path="/trips" element={<TripsPage />} />
      <Route path="/trips/:tripId" element={<TripDetailPage />} />
    </Route>

    <Route path="/" element={<Navigate to="/trips" replace />} />
    <Route path="*" element={<Navigate to="/trips" replace />} />
  </Routes>
);
