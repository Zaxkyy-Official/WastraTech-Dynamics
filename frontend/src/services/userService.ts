import apiClient from './apiClient';
import type { ApiSuccess, Pagination, User } from '../types/api';

export interface UserListFilters {
  page?: number;
  limit?: number;
  q?: string;
  role?: string;
  is_active?: string;
}

export interface CreateUserPayload {
  nama: string;
  email: string;
  role: 'owner' | 'cashier';
  password: string;
}

export interface UpdateUserPayload {
  nama?: string;
  role?: 'owner' | 'cashier';
}

export async function fetchUsers(filters: UserListFilters, signal?: AbortSignal) {
  const res = await apiClient.get<ApiSuccess<{ users: User[] }> & { meta: { pagination?: Pagination } }>(
    '/users',
    { params: filters, signal },
  );
  return {
    users: res.data?.data?.users ?? [],
    pagination: res.data?.meta?.pagination ?? { page: 1, limit: 50, total: 0, total_pages: 0 },
  };
}

export async function createUser(payload: CreateUserPayload) {
  const res = await apiClient.post<ApiSuccess<{ user: User }>>('/users', payload);
  return res.data?.data?.user ?? null;
}

export async function updateUser(id: string, payload: UpdateUserPayload) {
  const res = await apiClient.put<ApiSuccess<{ user: User }>>(`/users/${id}`, payload);
  return res.data?.data?.user ?? null;
}

export async function updateUserStatus(id: string, isActive: boolean) {
  const res = await apiClient.patch<ApiSuccess<{ user: User }>>(`/users/${id}/status`, {
    is_active: isActive,
  });
  return res.data?.data?.user ?? null;
}

export async function resetUserPassword(id: string, password: string) {
  const res = await apiClient.post<ApiSuccess<{ user: User }>>(`/users/${id}/reset-password`, {
    password,
  });
  return res.data?.data?.user ?? null;
}

export async function deleteUser(id: string) {
  const res = await apiClient.delete<ApiSuccess<{ deleted_id: string; nama: string; email: string }>>(
    `/users/${id}`,
  );
  return res.data?.data ?? null;
}
