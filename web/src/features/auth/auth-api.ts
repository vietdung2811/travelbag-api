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

export const PASSWORD_MIN_LENGTH = 6;
export const PASSWORD_MAX_LENGTH = 72;

const BASIC_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const validateEmailInput = (email: string): string | null => {
  const trimmed = email.trim();
  if (!trimmed) {
    return 'Vui lòng nhập email.';
  }
  if (!BASIC_EMAIL_PATTERN.test(trimmed)) {
    return 'Địa chỉ email chưa đúng định dạng.';
  }
  return null;
};

export const validatePasswordInput = (password: string): string | null => {
  if (!password) {
    return 'Vui lòng nhập mật khẩu.';
  }
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `Mật khẩu phải có ít nhất ${PASSWORD_MIN_LENGTH} ký tự.`;
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    return `Mật khẩu không được vượt quá ${PASSWORD_MAX_LENGTH} ký tự.`;
  }
  return null;
};

export const validatePasswordPair = (
  password: string,
  confirmPassword: string,
): string | null => {
  const passwordError = validatePasswordInput(password);
  if (passwordError) {
    return passwordError;
  }
  if (!confirmPassword) {
    return 'Vui lòng nhập lại mật khẩu xác nhận.';
  }
  if (password !== confirmPassword) {
    return 'Mật khẩu xác nhận không khớp.';
  }
  return null;
};

export const isPasswordAuthError = (error: unknown): boolean => {
  if (!(error instanceof ApiClientError)) {
    return false;
  }
  if (
    error.code === 'INVALID_CREDENTIALS' ||
    error.code === 'INVALID_RESET_TOKEN'
  ) {
    return true;
  }
  if (error.code === 'VALIDATION_FAILED' && error.errors) {
    return Boolean(error.errors.password?.length || error.errors.newPassword?.length);
  }
  return false;
};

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
      if (
        error.errors?.password?.length ||
        error.errors?.newPassword?.length
      ) {
        return `Mật khẩu phải có từ ${PASSWORD_MIN_LENGTH} đến ${PASSWORD_MAX_LENGTH} ký tự.`;
      }
      if (error.errors?.email?.length) {
        return 'Địa chỉ email chưa đúng định dạng.';
      }
      return 'Thông tin chưa đúng định dạng. Vui lòng kiểm tra lại.';
    default:
      return error.message;
  }
};
