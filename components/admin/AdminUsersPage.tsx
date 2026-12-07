import React, { useEffect, useState, useCallback } from "react";
import { Search, UserCheck, Ban, AlertTriangle, X, ShieldCheck, Trash2 } from "lucide-react";
import { fetchAdminUsers, updateAdminUser, deleteAdminUser } from "../../services/adminApi";
import type { AdminSessionUser, AdminUserRecord, PaginatedResponse } from "../../types/admin";
import { PaginationBar, StatusLabel } from "./AdminCharts";

interface AdminUsersPageProps {
  admin: AdminSessionUser;
}

const AdminUsersPage: React.FC<AdminUsersPageProps> = ({ admin }) => {
  const canWrite =
    admin.role === "super_admin" || admin.permissions.includes("users:write");

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [verifiedFilter, setVerifiedFilter] = useState("all");
  const [depositedFilter, setDepositedFilter] = useState("all");
  const [page, setPage] = useState(1);

  const [data, setData] = useState<PaginatedResponse<AdminUserRecord> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedUser, setSelectedUser] = useState<AdminUserRecord | null>(null);
  const [mutatingId, setMutatingId] = useState<number | null>(null);
  const [balanceDelta, setBalanceDelta] = useState("");
  const [bonusDelta, setBonusDelta] = useState("");
  const [markDeposited, setMarkDeposited] = useState(false);
  const [adjNote, setAdjNote] = useState("");
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchAdminUsers({
        search: search.trim(),
        status: statusFilter,
        verified: verifiedFilter,
        deposited: depositedFilter,
        page,
        pageSize: 12,
      });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load users.");
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, verifiedFilter, depositedFilter, page]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const handleUpdateUser = async (
    telegramId: number,
    updates: {
      account_status?: "active" | "suspended" | "flagged";
      phone_verified?: boolean;
      balance_adjustment?: number;
      bonus_adjustment?: number;
      mark_deposited?: boolean;
      adjustment_note?: string;
    },
  ) => {
    if (!canWrite) return;
    setMutatingId(telegramId);
    setActionMsg(null);
    setError(null);
    try {
      await updateAdminUser(telegramId, updates);
      await loadUsers();
      if (selectedUser?.telegram_id === telegramId) {
        setSelectedUser((prev) => {
          if (!prev) return null;
          const nextBal =
            updates.balance_adjustment !== undefined
              ? Math.max(0, Number((prev.balance + updates.balance_adjustment).toFixed(2)))
              : prev.balance;
          const nextBon =
            updates.bonus_adjustment !== undefined
              ? Math.max(0, Number((prev.bonus_balance + updates.bonus_adjustment).toFixed(2)))
              : prev.bonus_balance;
          return {
            ...prev,
            account_status: updates.account_status ?? prev.account_status,
            phone_verified: updates.phone_verified ?? prev.phone_verified,
            has_deposited:
              updates.mark_deposited !== undefined
                ? updates.mark_deposited
                : prev.has_deposited,
            balance: nextBal,
            bonus_balance: nextBon,
          };
        });
      }
      setActionMsg("Player account updated and synced.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update user.");
    } finally {
      setMutatingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
          Player Accounts
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Search users by username, phone, or 5-digit referral ID. Inspect bonus withdrawal progress (2 wins after deposit) and moderate accounts.
        </p>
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
            placeholder="Search username, +251 phone, or 5-digit ID..."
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
          <option value="suspended">Suspended</option>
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
      </div>

      {error && (
        <div className="bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-500/30 rounded-xl p-4 text-xs text-red-700 dark:text-red-300 font-medium">
          {error}
        </div>
      )}

      {/* Users Table Card */}
      <div className="bg-white dark:bg-[#0F1D32] rounded-2xl border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 overflow-hidden transition-colors">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1526] text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="py-3.5 px-5">User / 5-Digit ID</th>
                <th className="py-3.5 px-4">Phone Verification</th>
                <th className="py-3.5 px-4 text-right">Main / Bonus (ETB)</th>
                <th className="py-3.5 px-4 text-right">Wins After Deposit</th>
                <th className="py-3.5 px-4">Registered</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {loading && !data ? (
                [1, 2, 3, 4].map((row) => (
                  <tr key={row}>
                    <td colSpan={7} className="py-4 px-5">
                      <div className="h-5 bg-slate-100 dark:bg-slate-800 rounded animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : !data || data.items.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                    No players matched the selected filters.
                  </td>
                </tr>
              ) : (
                data.items.map((u) => (
                  <tr
                    key={u.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors"
                  >
                    <td className="py-3.5 px-5">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {u.username}
                      </div>
                      <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        ID: {u.referral_id}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                        {u.phone || "Not linked"}
                      </div>
                      <StatusLabel
                        tone={u.phone_verified ? "success" : "warning"}
                        label={u.phone_verified ? "Verified" : "Unverified"}
                      />
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {u.balance.toLocaleString()}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        +{u.bonus_balance.toLocaleString()} bonus
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {u.games_won_after_deposit} / 2
                      </span>
                      <div className="text-slate-500 dark:text-slate-400">
                        {u.has_deposited ? "Deposited" : "No deposit"}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {new Date(u.created_at).toLocaleDateString()}
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusLabel
                        tone={
                          u.account_status === "active"
                            ? "success"
                            : u.account_status === "flagged"
                              ? "warning"
                              : "danger"
                        }
                        label={u.account_status}
                      />
                    </td>
                    <td className="py-3.5 px-5 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedUser(u);
                          setBalanceDelta("");
                          setBonusDelta("");
                          setMarkDeposited(u.has_deposited);
                          setAdjNote("");
                          setActionMsg(null);
                          setConfirmDeleteId(null);
                        }}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0A1628] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))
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

      {/* User Detail Modal Drawer */}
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
                    Referral ID: {selectedUser.referral_id} · DB ID: {selectedUser.id}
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

              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Main Balance</div>
                  <div className="font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                    {selectedUser.balance.toLocaleString()} ETB
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Bonus Balance</div>
                  <div className="font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                    {selectedUser.bonus_balance.toLocaleString()} ETB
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
                  <div className="text-xs text-slate-500 dark:text-slate-400">Phone</div>
                  <div className="font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                    {selectedUser.phone || "N/A"}
                  </div>
                </div>
              </div>

              {canWrite ? (
                <div className="border-t border-slate-200 dark:border-slate-800 pt-5 space-y-5">
                  {actionMsg && (
                    <div className="bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-500/30 rounded-xl px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                      {actionMsg}
                    </div>
                  )}

                  {/* Wallet & Bonus Adjustment */}
                  <div className="space-y-3 bg-slate-50 dark:bg-[#0A1628] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                      Wallet & Bonus Adjustment
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                          Main Delta (+/- ETB)
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          value={balanceDelta}
                          onChange={(e) => setBalanceDelta(e.target.value)}
                          placeholder="+100 or -50"
                          className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-mono bg-white dark:bg-[#0F1D32] text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                          Bonus Delta (+/- ETB)
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          value={bonusDelta}
                          onChange={(e) => setBonusDelta(e.target.value)}
                          placeholder="+25"
                          className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-mono bg-white dark:bg-[#0F1D32] text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>
                    <input
                      type="text"
                      value={adjNote}
                      onChange={(e) => setAdjNote(e.target.value)}
                      placeholder="Adjustment reason (shown in audit & player ledger)"
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs bg-white dark:bg-[#0F1D32] text-slate-900 dark:text-white"
                    />
                    <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={markDeposited}
                        onChange={(e) => setMarkDeposited(e.target.checked)}
                      />
                      <span>Mark account as deposited (`has_deposited`)</span>
                    </label>
                    <button
                      type="button"
                      disabled={
                        mutatingId === selectedUser.telegram_id ||
                        (!balanceDelta.trim() &&
                          !bonusDelta.trim() &&
                          markDeposited === selectedUser.has_deposited)
                      }
                      onClick={async () => {
                        const balNum = balanceDelta.trim() ? Number(balanceDelta) : 0;
                        const bonNum = bonusDelta.trim() ? Number(bonusDelta) : 0;
                        if (Number.isNaN(balNum) || Number.isNaN(bonNum)) return;
                        await handleUpdateUser(selectedUser.telegram_id, {
                          balance_adjustment: balNum || undefined,
                          bonus_adjustment: bonNum || undefined,
                          mark_deposited: markDeposited,
                          adjustment_note: adjNote.trim() || undefined,
                        });
                        setBalanceDelta("");
                        setBonusDelta("");
                        setAdjNote("");
                      }}
                      className="w-full py-2 px-4 rounded-xl bg-[#0A1628] dark:bg-[#FACC15] text-white dark:text-[#0A1628] text-xs font-bold hover:bg-slate-800 dark:hover:bg-yellow-400 disabled:opacity-50 cursor-pointer"
                    >
                      Apply Balance Update
                    </button>
                  </div>

                  <div className="space-y-2">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Moderation & Verification Actions
                    </div>
                    <div className="grid grid-cols-1 gap-2">
                      <button
                        type="button"
                        disabled={mutatingId === selectedUser.telegram_id}
                        onClick={() =>
                          void handleUpdateUser(selectedUser.telegram_id, {
                            phone_verified: !selectedUser.phone_verified,
                          })
                        }
                        className="w-full py-2.5 px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                        {selectedUser.phone_verified
                          ? "Mark Phone Unverified"
                          : "Verify Player Phone"}
                      </button>

                      {selectedUser.account_status !== "active" && (
                        <button
                          type="button"
                          disabled={mutatingId === selectedUser.telegram_id}
                          onClick={() =>
                            void handleUpdateUser(selectedUser.telegram_id, {
                              account_status: "active",
                            })
                          }
                          className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 flex items-center justify-center gap-2 cursor-pointer"
                        >
                          <UserCheck className="w-4 h-4" />
                          Restore Active Status
                        </button>
                      )}

                      {selectedUser.account_status !== "flagged" && (
                        <button
                          type="button"
                          disabled={mutatingId === selectedUser.telegram_id}
                          onClick={() =>
                            void handleUpdateUser(selectedUser.telegram_id, {
                              account_status: "flagged",
                            })
                          }
                          className="w-full py-2.5 px-4 rounded-xl bg-amber-500 text-white text-xs font-semibold hover:bg-amber-600 flex items-center justify-center gap-2 cursor-pointer"
                        >
                          <AlertTriangle className="w-4 h-4" />
                          Flag Account for Review
                        </button>
                      )}

                      {selectedUser.account_status !== "suspended" && (
                        <button
                          type="button"
                          disabled={mutatingId === selectedUser.telegram_id}
                          onClick={() =>
                            void handleUpdateUser(selectedUser.telegram_id, {
                              account_status: "suspended",
                            })
                          }
                          className="w-full py-2.5 px-4 rounded-xl bg-red-600 text-white text-xs font-semibold hover:bg-red-700 flex items-center justify-center gap-2 cursor-pointer"
                        >
                          <Ban className="w-4 h-4" />
                          Suspend Account
                        </button>
                      )}

                      {admin.role === "super_admin" && (
                        <div className="pt-2 border-t border-slate-200 dark:border-slate-800 mt-1">
                          {confirmDeleteId === selectedUser.telegram_id ? (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={mutatingId === selectedUser.telegram_id}
                                onClick={async () => {
                                  setMutatingId(selectedUser.telegram_id);
                                  setError(null);
                                  try {
                                    await deleteAdminUser(selectedUser.telegram_id);
                                    setSelectedUser(null);
                                    setConfirmDeleteId(null);
                                    await loadUsers();
                                  } catch (err) {
                                    setError(
                                      err instanceof Error
                                        ? err.message
                                        : "Failed to delete user.",
                                    );
                                  } finally {
                                    setMutatingId(null);
                                  }
                                }}
                                className="flex-1 py-2 px-3 rounded-xl bg-red-700 text-white text-xs font-bold hover:bg-red-800"
                              >
                                Confirm Permanent Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="py-2 px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={mutatingId === selectedUser.telegram_id}
                              onClick={() => setConfirmDeleteId(selectedUser.telegram_id)}
                              className="w-full py-2 px-4 rounded-xl border border-red-200 dark:border-red-500/30 text-red-700 dark:text-red-400 text-xs font-semibold hover:bg-red-50 dark:hover:bg-red-500/10 flex items-center justify-center gap-2 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                              Delete Account Permanently
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="border-t border-slate-200 dark:border-slate-800 pt-4 text-xs text-slate-500 dark:text-slate-400">
                  Read-only role: you need <code className="font-mono">users:write</code> permission to modify account statuses.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminUsersPage;
