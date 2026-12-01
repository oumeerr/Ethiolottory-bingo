import type {
  AdminAuditLogRecord,
  AdminDataMode,
  AdminGamesResponse,
  AdminOtpMonitoringResponse,
  AdminOverviewResponse,
  AdminReportResponse,
  AdminRole,
  AdminSessionUser,
  AdminSettingsResponse,
  AdminTransactionsResponse,
  AdminUserRecord,
  PaginatedResponse,
} from "../types/admin";

const ADMIN_TOKEN_STORAGE_KEY = "el_admin_bearer_token";

export class AdminApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export const getStoredAdminToken = (): string => {
  try {
    return sessionStorage.getItem(ADMIN_TOKEN_STORAGE_KEY) || "";
  } catch {
    return "";
  }
};

export const setStoredAdminToken = (token: string | null) => {
  try {
    if (token) {
      sessionStorage.setItem(ADMIN_TOKEN_STORAGE_KEY, token);
    } else {
      sessionStorage.removeItem(ADMIN_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors in restricted environments
  }
};

async function adminFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredAdminToken();
  const headers = new Headers(init.headers || {});
  if (!headers.has("Content-Type") && init.body) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const res = await fetch(url, {
    ...init,
    credentials: "include",
    headers,
  });

  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    if (res.status === 401) {
      setStoredAdminToken(null);
    }
    throw new AdminApiError(res.status, data.error || `Request failed (${res.status})`);
  }
  return data;
}

export async function getAdminAuthStatus(): Promise<{
  dataMode: AdminDataMode;
  supabaseConfigured: boolean;
  vonageConfigured: boolean;
}> {
  return adminFetch("/api/admin/auth/status");
}

export async function adminLoginWithCredentials(
  email: string,
  password: string,
): Promise<{ admin: AdminSessionUser; token: string; dataMode: AdminDataMode }> {
  const res = await adminFetch<{
    admin: AdminSessionUser;
    token: string;
    dataMode: AdminDataMode;
  }>("/api/admin/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  setStoredAdminToken(res.token);
  return res;
}

export async function adminLoginWithSupabaseToken(
  supabaseAccessToken: string,
): Promise<{ admin: AdminSessionUser; token: string; dataMode: AdminDataMode }> {
  const res = await adminFetch<{
    admin: AdminSessionUser;
    token: string;
    dataMode: AdminDataMode;
  }>("/api/admin/auth/login", {
    method: "POST",
    body: JSON.stringify({ supabaseAccessToken }),
  });
  setStoredAdminToken(res.token);
  return res;
}

export async function adminLogout(): Promise<void> {
  try {
    await adminFetch("/api/admin/auth/logout", { method: "POST" });
  } finally {
    setStoredAdminToken(null);
  }
}

export async function getAdminSession(): Promise<{
  admin: AdminSessionUser;
  dataMode: AdminDataMode;
}> {
  return adminFetch("/api/admin/auth/me");
}

export async function fetchAdminOverview(): Promise<AdminOverviewResponse> {
  return adminFetch("/api/admin/overview");
}

export async function fetchAdminUsers(params: {
  search?: string;
  status?: string;
  verified?: string;
  deposited?: string;
  page?: number;
  pageSize?: number;
}): Promise<PaginatedResponse<AdminUserRecord>> {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  if (params.status) qs.set("status", params.status);
  if (params.verified) qs.set("verified", params.verified);
  if (params.deposited) qs.set("deposited", params.deposited);
  if (params.page) qs.set("page", String(params.page));
  if (params.pageSize) qs.set("pageSize", String(params.pageSize));
  return adminFetch(`/api/admin/users?${qs.toString()}`);
}

export async function updateAdminUser(
  telegramId: number,
  payload: { account_status?: "active" | "suspended" | "flagged"; phone_verified?: boolean },
): Promise<{ success: boolean }> {
  return adminFetch(`/api/admin/users/${telegramId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function fetchAdminGames(params: {
  mode?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}): Promise<AdminGamesResponse> {
  const qs = new URLSearchParams();
  if (params.mode) qs.set("mode", params.mode);
  if (params.search) qs.set("search", params.search);
  if (params.page) qs.set("page", String(params.page));
  if (params.pageSize) qs.set("pageSize", String(params.pageSize));
  return adminFetch(`/api/admin/games?${qs.toString()}`);
}

export async function resetLobbyStakes(): Promise<{ success: boolean }> {
  return adminFetch("/api/admin/games/reset-stakes", { method: "POST" });
}

export async function fetchAdminOtpMonitoring(params: {
  status?: string;
  provider?: string;
  page?: number;
  pageSize?: number;
}): Promise<AdminOtpMonitoringResponse> {
  const qs = new URLSearchParams();
  if (params.status) qs.set("status", params.status);
  if (params.provider) qs.set("provider", params.provider);
  if (params.page) qs.set("page", String(params.page));
  if (params.pageSize) qs.set("pageSize", String(params.pageSize));
  return adminFetch(`/api/admin/otp-monitoring?${qs.toString()}`);
}

export async function fetchAdminTransactions(params: {
  type?: string;
  status?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}): Promise<AdminTransactionsResponse> {
  const qs = new URLSearchParams();
  if (params.type) qs.set("type", params.type);
  if (params.status) qs.set("status", params.status);
  if (params.search) qs.set("search", params.search);
  if (params.page) qs.set("page", String(params.page));
  if (params.pageSize) qs.set("pageSize", String(params.pageSize));
  return adminFetch(`/api/admin/transactions?${qs.toString()}`);
}

export async function reconcileAdminTransaction(
  txId: string,
  payload: { status: "completed" | "failed" | "pending"; note?: string; creditUserOnConfirm?: boolean },
): Promise<{ success: boolean }> {
  return adminFetch(`/api/admin/transactions/${encodeURIComponent(txId)}/reconcile`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function reviewAdminPaymentProof(
  proofId: string,
  status: "approved" | "rejected",
): Promise<{ success: boolean }> {
  return adminFetch(`/api/admin/payment-proofs/${encodeURIComponent(proofId)}`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });
}

export async function fetchAdminReport(params: {
  type: "financial" | "users" | "games" | "otp";
  dateFrom: string;
  dateTo: string;
}): Promise<AdminReportResponse> {
  const qs = new URLSearchParams({
    type: params.type,
    dateFrom: params.dateFrom,
    dateTo: params.dateTo,
  });
  return adminFetch(`/api/admin/reports?${qs.toString()}`);
}

export async function fetchAdminSettings(): Promise<AdminSettingsResponse> {
  return adminFetch("/api/admin/settings");
}

export async function createAdminMember(payload: {
  email: string;
  full_name: string;
  role: AdminRole;
}): Promise<{ success: boolean }> {
  return adminFetch("/api/admin/settings/admins", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateAdminMember(
  id: string,
  payload: { role?: AdminRole; is_active?: boolean },
): Promise<{ success: boolean }> {
  return adminFetch(`/api/admin/settings/admins/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function fetchAdminAuditLogs(params: {
  search?: string;
  action?: string;
  page?: number;
  pageSize?: number;
}): Promise<PaginatedResponse<AdminAuditLogRecord>> {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  if (params.action) qs.set("action", params.action);
  if (params.page) qs.set("page", String(params.page));
  if (params.pageSize) qs.set("pageSize", String(params.pageSize));
  return adminFetch(`/api/admin/audit-logs?${qs.toString()}`);
}
