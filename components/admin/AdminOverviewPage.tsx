import React, { useCallback, useEffect, useState } from "react";
import {
  RefreshCw,
  AlertCircle,
  Users,
  Gamepad2,
  Wallet,
  ShieldCheck,
  ShieldAlert,
  ArrowDownCircle,
  ArrowUpCircle,
  Check,
  X,
} from "lucide-react";
import {
  fetchAdminOverview,
  reconcileAdminTransaction,
  setAdminUserVerification,
} from "../../services/adminApi";
import type {
  AdminOverviewResponse,
  AdminPageId,
  AdminTransactionRecord,
} from "../../types/admin";
import { AdminBarChart, StatusLabel } from "./AdminCharts";

interface AdminOverviewPageProps {
  onNavigate: (page: AdminPageId) => void;
  canReconcile?: boolean;
  canVerifyUsers?: boolean;
}

const AdminOverviewPage: React.FC<AdminOverviewPageProps> = ({
  onNavigate,
  canReconcile = false,
  canVerifyUsers,
}) => {
  const allowVerify = canVerifyUsers ?? canReconcile;
  const [data, setData] = useState<AdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [approvalBanner, setApprovalBanner] = useState<string | null>(null);
  const [busyTxId, setBusyTxId] = useState<string | null>(null);
  const [verifyingUserId, setVerifyingUserId] = useState<number | null>(null);

  const loadOverview = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    if (!silent) setError(null);
    try {
      const res = await fetchAdminOverview();
      setData(res);
    } catch (err) {
      if (!silent) {
        setError(err instanceof Error ? err.message : "Failed to load overview metrics.");
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview(false);
    const timer = window.setInterval(() => {
      void loadOverview(true);
    }, 10000);
    return () => clearInterval(timer);
  }, [loadOverview]);

  const handleQuickApproval = async (
    tx: AdminTransactionRecord,
    decision: "completed" | "failed",
  ) => {
    if (!canReconcile || busyTxId) return;
    setBusyTxId(tx.id);
    setError(null);
    setApprovalBanner(null);
    try {
      const isDeposit = tx.type === "deposit";
      const res = await reconcileAdminTransaction(tx.id, {
        status: decision,
        creditUserOnConfirm: isDeposit && decision === "completed",
        note:
          decision === "completed"
            ? `Quick approved ${tx.type} from Admin Overview`
            : `Quick rejected ${tx.type} from Admin Overview`,
      });
      const balInfo =
        typeof res.updatedBalance === "number"
          ? ` Synced player balance: ${res.updatedBalance.toLocaleString()} ETB.`
          : "";
      setApprovalBanner(
        `${isDeposit ? "Deposit" : "Withdrawal"} (${tx.amount.toLocaleString()} ETB) for ${tx.username || `ID ${tx.user_id}`} marked ${decision}.${balInfo}`,
      );
      await loadOverview(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update request.");
    } finally {
      setBusyTxId(null);
    }
  };

  const handleTogglePlayerVerification = async (
    tx: AdminTransactionRecord,
    nextVerified: boolean,
  ) => {
    if (!allowVerify || verifyingUserId !== null) return;
    setVerifyingUserId(tx.user_id);
    setError(null);
    setApprovalBanner(null);
    try {
      await setAdminUserVerification(tx.user_id, nextVerified);
      setApprovalBanner(
        `Player ${tx.username || `ID ${tx.user_id}`} marked as ${nextVerified ? "Verified" : "Unverified"}.`,
      );
      await loadOverview(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update verification status.",
      );
    } finally {
      setVerifyingUserId(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="bg-white dark:bg-[#0F1D32] rounded-2xl border border-slate-200 dark:border-slate-800 p-6 h-32 animate-pulse"
            />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-[#0F1D32] rounded-2xl border border-slate-200 dark:border-slate-800 p-6 h-72 animate-pulse" />
          <div className="bg-white dark:bg-[#0F1D32] rounded-2xl border border-slate-200 dark:border-slate-800 p-6 h-72 animate-pulse" />
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="bg-white dark:bg-[#0F1D32] rounded-2xl border border-red-200 dark:border-red-500/30 p-6 text-slate-900 dark:text-white flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 text-sm text-red-700 dark:text-red-400 font-medium">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span>{error}</span>
        </div>
        <button
          type="button"
          onClick={() => void loadOverview()}
          className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-[#FACC15] text-white dark:text-[#0A1628] text-xs font-semibold hover:bg-slate-800 dark:hover:bg-yellow-400 whitespace-nowrap"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!data) return null;
  const { kpis } = data;
  const pendingApprovals = data.pendingApprovals || [];

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
            Operations Overview
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Live player acquisition, 59-second Bingo lobby activity, financial liquidity, and service health.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadOverview()}
          disabled={loading}
          className="px-4 py-2 rounded-xl bg-[#FACC15] hover:bg-yellow-400 text-[#0A1628] text-xs font-bold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh Metrics
        </button>
      </div>

      {error && (
        <div className="bg-white dark:bg-[#0F1D32] rounded-2xl border border-red-200 dark:border-red-500/30 p-4 text-xs font-semibold text-red-700 dark:text-red-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {approvalBanner && (
        <div className="bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-500/30 rounded-2xl px-4 py-3 text-xs font-semibold text-emerald-800 dark:text-emerald-300 flex items-center justify-between gap-2">
          <span>{approvalBanner}</span>
          <button
            type="button"
            onClick={() => setApprovalBanner(null)}
            className="text-emerald-700 dark:text-emerald-300"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigate("users")}
          className="bg-white dark:bg-[#0F1D32] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 text-left hover:border-yellow-400 dark:hover:border-yellow-400/70 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>Registered Users</span>
            <Users className="w-4 h-4 text-slate-400 dark:text-slate-500" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 dark:text-white font-mono tabular-nums mt-2">
            {kpis.totalUsers.toLocaleString()}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            +{kpis.newSignups24h} today · +{kpis.newSignups7d} last 7d
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("games")}
          className="bg-white dark:bg-[#0F1D32] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 text-left hover:border-yellow-400 dark:hover:border-yellow-400/70 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>Active & Completed Games</span>
            <Gamepad2 className="w-4 h-4 text-slate-400 dark:text-slate-500" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 dark:text-white font-mono tabular-nums mt-2">
            {kpis.activePlayingRounds} Live · {kpis.totalCompletedGames} Total
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            {kpis.activeLobbyPlayers} players queued in 59s lobby
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("transactions")}
          className="bg-white dark:bg-[#0F1D32] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 text-left hover:border-yellow-400 dark:hover:border-yellow-400/70 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>Deposits & House Revenue</span>
            <Wallet className="w-4 h-4 text-slate-400 dark:text-slate-500" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 dark:text-white font-mono tabular-nums mt-2">
            {kpis.totalDepositVolume.toLocaleString()} ETB
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            20% House Fee: {kpis.houseRevenueTotal.toLocaleString()} ETB ·{" "}
            {kpis.pendingTransactionsCount} pending
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("otp")}
          className="bg-white dark:bg-[#0F1D32] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 text-left hover:border-yellow-400 dark:hover:border-yellow-400/70 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>OTP & Bonus Liability</span>
            <ShieldCheck className="w-4 h-4 text-slate-400 dark:text-slate-500" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 dark:text-white font-mono tabular-nums mt-2">
            {kpis.otpRequests24h} OTPs (24h)
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            Failure rate: {kpis.otpFailureRate24h}% · Bonus wallet:{" "}
            {kpis.bonusLiabilityTotal.toLocaleString()} ETB
          </div>
        </button>
      </div>

      {/* Pending Deposit & Withdrawal Approvals (Live Balance Sync) */}
      <div className="bg-white dark:bg-[#0F1D32] rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden text-slate-900 dark:text-slate-100 transition-colors">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Deposit & Withdrawal Approvals (Live Balance Sync)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Approving a deposit credits the player&apos;s balance immediately. Rejecting a withdrawal refunds their held balance.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs font-mono font-bold text-amber-600 dark:text-amber-400">
              {pendingApprovals.length} pending
            </span>
            <button
              type="button"
              onClick={() => onNavigate("transactions")}
              className="text-xs font-semibold text-slate-700 hover:text-slate-900 dark:text-sky-400 dark:hover:text-sky-300 underline cursor-pointer"
            >
              Open Full Ledger
            </button>
          </div>
        </div>

        {pendingApprovals.length === 0 ? (
          <div className="px-6 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
            All player deposits and withdrawals have been reconciled.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {pendingApprovals.map((tx) => {
              const isDeposit = tx.type === "deposit";
              const currentBal = Number(tx.user_balance ?? 0);
              const syncedOnApprove = isDeposit
                ? Number((currentBal + tx.amount).toFixed(2))
                : currentBal;
              const syncedOnReject = isDeposit
                ? currentBal
                : Number((currentBal + tx.amount).toFixed(2));
              const meta = (tx.metadata || {}) as Record<string, unknown>;
              const acctNum = typeof meta.accountNumber === "string" ? meta.accountNumber : "";
              const acctHolder = typeof meta.accountHolder === "string" ? meta.accountHolder : "";
              const isBusy = busyTxId === tx.id;

              return (
                <div
                  key={tx.id}
                  className="px-6 py-4 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <div className="flex items-start gap-3 min-w-[240px]">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        isDeposit
                          ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                          : "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                      }`}
                    >
                      {isDeposit ? (
                        <ArrowDownCircle className="w-5 h-5" />
                      ) : (
                        <ArrowUpCircle className="w-5 h-5" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md ${
                            isDeposit
                              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                              : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                          }`}
                        >
                          {isDeposit ? "Deposit" : "Withdrawal"}
                        </span>
                        <span className="text-sm font-bold text-slate-900 dark:text-white">
                          {tx.username || `Player_${tx.user_id}`}
                        </span>
                        <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                          ID: {tx.user_id}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md border ${
                            tx.user_phone_verified
                              ? "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30"
                              : "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30"
                          }`}
                        >
                          {tx.user_phone_verified ? (
                            <ShieldCheck className="w-3 h-3" />
                          ) : (
                            <ShieldAlert className="w-3 h-3" />
                          )}
                          <span>{tx.user_phone_verified ? "Verified" : "Unverified"}</span>
                        </span>
                        {tx.user_has_deposited && (
                          <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20">
                            Deposited
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span>{tx.payment_provider || "Telebirr"}</span>
                        {tx.external_ref && (
                          <span className="font-mono">• Ref: {tx.external_ref}</span>
                        )}
                        {acctHolder && <span>• {acctHolder}</span>}
                        {acctNum && <span className="font-mono">({acctNum})</span>}
                        <span>• {new Date(tx.created_at).toLocaleString()}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 ml-auto">
                    <div className="text-right">
                      <div className="text-sm font-extrabold font-mono tabular-nums text-slate-900 dark:text-white">
                        {isDeposit ? "+" : "-"}
                        {tx.amount.toLocaleString()} ETB
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        Bal: {currentBal.toLocaleString()} ETB →{" "}
                        <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                          Approve: {syncedOnApprove.toLocaleString()}
                        </span>
                        {!isDeposit && (
                          <>
                            {" "}
                            /{" "}
                            <span className="text-amber-600 dark:text-amber-400 font-bold">
                              Reject: {syncedOnReject.toLocaleString()}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      {allowVerify && (
                        <button
                          type="button"
                          disabled={verifyingUserId === tx.user_id}
                          onClick={() =>
                            void handleTogglePlayerVerification(tx, !tx.user_phone_verified)
                          }
                          className={`px-2.5 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50 ${
                            tx.user_phone_verified
                              ? "border-amber-300 dark:border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20"
                              : "border-sky-300 dark:border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300 hover:bg-sky-500/20"
                          }`}
                          title={
                            tx.user_phone_verified
                              ? "Unverify this player"
                              : "Verify this player"
                          }
                        >
                          {tx.user_phone_verified ? (
                            <ShieldAlert className="w-3.5 h-3.5" />
                          ) : (
                            <ShieldCheck className="w-3.5 h-3.5" />
                          )}
                          <span>{tx.user_phone_verified ? "Unverify" : "Verify"}</span>
                        </button>
                      )}

                      {canReconcile ? (
                        <>
                          <button
                            type="button"
                            disabled={Boolean(busyTxId)}
                            onClick={() => void handleQuickApproval(tx, "completed")}
                            className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>{isBusy ? "Syncing..." : "Approve"}</span>
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(busyTxId)}
                            onClick={() => void handleQuickApproval(tx, "failed")}
                            className="px-3 py-1.5 rounded-xl border border-red-200 dark:border-red-500/30 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>Reject</span>
                          </button>
                        </>
                      ) : (
                        <span className="text-xs text-slate-400 dark:text-slate-500">
                          Read-only
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <AdminBarChart
          title="New Player Signups (Last 7 Days)"
          subtitle="Daily registrations across phone & referral flows"
          data={data.signupSeries}
          primaryLabel="New Players"
          primaryColor="#0A1628"
        />
        <AdminBarChart
          title="Deposits vs House Fee Revenue (Last 7 Days)"
          subtitle="Completed Telebirr/CBE Birr deposits compared against 20% round fees"
          data={data.revenueSeries}
          primaryLabel="Confirmed Deposits (ETB)"
          secondaryLabel="House Revenue (ETB)"
          primaryColor="#0A1628"
          secondaryColor="#EAB308"
          unitSuffix=" ETB"
        />
      </div>

      {/* Service Health + Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Service Health */}
        <div className="lg:col-span-5 bg-white dark:bg-[#0F1D32] rounded-2xl border border-slate-200 dark:border-slate-800 p-6 text-slate-900 dark:text-slate-100 transition-colors">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Service Health
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Server-checked integration status
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("settings")}
              className="text-xs font-semibold text-slate-700 hover:text-slate-900 dark:text-sky-400 dark:hover:text-sky-300 underline"
            >
              Configure
            </button>
          </div>

          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {data.serviceHealth.map((svc) => (
              <div
                key={svc.id}
                className="py-3.5 first:pt-0 last:pb-0 flex items-start justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    {svc.name}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {svc.detail}
                  </div>
                </div>
                <StatusLabel
                  tone={
                    svc.status === "operational"
                      ? "success"
                      : svc.status === "degraded"
                        ? "warning"
                        : "danger"
                  }
                  label={svc.status === "operational" ? "Live" : svc.mode === "fallback" ? "Fallback" : "Unset"}
                />
              </div>
            ))}
          </div>
        </div>

        {/* Recent Activity */}
        <div className="lg:col-span-7 bg-white dark:bg-[#0F1D32] rounded-2xl border border-slate-200 dark:border-slate-800 p-6 text-slate-900 dark:text-slate-100 transition-colors">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Recent Operational Activity
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Latest deposits, Bingo rounds, and admin actions
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("audit")}
              className="text-xs font-semibold text-slate-700 hover:text-slate-900 dark:text-sky-400 dark:hover:text-sky-300 underline"
            >
              Audit Logs
            </button>
          </div>

          {data.recentActivity.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              No recent activity recorded yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {data.recentActivity.map((item) => (
                <div
                  key={item.id}
                  className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {item.title}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {item.detail}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <StatusLabel tone={item.status} label={item.category} />
                    <div className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500 mt-0.5">
                      {new Date(item.timestamp).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default AdminOverviewPage;
