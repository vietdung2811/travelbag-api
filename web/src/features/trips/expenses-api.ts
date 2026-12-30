import { apiRequest } from '../../lib/api-client';
import type {
  CreateExpenseInput,
  CreateSettlementInput,
  ExpenseCategory,
  ExpenseSummaryResponse,
  TripExpense,
  TripExpensesResponse,
  TripSettlement,
  UpdateExpenseInput,
} from '../../types/api';

export const EXPENSE_CATEGORY_ORDER: ExpenseCategory[] = [
  'food',
  'transport',
  'lodging',
  'tickets',
  'shopping',
  'other',
];

export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  food: 'Ăn uống',
  transport: 'Di chuyển',
  lodging: 'Lưu trú',
  tickets: 'Vé & Hoạt động',
  shopping: 'Mua sắm',
  other: 'Khác',
};

export const fetchTripExpensesApi = (tripId: string) =>
  apiRequest<TripExpensesResponse>(
    `/v1/trips/${encodeURIComponent(tripId)}/expenses`,
  );

export const fetchExpenseSummaryApi = (tripId: string) =>
  apiRequest<ExpenseSummaryResponse>(
    `/v1/trips/${encodeURIComponent(tripId)}/expenses/summary`,
  );

export const createExpenseApi = (tripId: string, input: CreateExpenseInput) =>
  apiRequest<TripExpense>(`/v1/trips/${encodeURIComponent(tripId)}/expenses`, {
    method: 'POST',
    body: input,
  });

export const updateExpenseApi = (
  tripId: string,
  expenseId: string,
  input: UpdateExpenseInput,
) =>
  apiRequest<TripExpense>(
    `/v1/trips/${encodeURIComponent(tripId)}/expenses/${encodeURIComponent(expenseId)}`,
    {
      method: 'PATCH',
      body: input,
    },
  );

export const deleteExpenseApi = (tripId: string, expenseId: string) =>
  apiRequest<void>(
    `/v1/trips/${encodeURIComponent(tripId)}/expenses/${encodeURIComponent(expenseId)}`,
    {
      method: 'DELETE',
    },
  );

export const createSettlementApi = (
  tripId: string,
  input: CreateSettlementInput,
) =>
  apiRequest<TripSettlement>(
    `/v1/trips/${encodeURIComponent(tripId)}/settlements`,
    {
      method: 'POST',
      body: input,
    },
  );

export const deleteSettlementApi = (tripId: string, settlementId: string) =>
  apiRequest<void>(
    `/v1/trips/${encodeURIComponent(tripId)}/settlements/${encodeURIComponent(settlementId)}`,
    {
      method: 'DELETE',
    },
  );
