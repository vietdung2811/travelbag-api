import { ApiClientError, apiRequest } from '../../lib/api-client';
import type { AuthResponse } from '../../types/api';

export const loginApi = (email: string, password: string) =>
  apiRequest<AuthResponse>('/v1/auth/login', {
    method: 'POST',
    body: { email, password },
    skipAuth: true,
    skipRefresh: true,
  });

export const registerApi = (email: string, password: string) =>
  apiRequest<AuthResponse>('/v1/auth/register', {
    method: 'POST',
    body: { email, password },
    skipAuth: true,
    skipRefresh: true,
  });

export const logoutApi = () =>
  apiRequest<void>('/v1/auth/logout', {
    method: 'POST',
    skipRefresh: true,
  });

export const forgotPasswordApi = (email: string) =>
  apiRequest<{ accepted: boolean }>('/v1/auth/forgot-password', {
    method: 'POST',
    body: { email },
    skipAuth: true,
    skipRefresh: true,
  });

export const resetPasswordApi = (token: string, newPassword: string) =>
  apiRequest<{ updated: boolean }>('/v1/auth/reset-password', {
    method: 'POST',
    body: { token, newPassword },
    skipAuth: true,
    skipRefresh: true,
  });

export const authErrorMessage = (error: unknown): string => {
  if (!(error instanceof ApiClientError)) {
    return 'Không thể kết nối tới máy chủ. Vui lòng thử lại.';
  }

  switch (error.code) {
    case 'INVALID_CREDENTIALS':
      return 'Email hoặc mật khẩu chưa đúng.';
    case 'EMAIL_ALREADY_EXISTS':
      return 'Email này đã có tài khoản. Hãy đăng nhập hoặc đặt lại mật khẩu.';
    case 'INVALID_RESET_TOKEN':
      return 'Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.';
    case 'AUTH_RATE_LIMITED':
    case 'RATE_LIMITED':
      return 'Thao tác quá nhiều lần. Vui lòng thử lại sau ít phút.';
    case 'VALIDATION_FAILED':
      return 'Thông tin chưa đúng định dạng. Vui lòng kiểm tra lại.';
    default:
      return error.message;
  }
};
