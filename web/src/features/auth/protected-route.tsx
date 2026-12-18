import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from './auth-store';

export const ProtectedRoute = () => {
  const { user, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F6F2] text-sm text-[#57534E]">
        Đang khôi phục phiên đăng nhập
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  return <Outlet />;
};
