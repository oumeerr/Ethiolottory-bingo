import React, { useCallback, useEffect, useState } from "react";
import {
  Search,
  RefreshCw,
  AlertCircle,
  Wallet,
  Clock,
  CheckCircle2,
  XCircle,
  FileCheck2,
  X,
  Trash2,
  Eraser,
  Check,
  ArrowDownCircle,
  ArrowUpCircle,
  ShieldCheck,
  ShieldAlert,
} from "lucide-react";
import {
  fetchAdminTransactions,
  reconcileAdminTransaction,
  reviewAdminPaymentProof,
  clearAdminHistory,
  setAdminUserVerification,
} from "../../services/adminApi";
import type {
  AdminPaymentProofRecord,
  AdminTransactionRecord,
  AdminTransactionsResponse,
} from "../../types/admin";
import { PaginationBar, StatusLabel } from "./AdminCharts";

interface AdminTransactionsPageProps {
  canReconcile: boolean;
  canVerifyUsers?: boolean;
}

const AdminTransactionsPage: React.FC<AdminTransactionsPageProps> = ({
  canReconcile,
  canVerifyUsers,
}) => {
  const allowVerify = canVerifyUsers ?? canReconcile;
  const [data, setData] = useState<AdminTransactionsResponse | null>(null);
  const [typeFilter, setTypeFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionBanner, setActionBanner] = useState<string | null>(null);

  // Multi-selection state
  const [selectedTxIds, setSelectedTxIds] = useState<Set<string>>(new Set());
  const [batchDeleting, setBatchDeleting] = useState(false);

  // Clear History Modal State
  const [clearModalOpen, setClearModalOpen] = useState(false);
  const [clearScope, setClearScope] = useState<"all" | "user">("all");
  const [clearUserId, setClearUserId] = useState("");
  const [clearDeposit, setClearDeposit] = useState(true);
  const [clearWithdrawal, setClearWithdrawal] = useState(true);
  const [clearTransfer, setClearTransfer] = useState(true);
  const [clearGameHistory, setClearGameHistory] = useState(true);
  const [clearPaymentProofs, setClearPaymentProofs] = useState(true);
  const [clearBonus, setClearBonus] = useState(false);
  const [clearSubmitting, setClearSubmitting] = useState(false);

  const [reconcileTx, setReconcileTx] = useState<AdminTransactionRecord | null>(null);
  const [reconcileStatus, setReconcileStatus] = useState<"completed" | "failed" | "pending">(
    "completed",
  );
  const [reconcileNote, setReconcileNote] = useState("");
  const [creditUserOnConfirm, setCreditUserOnConfirm] = useState(true);
  const [reviewProof, setReviewProof] = useState<{
    proof: AdminPaymentProofRecord;
    decision: "approved" | "rejected";
  } | null>(null);
  const [proofAmount, setProofAmount] = useState("");
  const [proofNote, setProofNote] = useState("");
  const [proofCreditUser, setProofCreditUser] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [quickBusyTxId, setQuickBusyTxId] = useState<string | null>(null);
  const [verifyingUserId, setVerifyingUserId] = useState<number | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const loadData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    if (!silent) setError(null);
    try {
      const res = await fetchAdminTransactions({
        type: typeFilter,
        status: statusFilter,
        search: debouncedSearch,
        page,
        pageSize: 15,
      });
      setData(res);
    } catch (err) {
      if (!silent) {
        setError(err instanceof Error ? err.message : "Failed to load transactions.");
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [typeFilter, statusFilter, debouncedSearch, page]);

  useEffect(() => {
    void loadData(false);
    const timer = window.setInterval(() => {
      void loadData(true);
    }, 10000);
    return () => clearInterval(timer);
  }, [loadData]);

  const handleQuickApproveOrReject = async (
    tx: AdminTransactionRecord,
    decision: "completed" | "failed",
  ) => {
    if (!canReconcile || quickBusyTxId) return;
    setQuickBusyTxId(tx.id);
    setError(null);
    setActionBanner(null);
    try {
      const isDeposit = tx.type === "deposit";
      const res = await reconcileAdminTransaction(tx.id, {
        status: decision,
        creditUserOnConfirm: isDeposit && decision === "completed",
        note:
          decision === "completed"
            ? `Approved ${tx.type} via Admin Transactions Dashboard`
            : `Rejected ${tx.type} via Admin Transactions Dashboard`,
      });
      const balMsg =
        typeof res.updatedBalance === "number"
          ? ` Synced player balance: ${res.updatedBalance.toLocaleString()} ETB.`
          : "";
      setActionBanner(
        `${isDeposit ? "Deposit" : "Withdrawal"} (${tx.amount.toLocaleString()} ETB) for ${tx.username || `ID ${tx.user_id}`} ${decision === "completed" ? "approved" : "rejected"}.${balMsg}`,
      );
      await loadData(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update transaction.");
    } finally {
      setQuickBusyTxId(null);
    }
  };

  const handleTogglePlayerVerification = async (
    userId: number,
    username: string | undefined,
    nextVerified: boolean,
  ) => {
    if (!allowVerify || verifyingUserId !== null) return;
    setVerifyingUserId(userId);
    setError(null);
    setActionBanner(null);
    try {
      await setAdminUserVerification(userId, nextVerified);
      setActionBanner(
        `Player ${username || `ID ${userId}`} marked as ${nextVerified ? "Verified" : "Unverified"}.`,
      );
      await loadData(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update verification status.",
      );
    } finally {
      setVerifyingUserId(null);
    }
  };

  const openReconcileModal = (tx: AdminTransactionRecord) => {
    setReconcileTx(tx);
    setReconcileStatus(tx.status === "pending" ? "completed" : tx.status);
    setReconcileNote(tx.reconciliation_note || "");
    setCreditUserOnConfirm(tx.type === "deposit" && tx.status !== "completed");
  };

  const handleReconcileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reconcileTx || !canReconcile) return;
    setSubmitting(true);
    setError(null);
    setActionBanner(null);
    try {
      const res = await reconcileAdminTransaction(reconcileTx.id, {
        status: reconcileStatus,
        note: reconcileNote.trim() || undefined,
        creditUserOnConfirm,
      });
      const balMsg =
        typeof res.updatedBalance === "number"
          ? ` Synced player balance: ${res.updatedBalance.toLocaleString()} ETB.`
          : "";
      setActionBanner(`Transaction ${reconcileTx.id} updated to ${reconcileStatus}.${balMsg}`);
      setReconcileTx(null);
      await loadData(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to reconcile transaction.");
    } finally {
      setSubmitting(false);
    }
  };

  const openProofReviewModal = (
    proof: AdminPaymentProofRecord,
    decision: "approved" | "rejected",
  ) => {
    setReviewProof({ proof, decision });
    setProofAmount(proof.amount > 0 ? String(proof.amount) : "");
    setProofNote("");
    setProofCreditUser(decision === "approved");
  };

  const handleProofReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canReconcile || !reviewProof) return;
    setSubmitting(true);
    setError(null);
    setActionBanner(null);
    try {
      const parsedAmount = proofAmount.trim() ? Number(proofAmount) : undefined;
      const res = await reviewAdminPaymentProof(
        reviewProof.proof.id,
        reviewProof.decision,
        {
          amount:
            parsedAmount !== undefined && !Number.isNaN(parsedAmount)
              ? parsedAmount
              : undefined,
          note: proofNote.trim() || undefined,
          creditUser: reviewProof.decision === "approved" ? proofCreditUser : false,
        },
      );
      const creditedMsg =
        res.creditedAmount && res.creditedAmount > 0
          ? ` Credited ${res.creditedAmount.toLocaleString()} ETB to player.`
          : "";
      const syncedMsg =
        typeof res.updatedBalance === "number"
          ? ` Synced balance: ${res.updatedBalance.toLocaleString()} ETB.`
          : "";
      setActionBanner(
        `Payment proof ${reviewProof.proof.ref_id} marked as ${reviewProof.decision}.${creditedMsg}${syncedMsg}`,
      );
      setReviewProof(null);
      await loadData(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to review payment proof.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleBatchDeleteSelected = async () => {
    if (selectedTxIds.size === 0 || !canReconcile) return;
    setBatchDeleting(true);
    setError(null);
    setActionBanner(null);
    try {
      const count = selectedTxIds.size;
      const res = await clearAdminHistory({
        transactionIds: Array.from(selectedTxIds),
      });
      setSelectedTxIds(new Set());
      setActionBanner(
        `Successfully deleted ${res.clearedTxCount ?? count} selected transaction(s).`,
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete selected transactions.");
    } finally {
      setBatchDeleting(false);
    }
  };

  const handleClearHistorySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canReconcile) return;
    setClearSubmitting(true);
    setError(null);
    setActionBanner(null);

    const types: string[] = [];
    if (clearDeposit) types.push("deposit");
    if (clearWithdrawal) types.push("withdrawal", "withdraw");
    if (clearTransfer) types.push("transfer");
    if (clearBonus) types.push("bonus", "referral_bonus", "game_reward");

    const targetUserId =
      clearScope === "user" && clearUserId.trim() ? Number(clearUserId.trim()) : undefined;

    try {
      const res = await clearAdminHistory({
        userId: targetUserId,
        types: types.length > 0 ? types : undefined,
        clearAllTransactions:
          clearDeposit && clearWithdrawal && clearTransfer && clearBonus,
        clearGameHistory,
        clearPaymentProofs,
      });

      setClearModalOpen(false);
      setSelectedTxIds(new Set());
      const scopeLabel = targetUserId ? `for player ID ${targetUserId}` : "for all players";
      setActionBanner(
        `History cleared ${scopeLabel}: ${res.clearedTxCount || 0} transactions, ${res.clearedGameCount || 0} game rounds, ${res.clearedProofCount || 0} payment proofs.`,
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to clear history.");
    } finally {
      setClearSubmitting(false);
    }
  };

  const summary = data?.summary;
  const txPage = data?.transactions;
  const pendingApprovals = data?.pendingApprovals || [];
  const paymentProofs = data?.paymentProofs || [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
            Transactions & Reconciliation
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Verify Telebirr & CBE Birr deposits, review payment proofs, and audit withdrawals or transfers.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadData()}
          disabled={loading}
          className="px-4 py-2 rounded-xl bg-[#FACC15] hover:bg-yellow-400 text-[#0A1628] text-xs font-bold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh Ledger
        </button>
      </div>

      {error && (
        <div className="bg-white dark:bg-[#0F1D32] rounded-2xl border border-red-200 dark:border-red-500/30 p-4 text-sm text-red-700 dark:text-red-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {actionBanner && (
        <div className="bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-500/30 rounded-2xl px-4 py-3 text-xs font-semibold text-emerald-800 dark:text-emerald-300 flex items-center justify-between">
          <span>{actionBanner}</span>
          <button
            type="button"
            onClick={() => setActionBanner(null)}
            className="text-emerald-700 dark:text-emerald-300"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#0F1D32] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 text-slate-900 dark:text-slate-100 transition-colors">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>Confirmed Volume</span>
            <Wallet className="w-4 h-4 text-slate-400 dark:text-slate-500" />
          </div>
          <div className="text-2xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-white mt-2">
            {(summary?.totalVolume ?? 0).toLocaleString()} ETB
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Completed ledger entries
          </div>
        </div>

        <div className="bg-white dark:bg-[#0F1D32] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 text-slate-900 dark:text-slate-100 transition-colors">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>Pending Reconciliation</span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-white mt-2">
            {summary?.pendingCount ?? 0}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            {(summary?.pendingAmount ?? 0).toLocaleString()} ETB awaiting action
          </div>
        </div>

        <div className="bg-white dark:bg-[#0F1D32] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 text-slate-900 dark:text-slate-100 transition-colors">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>Confirmed Count</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="text-2xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-white mt-2">
            {(summary?.confirmedCount ?? 0).toLocaleString()}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">Settled records</div>
        </div>

        <div className="bg-white dark:bg-[#0F1D32] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 text-slate-900 dark:text-slate-100 transition-colors">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>Failed / Rejected</span>
            <XCircle className="w-4 h-4 text-red-500" />
          </div>
          <div className="text-2xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-white mt-2">
            {(summary?.failedCount ?? 0).toLocaleString()}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Declined or errored entries
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white dark:bg-[#0F1D32] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 text-slate-900 dark:text-slate-100 flex flex-wrap items-center gap-3 transition-colors">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tx ID, player ID, username, or external ref..."
            className="w-full pl-9 pr-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0A1628] text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-yellow-400 focus:border-slate-900 dark:focus:border-yellow-400"
          />
        </div>

        <select
          value={typeFilter}
          onChange={(e) => {
            setTypeFilter(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-[#0A1628]"
        >
          <option value="all">All Types</option>
          <option value="deposit">Deposit</option>
          <option value="withdrawal">Withdrawal</option>
          <option value="transfer">Transfer</option>
          <option value="game_reward">Game Reward</option>
          <option value="referral_bonus">Referral Bonus</option>
        </select>

        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-[#0A1628]"
        >
          <option value="all">All Statuses</option>
          <option value="pending">Pending</option>
          <option value="completed">Completed</option>
          <option value="failed">Failed</option>
        </select>
      </div>

      {/* Pending Deposit & Withdrawal Approvals Queue */}
      <div className="bg-white dark:bg-[#0F1D32] rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden text-slate-900 dark:text-slate-100 transition-colors">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Deposit & Withdrawal Approvals (Sync Balance)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Approve Telebirr/CBE deposits to credit player balance or approve/reject withdrawal payouts.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs font-mono">
            <span className="px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-bold">
              {summary?.pendingDepositsCount ?? pendingApprovals.filter((t) => t.type === "deposit").length} Deposits
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-amber-500/10 text-amber-700 dark:text-amber-300 font-bold">
              {summary?.pendingWithdrawalsCount ??
                pendingApprovals.filter((t) => t.type === "withdrawal" || t.type === "withdraw").length}{" "}
              Withdrawals
            </span>
          </div>
        </div>

        {pendingApprovals.length === 0 ? (
          <div className="px-6 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
            No pending deposits or withdrawals waiting for approval.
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
              const isBusy = quickBusyTxId === tx.id;

              return (
                <div
                  key={`pending-appr-${tx.id}`}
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
                        Balance: {currentBal.toLocaleString()} ETB →{" "}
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
                            void handleTogglePlayerVerification(
                              tx.user_id,
                              tx.username,
                              !tx.user_phone_verified,
                            )
                          }
                          className={`px-2.5 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50 ${
                            tx.user_phone_verified
                              ? "border-amber-300 dark:border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20"
                              : "border-sky-300 dark:border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300 hover:bg-sky-500/20"
                          }`}
                          title={
                            tx.user_phone_verified
                              ? "Mark player as unverified"
                              : "Verify player account"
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
                            disabled={Boolean(quickBusyTxId) || submitting}
                            onClick={() => void handleQuickApproveOrReject(tx, "completed")}
                            className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>{isBusy ? "Syncing..." : "Approve"}</span>
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(quickBusyTxId) || submitting}
                            onClick={() => void handleQuickApproveOrReject(tx, "failed")}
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

      {/* Transactions Table */}
      <div className="bg-white dark:bg-[#0F1D32] rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden text-slate-900 dark:text-slate-100 transition-colors">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Transaction Ledger
            </h3>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {txPage?.total ?? 0} total entries
            </span>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {selectedTxIds.size > 0 && (
              <div className="flex items-center gap-2 bg-rose-500/10 border border-rose-500/30 px-3 py-1.5 rounded-xl">
                <span className="text-xs font-bold text-rose-600 dark:text-rose-400 font-mono">
                  {selectedTxIds.size} selected
                </span>
                <button
                  type="button"
                  disabled={batchDeleting}
                  onClick={handleBatchDeleteSelected}
                  className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-lg flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Selected</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedTxIds(new Set())}
                  className="text-xs text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
                >
                  Clear
                </button>
              </div>
            )}

            {canReconcile && (
              <button
                type="button"
                onClick={() => setClearModalOpen(true)}
                className="px-3 py-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-700 dark:text-rose-300 border border-rose-500/30 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                title="Clear deposit, transfer, withdrawal and game history"
              >
                <Eraser className="w-3.5 h-3.5" />
                <span>Clear History</span>
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0B1526] text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="py-3.5 px-3 w-10 text-center">
                  <input
                    type="checkbox"
                    checked={
                      Boolean(
                        txPage &&
                          txPage.items.length > 0 &&
                          txPage.items.every((t) => selectedTxIds.has(t.id)),
                      )
                    }
                    onChange={(e) => {
                      if (!txPage) return;
                      const next = new Set(selectedTxIds);
                      if (e.target.checked) {
                        txPage.items.forEach((t) => next.add(t.id));
                      } else {
                        txPage.items.forEach((t) => next.delete(t.id));
                      }
                      setSelectedTxIds(next);
                    }}
                    className="rounded border-slate-300 dark:border-slate-700 cursor-pointer"
                    title="Select all on this page"
                  />
                </th>
                <th className="py-3.5 px-4">Transaction / Ref</th>
                <th className="py-3.5 px-4">Player</th>
                <th className="py-3.5 px-4">Type & Provider</th>
                <th className="py-3.5 px-4 text-right">Amount</th>
                <th className="py-3.5 px-4 text-right">Player Balance</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4">Audit</th>
                <th className="py-3.5 px-5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {loading && !txPage ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-400 dark:text-slate-500 text-xs">
                    Loading transactions...
                  </td>
                </tr>
              ) : !txPage || txPage.items.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-500 dark:text-slate-400 text-xs">
                    No transactions match the selected filters.
                  </td>
                </tr>
              ) : (
                txPage.items.map((tx) => {
                  const statusTone =
                    tx.status === "completed"
                      ? "success"
                      : tx.status === "pending"
                        ? "warning"
                        : "danger";
                  const isSelected = selectedTxIds.has(tx.id);
                  return (
                    <tr
                      key={tx.id}
                      className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors ${
                        isSelected ? "bg-rose-50/40 dark:bg-rose-950/20" : ""
                      }`}
                    >
                      <td className="py-3.5 px-3 text-center">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => {
                            const next = new Set(selectedTxIds);
                            if (next.has(tx.id)) next.delete(tx.id);
                            else next.add(tx.id);
                            setSelectedTxIds(next);
                          }}
                          className="rounded border-slate-300 dark:border-slate-700 cursor-pointer"
                        />
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-mono text-xs font-semibold text-slate-900 dark:text-white">
                          {tx.id}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                          {tx.external_ref ? `Ref: ${tx.external_ref}` : "Internal ledger"}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-slate-900 dark:text-white text-xs flex items-center gap-1.5 flex-wrap">
                          <span>{tx.username || `Player_${tx.user_id}`}</span>
                          <span
                            className={`inline-flex items-center gap-0.5 text-[10px] font-bold uppercase px-1.5 py-0.5 rounded border ${
                              tx.user_phone_verified
                                ? "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30"
                                : "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30"
                            }`}
                          >
                            {tx.user_phone_verified ? "Verified" : "Unverified"}
                          </span>
                          {(tx.user_has_deposited || tx.type === "deposit") && (
                            <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20">
                              {tx.user_has_deposited ? "Deposited" : "Deposit"}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                          ID: {tx.user_id}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="text-xs font-semibold uppercase text-slate-800 dark:text-slate-200">
                          {tx.type.replace("_", " ")}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {tx.payment_provider || "Platform Wallet"}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                        {tx.amount.toLocaleString()} ETB
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs font-semibold text-slate-700 dark:text-slate-300">
                        {typeof tx.user_balance === "number"
                          ? `${tx.user_balance.toLocaleString()} ETB`
                          : "-"}
                      </td>
                      <td className="py-3.5 px-4">
                        <StatusLabel tone={statusTone} label={tx.status} />
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-500 dark:text-slate-400">
                        <div>{new Date(tx.created_at).toLocaleString()}</div>
                        {tx.reconciled_by && (
                          <div className="text-[11px] text-slate-400 dark:text-slate-500">
                            By {tx.reconciled_by}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
                          {allowVerify && (
                            <button
                              type="button"
                              disabled={verifyingUserId === tx.user_id}
                              onClick={() =>
                                void handleTogglePlayerVerification(
                                  tx.user_id,
                                  tx.username,
                                  !tx.user_phone_verified,
                                )
                              }
                              className={`px-2 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer disabled:opacity-50 ${
                                tx.user_phone_verified
                                  ? "border-amber-300 dark:border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20"
                                  : "border-sky-300 dark:border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300 hover:bg-sky-500/20"
                              }`}
                              title={
                                tx.user_phone_verified
                                  ? "Unverify player"
                                  : "Verify player"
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
                              {tx.status === "pending" &&
                                (tx.type === "deposit" ||
                                  tx.type === "withdrawal" ||
                                  tx.type === "withdraw") && (
                                  <>
                                    <button
                                      type="button"
                                      disabled={Boolean(quickBusyTxId) || submitting}
                                      onClick={() => void handleQuickApproveOrReject(tx, "completed")}
                                      className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-50"
                                    >
                                      {quickBusyTxId === tx.id ? "..." : "Approve"}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={Boolean(quickBusyTxId) || submitting}
                                      onClick={() => void handleQuickApproveOrReject(tx, "failed")}
                                      className="px-2.5 py-1.5 rounded-lg border border-red-200 dark:border-red-500/30 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-50"
                                    >
                                      Reject
                                    </button>
                                  </>
                                )}
                              <button
                                type="button"
                                onClick={() => openReconcileModal(tx)}
                                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0A1628] hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap cursor-pointer"
                              >
                                Reconcile
                              </button>
                            </>
                          ) : (
                            <span className="text-xs text-slate-400 dark:text-slate-500">
                              Read-only
                            </span>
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

        {txPage && (
          <PaginationBar
            page={txPage.page}
            totalPages={txPage.totalPages}
            total={txPage.total}
            pageSize={txPage.pageSize}
            onPageChange={setPage}
          />
        )}
      </div>

      {/* Payment Proofs Queue */}
      <div className="bg-white dark:bg-[#0F1D32] rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden text-slate-900 dark:text-slate-100 transition-colors">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileCheck2 className="w-4 h-4 text-slate-500 dark:text-slate-400" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Payment Proofs Queue
            </h3>
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {paymentProofs.length} submissions
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0B1526] text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="py-3.5 px-5">Player</th>
                <th className="py-3.5 px-4">Provider & Ref</th>
                <th className="py-3.5 px-4 text-right">Amount</th>
                <th className="py-3.5 px-4">Notes & Receipt</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-5 text-right">Review</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {paymentProofs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500 dark:text-slate-400 text-xs">
                    No payment proof submissions yet.
                  </td>
                </tr>
              ) : (
                paymentProofs.map((proof) => {
                  const tone =
                    proof.status === "approved"
                      ? "success"
                      : proof.status === "pending"
                        ? "warning"
                        : "danger";
                  return (
                    <tr
                      key={proof.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      <td className="py-3.5 px-5">
                        <div className="font-semibold text-xs text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
                          <span>{proof.username}</span>
                          <span
                            className={`inline-flex items-center gap-0.5 text-[10px] font-bold uppercase px-1.5 py-0.5 rounded border ${
                              proof.user_phone_verified
                                ? "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30"
                                : "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30"
                            }`}
                          >
                            {proof.user_phone_verified ? "Verified" : "Unverified"}
                          </span>
                          {proof.user_has_deposited && (
                            <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20">
                              Deposited
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                          ID: {proof.user_id}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="text-xs font-semibold uppercase text-slate-800 dark:text-slate-200">
                          {proof.provider}
                        </div>
                        <div className="text-xs font-mono text-slate-600 dark:text-slate-400">
                          {proof.ref_id}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                        {proof.amount.toLocaleString()} ETB
                      </td>
                      <td className="py-3.5 px-4 max-w-xs">
                        <div className="text-xs text-slate-700 dark:text-slate-300 truncate">
                          {proof.notes || "No note attached"}
                        </div>
                        {proof.receipt_filename && (
                          <div className="text-[11px] text-slate-400 dark:text-slate-500 font-mono truncate">
                            {proof.receipt_filename}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <StatusLabel tone={tone} label={proof.status} />
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
                          {allowVerify && (
                            <button
                              type="button"
                              disabled={verifyingUserId === proof.user_id}
                              onClick={() =>
                                void handleTogglePlayerVerification(
                                  proof.user_id,
                                  proof.username,
                                  !proof.user_phone_verified,
                                )
                              }
                              className={`px-2 py-1 rounded-lg border text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
                                proof.user_phone_verified
                                  ? "border-amber-300 dark:border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20"
                                  : "border-sky-300 dark:border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300 hover:bg-sky-500/20"
                              }`}
                            >
                              {proof.user_phone_verified ? (
                                <ShieldAlert className="w-3.5 h-3.5" />
                              ) : (
                                <ShieldCheck className="w-3.5 h-3.5" />
                              )}
                              <span>{proof.user_phone_verified ? "Unverify" : "Verify"}</span>
                            </button>
                          )}

                          {canReconcile && proof.status === "pending" ? (
                            <>
                              <button
                                type="button"
                                disabled={submitting}
                                onClick={() => openProofReviewModal(proof, "approved")}
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                disabled={submitting}
                                onClick={() => openProofReviewModal(proof, "rejected")}
                                className="px-2.5 py-1 rounded-lg border border-red-200 dark:border-red-500/30 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 text-xs font-semibold cursor-pointer disabled:opacity-50"
                              >
                                Reject
                              </button>
                            </>
                          ) : (
                            <span className="text-xs text-slate-400 dark:text-slate-500">
                              {proof.reviewed_by ? `By ${proof.reviewed_by}` : "Reviewed"}
                            </span>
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
      </div>

      {/* Reconciliation Modal */}
      {reconcileTx && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0F1D32] rounded-2xl border border-slate-200 dark:border-slate-800 w-full max-w-md shadow-2xl text-slate-900 dark:text-slate-100 overflow-hidden transition-colors">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Reconcile Transaction
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                  {reconcileTx.id}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReconcileTx(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleReconcileSubmit} className="p-6 space-y-4">
              <div className="rounded-xl bg-slate-50 dark:bg-[#0A1628] border border-slate-200 dark:border-slate-800 p-3.5 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Player</span>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {reconcileTx.username || reconcileTx.user_id}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Type / Amount</span>
                  <span className="font-bold font-mono text-slate-900 dark:text-white">
                    {reconcileTx.type.toUpperCase()} · {reconcileTx.amount.toLocaleString()} ETB
                  </span>
                </div>
                {reconcileTx.type === "transfer" &&
                  typeof reconcileTx.metadata?.recipientUsername === "string" && (
                    <div className="flex justify-between">
                      <span className="text-slate-500 dark:text-slate-400">Recipient</span>
                      <span className="font-mono text-slate-900 dark:text-white">
                        @{String(reconcileTx.metadata.recipientUsername)}
                      </span>
                    </div>
                  )}
                {reconcileTx.external_ref && (
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-slate-400">External Ref</span>
                    <span className="font-mono text-slate-900 dark:text-white">
                      {reconcileTx.external_ref}
                    </span>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Updated Status
                </label>
                <select
                  value={reconcileStatus}
                  onChange={(e) =>
                    setReconcileStatus(e.target.value as "completed" | "failed" | "pending")
                  }
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white bg-white dark:bg-[#0A1628]"
                >
                  <option value="completed">Completed (Confirmed)</option>
                  <option value="pending">Pending</option>
                  <option value="failed">Failed / Rejected</option>
                </select>
              </div>

              {reconcileTx.type === "deposit" &&
                reconcileTx.status !== "completed" &&
                reconcileStatus === "completed" && (
                  <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-500/30 rounded-xl p-3">
                    <input
                      type="checkbox"
                      checked={creditUserOnConfirm}
                      onChange={(e) => setCreditUserOnConfirm(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span>
                      Credit <strong>{reconcileTx.amount.toLocaleString()} ETB</strong> to player
                      main balance and mark <span className="font-mono">has_deposited = true</span>.
                    </span>
                  </label>
                )}

              {(reconcileTx.type === "withdrawal" || reconcileTx.type === "withdraw") &&
                reconcileTx.status !== "failed" &&
                reconcileStatus === "failed" && (
                  <div className="text-xs text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-500/30 rounded-xl p-3">
                    Rejecting will automatically refund{" "}
                    <strong>{reconcileTx.amount.toLocaleString()} ETB</strong> back to the
                    player&apos;s balance.
                  </div>
                )}

              {reconcileTx.type === "transfer" &&
                reconcileTx.status !== "completed" &&
                reconcileStatus === "completed" && (
                  <div className="text-xs text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-500/30 rounded-xl p-3">
                    Approving will credit{" "}
                    <strong>{reconcileTx.amount.toLocaleString()} ETB</strong> to{" "}
                    <strong>
                      @{String(reconcileTx.metadata?.recipientUsername || "recipient")}
                    </strong>{" "}
                    and mark this transfer completed.
                  </div>
                )}

              {reconcileTx.type === "transfer" &&
                reconcileTx.status !== "failed" &&
                reconcileStatus === "failed" && (
                  <div className="text-xs text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-500/30 rounded-xl p-3">
                    Rejecting will refund the held{" "}
                    <strong>{reconcileTx.amount.toLocaleString()} ETB</strong> transfer amount and
                    5% fee back to the sender.
                  </div>
                )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Reconciliation Note (recorded in audit trail)
                </label>
                <textarea
                  rows={3}
                  value={reconcileNote}
                  onChange={(e) => setReconcileNote(e.target.value)}
                  placeholder="Verified against Telebirr / CBE statement..."
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0A1628] text-sm text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setReconcileTx(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-xl bg-[#0A1628] dark:bg-[#FACC15] hover:bg-slate-800 dark:hover:bg-yellow-400 text-white dark:text-[#0A1628] text-xs font-bold disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? "Saving..." : "Save Reconciliation"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Payment Proof Review Modal */}
      {reviewProof && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0F1D32] rounded-2xl border border-slate-200 dark:border-slate-800 w-full max-w-md shadow-2xl text-slate-900 dark:text-slate-100 overflow-hidden transition-colors">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {reviewProof.decision === "approved"
                    ? "Approve Payment Proof"
                    : "Reject Payment Proof"}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                  Ref: {reviewProof.proof.ref_id}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReviewProof(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleProofReviewSubmit} className="p-6 space-y-4">
              <div className="rounded-xl bg-slate-50 dark:bg-[#0A1628] border border-slate-200 dark:border-slate-800 p-3.5 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Player</span>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {reviewProof.proof.username} (ID: {reviewProof.proof.user_id})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Provider</span>
                  <span className="font-semibold uppercase text-slate-900 dark:text-white">
                    {reviewProof.proof.provider}
                  </span>
                </div>
              </div>

              {reviewProof.decision === "approved" && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Confirmed Deposit Amount (ETB)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={proofAmount}
                      onChange={(e) => setProofAmount(e.target.value)}
                      placeholder="e.g. 500"
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white bg-white dark:bg-[#0A1628] font-mono"
                    />
                  </div>

                  <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-500/30 rounded-xl p-3">
                    <input
                      type="checkbox"
                      checked={proofCreditUser}
                      onChange={(e) => setProofCreditUser(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span>
                      Credit confirmed ETB amount to player wallet, mark{" "}
                      <span className="font-mono">has_deposited = true</span>, and complete
                      matching deposit ledger entry.
                    </span>
                  </label>
                </>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Review Note (visible to player & audit log)
                </label>
                <textarea
                  rows={2}
                  value={proofNote}
                  onChange={(e) => setProofNote(e.target.value)}
                  placeholder={
                    reviewProof.decision === "approved"
                      ? "Verified Telebirr / CBE transfer..."
                      : "Reference ID not found or receipt unclear..."
                  }
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0A1628] text-sm text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setReviewProof(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className={`px-4 py-2 rounded-xl text-white text-xs font-bold disabled:opacity-50 cursor-pointer ${
                    reviewProof.decision === "approved"
                      ? "bg-emerald-600 hover:bg-emerald-700"
                      : "bg-red-600 hover:bg-red-700"
                  }`}
                >
                  {submitting
                    ? "Saving..."
                    : reviewProof.decision === "approved"
                      ? "Confirm & Credit"
                      : "Reject Proof"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Clear & Select History Modal */}
      {clearModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => !clearSubmitting && setClearModalOpen(false)}
        >
          <div
            className="w-full max-w-lg bg-white dark:bg-[#0F1D32] text-slate-900 dark:text-slate-100 rounded-3xl border border-rose-300 dark:border-rose-900 shadow-2xl p-6 space-y-5 my-8"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-start justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-500">
                  <Eraser className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                    Clear & Select History
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Clear deposit, transfer, withdrawal, and game records without leaving any trace
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={clearSubmitting}
                onClick={() => setClearModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100 dark:hover:text-white dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleClearHistorySubmit} className="space-y-4">
              {/* Scope Selection */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-2">
                  Scope
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setClearScope("all");
                      setClearUserId("");
                    }}
                    className={`py-2 px-3 rounded-xl border text-xs font-bold text-left transition-colors cursor-pointer ${
                      clearScope === "all"
                        ? "border-rose-500 bg-rose-500/10 text-rose-700 dark:text-rose-300 ring-2 ring-rose-500/30"
                        : "border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0A1628] text-slate-700 dark:text-slate-300"
                    }`}
                  >
                    <div>All Players (Global)</div>
                    <div className="text-[10px] font-normal text-slate-500">
                      Clears across entire platform
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setClearScope("user")}
                    className={`py-2 px-3 rounded-xl border text-xs font-bold text-left transition-colors cursor-pointer ${
                      clearScope === "user"
                        ? "border-rose-500 bg-rose-500/10 text-rose-700 dark:text-rose-300 ring-2 ring-rose-500/30"
                        : "border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0A1628] text-slate-700 dark:text-slate-300"
                    }`}
                  >
                    <div>Specific Player</div>
                    <div className="text-[10px] font-normal text-slate-500">
                      Filter by player ID
                    </div>
                  </button>
                </div>

                {clearScope === "user" && (
                  <div className="mt-2.5">
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Target Player ID (5-digit or Telegram ID)
                    </label>
                    <input
                      type="number"
                      required
                      value={clearUserId}
                      onChange={(e) => setClearUserId(e.target.value)}
                      placeholder="e.g. 5282"
                      className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0A1628] text-xs font-mono font-bold text-slate-900 dark:text-white"
                    />
                  </div>
                )}
              </div>

              {/* What to Clear Checkboxes */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                    Select History to Clear
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setClearDeposit(true);
                        setClearWithdrawal(true);
                        setClearTransfer(true);
                        setClearGameHistory(true);
                        setClearPaymentProofs(true);
                        setClearBonus(true);
                      }}
                      className="text-[11px] text-rose-600 dark:text-rose-400 font-semibold hover:underline cursor-pointer"
                    >
                      Select All
                    </button>
                    <span className="text-slate-400">•</span>
                    <button
                      type="button"
                      onClick={() => {
                        setClearDeposit(true);
                        setClearWithdrawal(true);
                        setClearTransfer(true);
                        setClearGameHistory(false);
                        setClearPaymentProofs(false);
                        setClearBonus(false);
                      }}
                      className="text-[11px] text-slate-500 font-semibold hover:underline cursor-pointer"
                    >
                      Wallet Only
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <label className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0A1628] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={clearDeposit}
                      onChange={(e) => setClearDeposit(e.target.checked)}
                      className="rounded text-rose-600"
                    />
                    <div>
                      <div className="font-bold text-slate-900 dark:text-white">Deposit History</div>
                      <div className="text-[10px] text-slate-500">Telebirr & CBE deposits</div>
                    </div>
                  </label>

                  <label className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0A1628] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={clearWithdrawal}
                      onChange={(e) => setClearWithdrawal(e.target.checked)}
                      className="rounded text-rose-600"
                    />
                    <div>
                      <div className="font-bold text-slate-900 dark:text-white">Withdrawal History</div>
                      <div className="text-[10px] text-slate-500">Payout requests & logs</div>
                    </div>
                  </label>

                  <label className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0A1628] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={clearTransfer}
                      onChange={(e) => setClearTransfer(e.target.checked)}
                      className="rounded text-rose-600"
                    />
                    <div>
                      <div className="font-bold text-slate-900 dark:text-white">Transfer History</div>
                      <div className="text-[10px] text-slate-500">Peer-to-peer transfers</div>
                    </div>
                  </label>

                  <label className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0A1628] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={clearGameHistory}
                      onChange={(e) => setClearGameHistory(e.target.checked)}
                      className="rounded text-rose-600"
                    />
                    <div>
                      <div className="font-bold text-slate-900 dark:text-white">Game History</div>
                      <div className="text-[10px] text-slate-500">Bingo rounds & wins</div>
                    </div>
                  </label>

                  <label className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0A1628] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={clearPaymentProofs}
                      onChange={(e) => setClearPaymentProofs(e.target.checked)}
                      className="rounded text-rose-600"
                    />
                    <div>
                      <div className="font-bold text-slate-900 dark:text-white">Payment Proofs</div>
                      <div className="text-[10px] text-slate-500">Uploaded receipt slips</div>
                    </div>
                  </label>

                  <label className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0A1628] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={clearBonus}
                      onChange={(e) => setClearBonus(e.target.checked)}
                      className="rounded text-rose-600"
                    />
                    <div>
                      <div className="font-bold text-slate-900 dark:text-white">Bonus & Rewards</div>
                      <div className="text-[10px] text-slate-500">Referral reward records</div>
                    </div>
                  </label>
                </div>
              </div>

              {/* Silent Cleared Notice */}
              <div className="p-3.5 rounded-xl bg-slate-100 dark:bg-[#0A1628] border border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                <strong>No Player Notification:</strong> As requested, players will <strong>not</strong> see any message or trace of cleared history. Their wallet and game history tabs will simply show a clean, empty state.
              </div>

              {/* Actions */}
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  disabled={clearSubmitting}
                  onClick={() => setClearModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    clearSubmitting ||
                    (!clearDeposit &&
                      !clearWithdrawal &&
                      !clearTransfer &&
                      !clearGameHistory &&
                      !clearPaymentProofs &&
                      !clearBonus)
                  }
                  className="px-5 py-2.5 rounded-xl bg-red-700 hover:bg-red-800 text-white text-xs font-bold flex items-center gap-2 disabled:opacity-50 cursor-pointer shadow-sm"
                >
                  {clearSubmitting ? (
                    <>
                      <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      <span>Clearing...</span>
                    </>
                  ) : (
                    <>
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Permanently Clear Selected History</span>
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

export default AdminTransactionsPage;
