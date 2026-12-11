import React, { useEffect, useState, useCallback, useMemo } from "react";
import {
  Search,
  UserCheck,
  Ban,
  X,
  Trash2,
  Wallet,
  Plus,
  Minus,
  Check,
  TrendingUp,
  TrendingDown,
  Info,
  Eraser,
  ShieldCheck,
  ShieldAlert,
} from "lucide-react";
import {
  fetchAdminUsers,
  updateAdminUser,
  setAdminUserVerification,
  deleteAdminUser,
  clearAdminHistory,
} from "../../services/adminApi";
import type { AdminSessionUser, AdminUserRecord, PaginatedResponse } from "../../types/admin";
import { PaginationBar, StatusLabel } from "./AdminCharts";

interface AdminUsersPageProps {
  admin: AdminSessionUser;
}

const AdminUsersPage: React.FC<AdminUsersPageProps> = ({ admin }) => {
  const canWrite =
    admin.role === "super_admin" || admin.role === "admin" || admin.permissions.includes("users:write");

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [verifiedFilter, setVerifiedFilter] = useState("all");
  const [depositedFilter, setDepositedFilter] = useState("all");
  const [page, setPage] = useState(1);

  const [data, setData] = useState<PaginatedResponse<AdminUserRecord> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [mutatingId, setMutatingId] = useState<number | null>(null);

  // Inspect Drawer User
  const [selectedUser, setSelectedUser] = useState<AdminUserRecord | null>(null);

  // Dedicated Balance Edit Modal State
  const [balanceModalUser, setBalanceModalUser] = useState<AdminUserRecord | null>(null);
  const [balanceMode, setBalanceMode] = useState<"delta" | "set">("delta");
  const [deltaSign, setDeltaSign] = useState<1 | -1>(1);
  const [deltaAmount, setDeltaAmount] = useState<string>("");
  const [setAmount, setSetAmount] = useState<string>("");
  const [adjustBonus, setAdjustBonus] = useState<boolean>(false);
  const [bonusMode, setBonusMode] = useState<"delta" | "set">("delta");
  const [bonusDeltaSign, setBonusDeltaSign] = useState<1 | -1>(1);
  const [bonusDeltaAmount, setBonusDeltaAmount] = useState<string>("");
  const [bonusSetAmount, setBonusSetAmount] = useState<string>("");
  const [markDeposited, setMarkDeposited] = useState<boolean>(false);
  const [markVerified, setMarkVerified] = useState<boolean>(false);
  const [adjNote, setAdjNote] = useState<string>("");
  const [balanceModalSubmitting, setBalanceModalSubmitting] = useState<boolean>(false);

  // Ban Confirmation Modal State
  const [banModalUser, setBanModalUser] = useState<AdminUserRecord | null>(null);
  const [banReason, setBanReason] = useState<string>("");

  // Delete Confirmation Modal State
  const [deleteModalUser, setDeleteModalUser] = useState<AdminUserRecord | null>(null);

  // Clear Player History Modal State
  const [clearHistoryUser, setClearHistoryUser] = useState<AdminUserRecord | null>(null);
  const [clearTypesDeposit, setClearTypesDeposit] = useState(true);
  const [clearTypesWithdrawal, setClearTypesWithdrawal] = useState(true);
  const [clearTypesTransfer, setClearTypesTransfer] = useState(true);
  const [clearGameHist, setClearGameHist] = useState(true);
  const [clearProofs, setClearProofs] = useState(true);
  const [clearUserHistorySubmitting, setClearUserHistorySubmitting] = useState(false);

  const [sortBy, setSortBy] = useState("created_at");
  const [sortOrder, setSortOrder] = useState("desc");

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchAdminUsers({
        search: search.trim(),
        status: statusFilter,
        verified: verifiedFilter,
        deposited: depositedFilter,
        sortBy,
        sortOrder,
        page,
        pageSize: 12,
      });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load users.");
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, verifiedFilter, depositedFilter, sortBy, sortOrder, page]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  // Open Balance Edit Modal with presets initialized
  const openBalanceModal = (u: AdminUserRecord) => {
    setBalanceModalUser(u);
    setBalanceMode("delta");
    setDeltaSign(1);
    setDeltaAmount("");
    setSetAmount(String(u.balance));
    setAdjustBonus(false);
    setBonusMode("delta");
    setBonusDeltaSign(1);
    setBonusDeltaAmount("");
    setBonusSetAmount(String(u.bonus_balance));
    setMarkDeposited(u.has_deposited);
    setMarkVerified(u.phone_verified);
    setAdjNote("");
    setError(null);
    setActionMsg(null);
  };

  // Calculations for live preview in Balance Modal
  const balancePreview = useMemo(() => {
    if (!balanceModalUser) return null;
    const current = balanceModalUser.balance;

    if (balanceMode === "delta") {
      const parsedAmt = Number(deltaAmount);
      const amt = Number.isFinite(parsedAmt) && parsedAmt > 0 ? parsedAmt : 0;
      const delta = Number((deltaSign * amt).toFixed(2));
      const next = Math.max(0, Number((current + delta).toFixed(2)));
      return {
        current,
        delta,
        next,
        isAdd: delta >= 0,
        hasChanged: delta !== 0,
        text: `${current.toLocaleString()} ETB ${delta >= 0 ? "+" : "-"} ${Math.abs(delta).toLocaleString()} ETB = ${next.toLocaleString()} ETB`,
      };
    } else {
      const parsedTarget = Number(setAmount);
      const next = Number.isFinite(parsedTarget) ? Math.max(0, Number(parsedTarget.toFixed(2))) : current;
      const delta = Number((next - current).toFixed(2));
      return {
        current,
        delta,
        next,
        isAdd: delta >= 0,
        hasChanged: delta !== 0,
        text: `Current: ${current.toLocaleString()} ETB → Target: ${next.toLocaleString()} ETB (${delta >= 0 ? "+" : ""}${delta.toLocaleString()} ETB)`,
      };
    }
  }, [balanceModalUser, balanceMode, deltaSign, deltaAmount, setAmount]);

  const bonusPreview = useMemo(() => {
    if (!balanceModalUser || !adjustBonus) return null;
    const current = balanceModalUser.bonus_balance;

    if (bonusMode === "delta") {
      const parsedAmt = Number(bonusDeltaAmount);
      const amt = Number.isFinite(parsedAmt) && parsedAmt > 0 ? parsedAmt : 0;
      const delta = Number((bonusDeltaSign * amt).toFixed(2));
      const next = Math.max(0, Number((current + delta).toFixed(2)));
      return {
        current,
        delta,
        next,
        hasChanged: delta !== 0,
        text: `${current.toLocaleString()} ETB ${delta >= 0 ? "+" : "-"} ${Math.abs(delta).toLocaleString()} ETB = ${next.toLocaleString()} ETB`,
      };
    } else {
      const parsedTarget = Number(bonusSetAmount);
      const next = Number.isFinite(parsedTarget) ? Math.max(0, Number(parsedTarget.toFixed(2))) : current;
      const delta = Number((next - current).toFixed(2));
      return {
        current,
        delta,
        next,
        hasChanged: delta !== 0,
        text: `Current: ${current.toLocaleString()} ETB → Target: ${next.toLocaleString()} ETB (${delta >= 0 ? "+" : ""}${delta.toLocaleString()} ETB)`,
      };
    }
  }, [balanceModalUser, adjustBonus, bonusMode, bonusDeltaSign, bonusDeltaAmount, bonusSetAmount]);

  const handleApplyBalance = async () => {
    if (!balanceModalUser || !canWrite || !balancePreview) return;
    setBalanceModalSubmitting(true);
    setError(null);
    setActionMsg(null);

    try {
      const payload: Parameters<typeof updateAdminUser>[1] = {
        mark_deposited: markDeposited,
        phone_verified: markVerified,
        adjustment_note: adjNote.trim() || undefined,
      };

      if (balanceMode === "delta") {
        if (balancePreview.delta !== 0) {
          payload.balance_adjustment = balancePreview.delta;
        }
      } else {
        payload.balance_set = balancePreview.next;
      }

      if (adjustBonus && bonusPreview) {
        if (bonusMode === "delta") {
          if (bonusPreview.delta !== 0) {
            payload.bonus_adjustment = bonusPreview.delta;
          }
        } else {
          payload.bonus_set = bonusPreview.next;
        }
      }

      const res = await updateAdminUser(balanceModalUser.telegram_id, payload);
      await loadUsers();

      const finalBal = res.newBalance !== undefined ? res.newBalance : balancePreview.next;
      const finalBon = res.newBonusBalance !== undefined ? res.newBonusBalance : (bonusPreview ? bonusPreview.next : balanceModalUser.bonus_balance);

      // If user drawer is open, keep in sync
      if (selectedUser?.telegram_id === balanceModalUser.telegram_id) {
        setSelectedUser((prev) =>
          prev
            ? {
                ...prev,
                balance: finalBal,
                bonus_balance: finalBon,
                has_deposited: markDeposited,
                phone_verified: markVerified,
              }
            : null,
        );
      }

      setActionMsg(
        `Balance for ${balanceModalUser.username} (ID: ${balanceModalUser.referral_id}) updated to ${finalBal.toLocaleString()} ETB and synced to webapp.`,
      );
      setBalanceModalUser(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update player balance.");
    } finally {
      setBalanceModalSubmitting(false);
    }
  };

  const handleToggleVerification = async (
    targetUser: AdminUserRecord,
    nextVerified: boolean,
  ) => {
    if (!canWrite) return;
    setMutatingId(targetUser.telegram_id);
    setError(null);
    setActionMsg(null);
    try {
      await setAdminUserVerification(targetUser.telegram_id, nextVerified);
      await loadUsers();
      if (selectedUser?.telegram_id === targetUser.telegram_id) {
        setSelectedUser((prev) =>
          prev ? { ...prev, phone_verified: nextVerified } : null,
        );
      }
      setActionMsg(
        `Player ${targetUser.username} (ID: ${targetUser.referral_id}) is now ${nextVerified ? "Verified" : "Unverified"}.`,
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to update verification status.",
      );
    } finally {
      setMutatingId(null);
    }
  };

  const handleUpdateStatus = async (
    targetUser: AdminUserRecord,
    newStatus: "active" | "suspended" | "flagged",
    note?: string,
  ) => {
    if (!canWrite) return;
    setMutatingId(targetUser.telegram_id);
    setError(null);
    setActionMsg(null);
    try {
      await updateAdminUser(targetUser.telegram_id, {
        account_status: newStatus,
        adjustment_note: note || undefined,
      });
      await loadUsers();
      if (selectedUser?.telegram_id === targetUser.telegram_id) {
        setSelectedUser((prev) => (prev ? { ...prev, account_status: newStatus } : null));
      }
      setBanModalUser(null);
      setBanReason("");
      setActionMsg(
        newStatus === "suspended"
          ? `Player ${targetUser.username} (ID: ${targetUser.referral_id}) has been banned and locked out.`
          : `Player ${targetUser.username} (ID: ${targetUser.referral_id}) status set to ${newStatus}.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to change account status.");
    } finally {
      setMutatingId(null);
    }
  };

  const handleClearUserHistory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clearHistoryUser || !canWrite) return;
    setClearUserHistorySubmitting(true);
    setError(null);
    setActionMsg(null);

    const types: string[] = [];
    if (clearTypesDeposit) types.push("deposit");
    if (clearTypesWithdrawal) types.push("withdrawal", "withdraw");
    if (clearTypesTransfer) types.push("transfer");

    try {
      const res = await clearAdminHistory({
        userId: clearHistoryUser.telegram_id,
        types: types.length > 0 ? types : undefined,
        clearAllTransactions: clearTypesDeposit && clearTypesWithdrawal && clearTypesTransfer,
        clearGameHistory: clearGameHist,
        clearPaymentProofs: clearProofs,
      });

      setActionMsg(
        `Cleared history for ${clearHistoryUser.username} (ID: ${clearHistoryUser.referral_id}): ${res.clearedTxCount || 0} transactions, ${res.clearedGameCount || 0} games, ${res.clearedProofCount || 0} proofs.`,
      );
      setClearHistoryUser(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to clear player history.");
    } finally {
      setClearUserHistorySubmitting(false);
    }
  };

  const handleDeleteUser = async (targetUser: AdminUserRecord) => {
    if (!canWrite) return;
    setMutatingId(targetUser.telegram_id);
    setError(null);
    setActionMsg(null);
    try {
      await deleteAdminUser(targetUser.telegram_id);
      if (selectedUser?.telegram_id === targetUser.telegram_id) {
        setSelectedUser(null);
      }
      setDeleteModalUser(null);
      await loadUsers();
      setActionMsg(
        `Player ${targetUser.username} (ID: ${targetUser.referral_id}) was permanently deleted from the webapp.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete player account.");
    } finally {
      setMutatingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
            Player Accounts & Direct Balance Control
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Instantly adjust player balances (adds & deducts sync live to webapp, hidden from player history), ban, unban, or delete accounts.
          </p>
        </div>

        {actionMsg && (
          <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-xl px-4 py-2 text-xs font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            <span>{actionMsg}</span>
          </div>
        )}
      </div>

      {/* Filters Card */}
      <div className="bg-white dark:bg-[#0F1D32] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 text-slate-900 dark:text-slate-100 flex flex-wrap items-center gap-3 transition-colors">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search username, phone, or 5-digit ID..."
            className="w-full h-10 pl-10 pr-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0A1628] text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-slate-900 dark:focus:border-yellow-400"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-[#0A1628]"
        >
          <option value="all">All Statuses</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended (Banned)</option>
          <option value="flagged">Flagged</option>
        </select>

        <select
          value={verifiedFilter}
          onChange={(e) => {
            setVerifiedFilter(e.target.value);
            setPage(1);
          }}
          className="h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-[#0A1628]"
        >
          <option value="all">Phone: All</option>
          <option value="verified">Phone Verified</option>
          <option value="unverified">Unverified</option>
        </select>

        <select
          value={depositedFilter}
          onChange={(e) => {
            setDepositedFilter(e.target.value);
            setPage(1);
          }}
          className="h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-[#0A1628]"
        >
          <option value="all">Deposits: All</option>
          <option value="yes">Deposited</option>
          <option value="no">Bonus Only</option>
        </select>

        <select
          value={sortBy}
          onChange={(e) => {
            setSortBy(e.target.value);
            setPage(1);
          }}
          className="h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-[#0A1628]"
        >
          <option value="created_at">Sort: Newest</option>
          <option value="total_deposit">Sort: Highest Deposit Amount</option>
          <option value="balance">Sort: Highest Total Balance</option>
          <option value="games_won">Sort: Most Won Games</option>
          <option value="referrals_count">Sort: Most Referrals</option>
        </select>

        <select
          value={sortOrder}
          onChange={(e) => {
            setSortOrder(e.target.value);
            setPage(1);
          }}
          className="h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-[#0A1628]"
        >
          <option value="desc">Descending</option>
          <option value="asc">Ascending</option>
        </select>
      </div>

      {error && (
        <div className="bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-500/30 rounded-xl p-4 text-xs text-red-700 dark:text-red-300 font-medium flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="text-red-500 hover:text-red-700">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Users Table Card */}
      <div className="bg-white dark:bg-[#0F1D32] rounded-2xl border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 overflow-hidden transition-colors shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1526] text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="py-3.5 px-5">User / 5-Digit ID</th>
                <th className="py-3.5 px-4">Phone</th>
                <th className="py-3.5 px-4 text-right">Main Balance</th>
                <th className="py-3.5 px-4 text-right">Bonus Balance</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {loading && !data ? (
                [1, 2, 3, 4].map((row) => (
                  <tr key={row}>
                    <td colSpan={6} className="py-4 px-5">
                      <div className="h-6 bg-slate-100 dark:bg-slate-800 rounded-lg animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : !data || data.items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                    No players found matching your criteria.
                  </td>
                </tr>
              ) : (
                data.items.map((u) => {
                  const isSuspended = u.account_status === "suspended";
                  const isMutatingThis = mutatingId === u.telegram_id;

                  return (
                    <tr
                      key={u.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      {/* User Info */}
                      <td className="py-3.5 px-5">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-full bg-slate-100 dark:bg-[#0A1628] border border-slate-200 dark:border-slate-700 flex items-center justify-center font-bold text-xs text-slate-700 dark:text-yellow-400 shrink-0">
                            {u.username.charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
                              <span>{u.username}</span>
                              {u.has_deposited && (
                                <span
                                  className="px-1.5 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30"
                                  title="Deposited player"
                                >
                                  Deposited
                                </span>
                              )}
                            </div>
                            <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                              ID: <span className="font-bold text-slate-700 dark:text-slate-300">{u.referral_id}</span>
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Phone */}
                      <td className="py-3.5 px-4">
                        <div className="font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                          {u.phone || "Not linked"}
                        </div>
                        <StatusLabel
                          tone={u.phone_verified ? "success" : "warning"}
                          label={u.phone_verified ? "Verified" : "Unverified"}
                        />
                      </td>

                      {/* Main Balance */}
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                        <div className="font-black text-slate-900 dark:text-white text-base">
                          {u.balance.toLocaleString()} <span className="text-[10px] font-normal text-slate-500">ETB</span>
                        </div>
                      </td>

                      {/* Bonus Balance */}
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                        <div className="font-semibold text-amber-600 dark:text-amber-400 text-sm">
                          {u.bonus_balance.toLocaleString()} <span className="text-[10px] font-normal text-slate-500">ETB</span>
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">
                          {u.games_won_after_deposit}/2 wins
                        </div>
                      </td>

                      {/* Status */}
                      <td className="py-3.5 px-4">
                        <StatusLabel
                          tone={
                            u.account_status === "active"
                              ? "success"
                              : u.account_status === "flagged"
                                ? "warning"
                                : "danger"
                          }
                          label={isSuspended ? "Banned" : u.account_status}
                        />
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-5 text-right">
                        <div className="flex items-center justify-end gap-1.5 flex-wrap">
                          {/* 💰 Direct Balance Button */}
                          <button
                            type="button"
                            disabled={!canWrite || isMutatingThis}
                            onClick={() => openBalanceModal(u)}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                            title="Edit Player Balance (Add, Deduct, Set, Sync)"
                          >
                            <Wallet className="w-3.5 h-3.5" />
                            <span>Balance</span>
                          </button>

                          {/* 🛡️ Verify / Unverify Toggle Button */}
                          {u.phone_verified ? (
                            <button
                              type="button"
                              disabled={!canWrite || isMutatingThis}
                              onClick={() => void handleToggleVerification(u, false)}
                              className="px-2 py-1.5 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/30 text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                              title="Mark player as unverified"
                            >
                              <ShieldAlert className="w-3.5 h-3.5" />
                              <span>Unverify</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={!canWrite || isMutatingThis}
                              onClick={() => void handleToggleVerification(u, true)}
                              className="px-2 py-1.5 rounded-lg bg-sky-500/10 hover:bg-sky-500/20 text-sky-700 dark:text-sky-300 border border-sky-500/30 text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                              title="Verify player account"
                            >
                              <ShieldCheck className="w-3.5 h-3.5" />
                              <span>Verify</span>
                            </button>
                          )}

                          {/* 🚫 Ban / Unban Toggle Button */}
                          {isSuspended ? (
                            <button
                              type="button"
                              disabled={!canWrite || isMutatingThis}
                              onClick={() => void handleUpdateStatus(u, "active")}
                              className="px-2 py-1.5 rounded-lg bg-emerald-600/10 hover:bg-emerald-600/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                              title="Unban player"
                            >
                              <UserCheck className="w-3.5 h-3.5" />
                              <span>Unban</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={!canWrite || isMutatingThis}
                              onClick={() => {
                                setBanModalUser(u);
                                setBanReason("");
                              }}
                              className="px-2 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 border border-rose-500/30 text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                              title="Ban player from webapp"
                            >
                              <Ban className="w-3.5 h-3.5" />
                              <span>Ban</span>
                            </button>
                          )}

                          {/* 🔍 Inspect Drawer Button */}
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedUser(u);
                              setAdjNote("");
                            }}
                            className="px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0A1628] text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                            title="View Full Profile Details"
                          >
                            Inspect
                          </button>

                          {/* 🗑️ Delete Button */}
                          {canWrite && (
                            <button
                              type="button"
                              disabled={isMutatingThis}
                              onClick={() => setDeleteModalUser(u)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors cursor-pointer disabled:opacity-50"
                              title="Permanently Delete Player"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {data && (
          <PaginationBar
            page={data.page}
            totalPages={data.totalPages}
            total={data.total}
            pageSize={data.pageSize}
            onPageChange={setPage}
          />
        )}
      </div>

      {/* =========================================================================
          DEDICATED "EDIT PLAYER BALANCE" MODAL (Add, Deduct, Set & Sync)
          ========================================================================= */}
      {balanceModalUser && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => !balanceModalSubmitting && setBalanceModalUser(null)}
        >
          <div
            className="w-full max-w-lg bg-white dark:bg-[#0F1D32] text-slate-900 dark:text-slate-100 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl p-6 space-y-5 transition-colors my-8"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                  <Wallet className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                    Edit Player Balance
                  </h3>
                  <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2 mt-0.5">
                    <span>{balanceModalUser.username}</span>
                    <span>•</span>
                    <span className="font-mono font-bold text-slate-700 dark:text-slate-300">
                      ID: {balanceModalUser.referral_id}
                    </span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={balanceModalSubmitting}
                onClick={() => setBalanceModalUser(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100 dark:hover:text-white dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Current Balance Cards */}
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0A1628] border border-slate-200 dark:border-slate-800">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Current Main Balance
                </div>
                <div className="text-xl font-black font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                  {balanceModalUser.balance.toLocaleString()} <span className="text-xs font-normal text-slate-500">ETB</span>
                </div>
              </div>
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0A1628] border border-slate-200 dark:border-slate-800">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Current Bonus Balance
                </div>
                <div className="text-xl font-black font-mono tabular-nums text-amber-600 dark:text-amber-400 mt-1">
                  {balanceModalUser.bonus_balance.toLocaleString()} <span className="text-xs font-normal text-slate-500">ETB</span>
                </div>
              </div>
            </div>

            {/* Mode Switcher: Add/Deduct (Delta) vs Direct Set */}
            <div className="space-y-3">
              <div className="flex rounded-xl bg-slate-100 dark:bg-[#0A1628] p-1 border border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setBalanceMode("delta")}
                  className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all ${
                    balanceMode === "delta"
                      ? "bg-white dark:bg-[#0F1D32] text-slate-900 dark:text-white shadow-xs"
                      : "text-slate-500 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  +/- Add or Deduct (Delta)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBalanceMode("set");
                    setSetAmount(String(balanceModalUser.balance));
                  }}
                  className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all ${
                    balanceMode === "set"
                      ? "bg-white dark:bg-[#0F1D32] text-slate-900 dark:text-white shadow-xs"
                      : "text-slate-500 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  Direct Set Balance
                </button>
              </div>

              {/* MODE 1: Add or Deduct (+ / - Delta) */}
              {balanceMode === "delta" ? (
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setDeltaSign(1)}
                      className={`flex-1 py-2 rounded-xl text-xs font-bold border flex items-center justify-center gap-1.5 transition-colors ${
                        deltaSign === 1
                          ? "bg-emerald-500 text-white border-emerald-600 shadow-xs"
                          : "bg-white dark:bg-[#0A1628] text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700"
                      }`}
                    >
                      <Plus className="w-4 h-4" />
                      Add to Balance
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeltaSign(-1)}
                      className={`flex-1 py-2 rounded-xl text-xs font-bold border flex items-center justify-center gap-1.5 transition-colors ${
                        deltaSign === -1
                          ? "bg-rose-500 text-white border-rose-600 shadow-xs"
                          : "bg-white dark:bg-[#0A1628] text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700"
                      }`}
                    >
                      <Minus className="w-4 h-4" />
                      Deduct from Balance
                    </button>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Amount to {deltaSign === 1 ? "Add" : "Deduct"} (ETB)
                    </label>
                    <div className="relative">
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={deltaAmount}
                        onChange={(e) => setDeltaAmount(e.target.value)}
                        placeholder="e.g. 100 or 400"
                        className="w-full h-11 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0A1628] text-slate-900 dark:text-white font-mono text-base font-bold focus:outline-none focus:border-emerald-500"
                      />
                      <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                        ETB
                      </span>
                    </div>
                  </div>

                  {/* Preset Quick Chips */}
                  <div>
                    <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1.5">
                      Quick Presets:
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {deltaSign === 1 ? (
                        [50, 100, 200, 500, 1000].map((amt) => (
                          <button
                            key={amt}
                            type="button"
                            onClick={() => setDeltaAmount(String(amt))}
                            className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-mono font-bold hover:bg-emerald-100 dark:hover:bg-emerald-900/50"
                          >
                            +{amt}
                          </button>
                        ))
                      ) : (
                        [50, 100, 200, 400, 500].map((amt) => (
                          <button
                            key={amt}
                            type="button"
                            onClick={() => setDeltaAmount(String(amt))}
                            className="px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-mono font-bold hover:bg-rose-100 dark:hover:bg-rose-900/50"
                          >
                            -{amt}
                          </button>
                        ))
                      )}
                      <button
                        type="button"
                        onClick={() => setDeltaAmount("")}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        Clear
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                /* MODE 2: Direct Set (Exact Target Balance) */
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Set New Total Main Balance (ETB)
                    </label>
                    <div className="relative">
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={setAmount}
                        onChange={(e) => setSetAmount(e.target.value)}
                        placeholder="e.g. 600 or 100"
                        className="w-full h-11 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0A1628] text-slate-900 dark:text-white font-mono text-base font-bold focus:outline-none focus:border-emerald-500"
                      />
                      <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                        ETB
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {[0, 50, 100, 250, 500, 1000].map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setSetAmount(String(amt))}
                        className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0A1628] text-xs font-mono font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        Set {amt}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* LIVE CALCULATION RESULT CARD */}
              {balancePreview && (
                <div
                  className={`p-4 rounded-2xl border transition-all ${
                    balancePreview.delta > 0
                      ? "bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800"
                      : balancePreview.delta < 0
                        ? "bg-rose-50/70 dark:bg-rose-950/30 border-rose-300 dark:border-rose-800"
                        : "bg-slate-50 dark:bg-[#0A1628] border-slate-200 dark:border-slate-800"
                  }`}
                >
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center justify-between">
                    <span>Live Balance Calculation</span>
                    {balancePreview.delta > 0 ? (
                      <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-bold">
                        <TrendingUp className="w-3.5 h-3.5" /> +{balancePreview.delta} ETB
                      </span>
                    ) : balancePreview.delta < 0 ? (
                      <span className="flex items-center gap-1 text-rose-600 dark:text-rose-400 font-bold">
                        <TrendingDown className="w-3.5 h-3.5" /> {balancePreview.delta} ETB
                      </span>
                    ) : (
                      <span className="text-slate-400">No change</span>
                    )}
                  </div>
                  <div className="mt-2 text-sm font-mono font-bold text-slate-900 dark:text-white">
                    {balancePreview.text}
                  </div>
                  <div className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                    New Player Balance after sync:{" "}
                    <span className="font-extrabold text-slate-900 dark:text-white font-mono">
                      {balancePreview.next.toLocaleString()} ETB
                    </span>
                  </div>
                </div>
              )}

              {/* Optional Bonus Balance Adjustment Toggle */}
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => setAdjustBonus(!adjustBonus)}
                  className="text-xs font-semibold text-amber-600 dark:text-amber-400 hover:underline flex items-center gap-1"
                >
                  <span>{adjustBonus ? "− Hide Bonus Adjustment" : "+ Also Adjust Bonus Balance"}</span>
                </button>

                {adjustBonus && (
                  <div className="mt-2.5 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 space-y-2.5">
                    <div className="text-xs font-bold text-amber-700 dark:text-amber-300">
                      Bonus Balance Adjustment
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setBonusDeltaSign(1)}
                        className={`px-3 py-1 rounded-lg text-xs font-bold ${
                          bonusDeltaSign === 1
                            ? "bg-amber-500 text-slate-900 font-bold"
                            : "bg-white dark:bg-[#0A1628] text-slate-600 dark:text-slate-300 border border-slate-300 dark:border-slate-700"
                        }`}
                      >
                        + Add Bonus
                      </button>
                      <button
                        type="button"
                        onClick={() => setBonusDeltaSign(-1)}
                        className={`px-3 py-1 rounded-lg text-xs font-bold ${
                          bonusDeltaSign === -1
                            ? "bg-rose-500 text-white font-bold"
                            : "bg-white dark:bg-[#0A1628] text-slate-600 dark:text-slate-300 border border-slate-300 dark:border-slate-700"
                        }`}
                      >
                        - Deduct Bonus
                      </button>
                    </div>
                    <input
                      type="number"
                      step="0.01"
                      value={bonusDeltaAmount}
                      onChange={(e) => setBonusDeltaAmount(e.target.value)}
                      placeholder="Bonus amount (e.g. 50)"
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F1D32] text-xs font-mono"
                    />
                    {bonusPreview && (
                      <div className="text-xs font-mono text-amber-700 dark:text-amber-300">
                        {bonusPreview.text}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Adjustment Reason & Deposit Flag */}
              <div className="space-y-2 pt-1">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Internal Admin Reason (Logged in Admin Audit)
                  </label>
                  <input
                    type="text"
                    value={adjNote}
                    onChange={(e) => setAdjNote(e.target.value)}
                    placeholder="e.g. Direct admin adjustment, compensation, manual correction"
                    className="w-full h-9 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0A1628] text-xs text-slate-900 dark:text-white"
                  />
                </div>

                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={markDeposited}
                    onChange={(e) => setMarkDeposited(e.target.checked)}
                    className="rounded border-slate-400 text-emerald-600"
                  />
                  <span>Mark player account as deposited (<code className="text-[10px] font-mono">has_deposited: true</code>)</span>
                </label>

                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={markVerified}
                    onChange={(e) => setMarkVerified(e.target.checked)}
                    className="rounded border-slate-400 text-sky-600"
                  />
                  <span>Mark player account as verified (<code className="text-[10px] font-mono">phone_verified: true</code>)</span>
                </label>
              </div>

              {/* Notice Banner */}
              <div className="p-3 rounded-xl bg-slate-100 dark:bg-[#0A1628] border border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-400 flex items-start gap-2">
                <Info className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                <span>
                  <strong>Instant Webapp Sync:</strong> The player's webapp balance will update immediately without player pending/permission. As requested, this admin adjustment will <strong>not</strong> appear on the player's wallet history—it is visible only on the Admin Dashboard.
                </span>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                disabled={balanceModalSubmitting}
                onClick={() => setBalanceModalUser(null)}
                className="flex-1 py-2.5 px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  balanceModalSubmitting ||
                  (!balancePreview?.hasChanged &&
                    !bonusPreview?.hasChanged &&
                    markDeposited === balanceModalUser.has_deposited &&
                    markVerified === balanceModalUser.phone_verified)
                }
                onClick={handleApplyBalance}
                className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-50 cursor-pointer shadow-sm"
              >
                {balanceModalSubmitting ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>Syncing...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4" />
                    <span>Apply & Sync Webapp</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          BAN CONFIRMATION MODAL
          ========================================================================= */}
      {banModalUser && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setBanModalUser(null)}
        >
          <div
            className="w-full max-w-md bg-white dark:bg-[#0F1D32] text-slate-900 dark:text-slate-100 rounded-3xl border border-rose-200 dark:border-rose-900 shadow-2xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-500">
                <Ban className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Ban Player from Webapp
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Player: {banModalUser.username} (ID: {banModalUser.referral_id})
                </p>
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Banning will set this account status to <strong>Suspended</strong>. The player will be immediately locked out of the bingo webapp with a ban notice.
            </p>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Ban Reason / Note (Optional)
              </label>
              <input
                type="text"
                value={banReason}
                onChange={(e) => setBanReason(e.target.value)}
                placeholder="e.g. Terms violation, multiple accounts, suspected fraud"
                className="w-full h-9 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0A1628] text-xs text-slate-900 dark:text-white"
              />
            </div>

            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setBanModalUser(null)}
                className="flex-1 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={mutatingId === banModalUser.telegram_id}
                onClick={() => void handleUpdateStatus(banModalUser, "suspended", banReason)}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Ban className="w-3.5 h-3.5" />
                <span>Confirm Ban</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          DELETE USER PERMANENTLY MODAL
          ========================================================================= */}
      {deleteModalUser && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setDeleteModalUser(null)}
        >
          <div
            className="w-full max-w-md bg-white dark:bg-[#0F1D32] text-slate-900 dark:text-slate-100 rounded-3xl border border-red-300 dark:border-red-900 shadow-2xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-red-500/15 border border-red-500/30 flex items-center justify-center text-red-500">
                <Trash2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-red-600 dark:text-red-400">
                  Permanently Delete Player
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Player: {deleteModalUser.username} (ID: {deleteModalUser.referral_id})
                </p>
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Are you sure you want to permanently delete player <strong>{deleteModalUser.username}</strong> (5-digit ID: <strong>{deleteModalUser.referral_id}</strong>)?
              This will erase their profile, active stakes, payment proofs, and immediately log them out of the webapp. <strong>This action cannot be undone.</strong>
            </p>

            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDeleteModalUser(null)}
                className="flex-1 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={mutatingId === deleteModalUser.telegram_id}
                onClick={() => void handleDeleteUser(deleteModalUser)}
                className="flex-1 py-2.5 rounded-xl bg-red-700 hover:bg-red-800 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Permanently</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          INSPECT DRAWER (FULL USER DETAILS & QUICK ACTIONS)
          ========================================================================= */}
      {selectedUser && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-end"
          onClick={() => setSelectedUser(null)}
        >
          <div
            className="w-full max-w-md h-full bg-white dark:bg-[#0F1D32] text-slate-900 dark:text-slate-100 border-l border-slate-200 dark:border-slate-800 p-6 overflow-y-auto shadow-2xl flex flex-col justify-between transition-colors"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-6">
              <div className="flex items-start justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
                <div>
                  <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                    {selectedUser.username}
                  </h3>
                  <p className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                    Referral ID: {selectedUser.referral_id} · Telegram ID: {selectedUser.telegram_id}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedUser(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100 dark:hover:text-white dark:hover:bg-slate-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Balances Card with Edit Button */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0A1628] border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Wallet Balances
                  </span>
                  {canWrite && (
                    <button
                      type="button"
                      onClick={() => openBalanceModal(selectedUser)}
                      className="px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-bold flex items-center gap-1 border border-emerald-500/20 hover:bg-emerald-500/20"
                    >
                      <Wallet className="w-3 h-3" />
                      Edit Balance
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">Main Balance</div>
                    <div className="text-lg font-black font-mono text-slate-900 dark:text-white">
                      {selectedUser.balance.toLocaleString()} ETB
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">Bonus Balance</div>
                    <div className="text-lg font-black font-mono text-amber-600 dark:text-amber-400">
                      {selectedUser.bonus_balance.toLocaleString()} ETB
                    </div>
                  </div>
                </div>
              </div>

              {/* Profile Details Grid */}
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Account Status</div>
                  <div className="mt-1">
                    <StatusLabel
                      tone={
                        selectedUser.account_status === "active"
                          ? "success"
                          : selectedUser.account_status === "flagged"
                            ? "warning"
                            : "danger"
                      }
                      label={selectedUser.account_status}
                    />
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Phone & Verification</div>
                  <div className="font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                    {selectedUser.phone || "Not linked"}
                  </div>
                  <div className="mt-1">
                    <StatusLabel
                      tone={selectedUser.phone_verified ? "success" : "warning"}
                      label={selectedUser.phone_verified ? "Verified" : "Unverified"}
                    />
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Games Played / Won</div>
                  <div className="font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                    {selectedUser.games_played} / {selectedUser.games_won}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Bonus Withdrawal Rule</div>
                  <div className="font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                    {selectedUser.has_deposited ? "Deposited" : "No Deposit"} ·{" "}
                    {selectedUser.games_won_after_deposit}/2 wins
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Referrals Invited</div>
                  <div className="font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                    {selectedUser.referrals_count} users
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Registered Date</div>
                  <div className="font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                    {new Date(selectedUser.created_at).toLocaleDateString()}
                  </div>
                </div>
              </div>

              {canWrite && (
                <div className="border-t border-slate-200 dark:border-slate-800 pt-5 space-y-3">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Quick Actions
                  </div>

                  <div className="grid grid-cols-1 gap-2">
                    {/* Direct Balance Modal Trigger */}
                    <button
                      type="button"
                      onClick={() => openBalanceModal(selectedUser)}
                      className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer shadow-xs"
                    >
                      <Wallet className="w-4 h-4" />
                      Direct Edit Player Balance (+/- ETB or Set)
                    </button>

                    {/* Verify / Unverify Toggle */}
                    {selectedUser.phone_verified ? (
                      <button
                        type="button"
                        disabled={mutatingId === selectedUser.telegram_id}
                        onClick={() => void handleToggleVerification(selectedUser, false)}
                        className="w-full py-2.5 px-4 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 border border-amber-500/30 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                      >
                        <ShieldAlert className="w-4 h-4" />
                        Unverify Player Account
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={mutatingId === selectedUser.telegram_id}
                        onClick={() => void handleToggleVerification(selectedUser, true)}
                        className="w-full py-2.5 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                      >
                        <ShieldCheck className="w-4 h-4" />
                        Verify Player Account
                      </button>
                    )}

                    {/* Ban / Unban Toggle */}
                    {selectedUser.account_status === "suspended" ? (
                      <button
                        type="button"
                        disabled={mutatingId === selectedUser.telegram_id}
                        onClick={() => void handleUpdateStatus(selectedUser, "active")}
                        className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <UserCheck className="w-4 h-4" />
                        Unban Player (Restore Active Status)
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={mutatingId === selectedUser.telegram_id}
                        onClick={() => {
                          setBanModalUser(selectedUser);
                          setBanReason("");
                        }}
                        className="w-full py-2.5 px-4 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Ban className="w-4 h-4" />
                        Ban Player from Webapp
                      </button>
                    )}

                    {/* Clear Player History Button */}
                    <button
                      type="button"
                      disabled={mutatingId === selectedUser.telegram_id}
                      onClick={() => setClearHistoryUser(selectedUser)}
                      className="w-full py-2 px-4 rounded-xl border border-rose-300 dark:border-rose-500/30 text-rose-700 dark:text-rose-400 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-500/10 flex items-center justify-center gap-2 cursor-pointer mt-1"
                    >
                      <Eraser className="w-4 h-4" />
                      Clear This Player's History
                    </button>

                    {/* Delete Player */}
                    <button
                      type="button"
                      disabled={mutatingId === selectedUser.telegram_id}
                      onClick={() => setDeleteModalUser(selectedUser)}
                      className="w-full py-2 px-4 rounded-xl border border-red-300 dark:border-red-500/30 text-red-600 dark:text-red-400 text-xs font-semibold hover:bg-red-50 dark:hover:bg-red-500/10 flex items-center justify-center gap-2 cursor-pointer mt-1"
                    >
                      <Trash2 className="w-4 h-4" />
                      Permanently Delete Player
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Clear Specific Player History Modal */}
      {clearHistoryUser && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => !clearUserHistorySubmitting && setClearHistoryUser(null)}
        >
          <div
            className="w-full max-w-md bg-white dark:bg-[#0F1D32] text-slate-900 dark:text-slate-100 rounded-3xl border border-rose-300 dark:border-rose-900 shadow-2xl p-6 space-y-4 my-8"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-500">
                  <Eraser className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Clear Player History
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Player: {clearHistoryUser.username} (ID: {clearHistoryUser.referral_id})
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={clearUserHistorySubmitting}
                onClick={() => setClearHistoryUser(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleClearUserHistory} className="space-y-3">
              <div className="text-xs font-bold text-slate-600 dark:text-slate-400">
                Select Records to Clear:
              </div>

              <div className="space-y-2 text-xs">
                <label className="flex items-center gap-2 p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0A1628] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={clearTypesDeposit}
                    onChange={(e) => setClearTypesDeposit(e.target.checked)}
                    className="rounded text-rose-600"
                  />
                  <span>Deposit History (Telebirr / CBE deposits)</span>
                </label>

                <label className="flex items-center gap-2 p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0A1628] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={clearTypesWithdrawal}
                    onChange={(e) => setClearTypesWithdrawal(e.target.checked)}
                    className="rounded text-rose-600"
                  />
                  <span>Withdrawal History (Payout requests)</span>
                </label>

                <label className="flex items-center gap-2 p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0A1628] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={clearTypesTransfer}
                    onChange={(e) => setClearTypesTransfer(e.target.checked)}
                    className="rounded text-rose-600"
                  />
                  <span>Transfer History (Peer transfers)</span>
                </label>

                <label className="flex items-center gap-2 p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0A1628] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={clearGameHist}
                    onChange={(e) => setClearGameHist(e.target.checked)}
                    className="rounded text-rose-600"
                  />
                  <span>Game History (Bingo rounds won)</span>
                </label>

                <label className="flex items-center gap-2 p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0A1628] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={clearProofs}
                    onChange={(e) => setClearProofs(e.target.checked)}
                    className="rounded text-rose-600"
                  />
                  <span>Payment Proofs (Receipt slips)</span>
                </label>
              </div>

              <div className="p-3 rounded-xl bg-slate-100 dark:bg-[#0A1628] text-[11px] text-slate-600 dark:text-slate-300">
                <strong>No Player Notice:</strong> The player webapp will not receive any notification or message about cleared records—their history tabs will simply show clean and empty.
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  disabled={clearUserHistorySubmitting}
                  onClick={() => setClearHistoryUser(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    clearUserHistorySubmitting ||
                    (!clearTypesDeposit &&
                      !clearTypesWithdrawal &&
                      !clearTypesTransfer &&
                      !clearGameHist &&
                      !clearProofs)
                  }
                  className="px-4 py-2 rounded-xl bg-red-700 hover:bg-red-800 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  {clearUserHistorySubmitting ? (
                    <>
                      <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      <span>Clearing...</span>
                    </>
                  ) : (
                    <>
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Clear Player History</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminUsersPage;
