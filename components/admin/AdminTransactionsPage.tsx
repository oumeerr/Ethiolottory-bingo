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
} from "lucide-react";
import {
  fetchAdminTransactions,
  reconcileAdminTransaction,
  reviewAdminPaymentProof,
} from "../../services/adminApi";
import type {
  AdminPaymentProofRecord,
  AdminTransactionRecord,
  AdminTransactionsResponse,
} from "../../types/admin";
import { PaginationBar, StatusLabel } from "./AdminCharts";

interface AdminTransactionsPageProps {
  canReconcile: boolean;
}

const AdminTransactionsPage: React.FC<AdminTransactionsPageProps> = ({ canReconcile }) => {
  const [data, setData] = useState<AdminTransactionsResponse | null>(null);
  const [typeFilter, setTypeFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionBanner, setActionBanner] = useState<string | null>(null);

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

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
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
      setError(err instanceof Error ? err.message : "Failed to load transactions.");
    } finally {
      setLoading(false);
    }
  }, [typeFilter, statusFilter, debouncedSearch, page]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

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
      await reconcileAdminTransaction(reconcileTx.id, {
        status: reconcileStatus,
        note: reconcileNote.trim() || undefined,
        creditUserOnConfirm,
      });
      setActionBanner(`Transaction ${reconcileTx.id} updated to ${reconcileStatus}.`);
      setReconcileTx(null);
      await loadData();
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
      setActionBanner(
        `Payment proof ${reviewProof.proof.ref_id} marked as ${reviewProof.decision}.${creditedMsg}`,
      );
      setReviewProof(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to review payment proof.");
    } finally {
      setSubmitting(false);
    }
  };

  const summary = data?.summary;
  const txPage = data?.transactions;
  const paymentProofs = data?.paymentProofs || [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white tracking-tight">
            Transactions & Reconciliation
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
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
        <div className="bg-white rounded-2xl border border-red-200 p-4 text-sm text-red-700 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {actionBanner && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl px-4 py-3 text-xs font-semibold text-emerald-800 flex items-center justify-between">
          <span>{actionBanner}</span>
          <button type="button" onClick={() => setActionBanner(null)} className="text-emerald-700">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 text-slate-900">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Confirmed Volume</span>
            <Wallet className="w-4 h-4 text-slate-400" />
          </div>
          <div className="text-2xl font-extrabold font-mono tabular-nums mt-2">
            {(summary?.totalVolume ?? 0).toLocaleString()} ETB
          </div>
          <div className="text-xs text-slate-500 mt-1">Completed ledger entries</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 text-slate-900">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Pending Reconciliation</span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-extrabold font-mono tabular-nums mt-2">
            {summary?.pendingCount ?? 0}
          </div>
          <div className="text-xs text-slate-500 mt-1 tabular-nums">
            {(summary?.pendingAmount ?? 0).toLocaleString()} ETB awaiting action
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 text-slate-900">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Confirmed Count</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-extrabold font-mono tabular-nums mt-2">
            {(summary?.confirmedCount ?? 0).toLocaleString()}
          </div>
          <div className="text-xs text-slate-500 mt-1">Settled records</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 text-slate-900">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Failed / Rejected</span>
            <XCircle className="w-4 h-4 text-red-500" />
          </div>
          <div className="text-2xl font-extrabold font-mono tabular-nums mt-2">
            {(summary?.failedCount ?? 0).toLocaleString()}
          </div>
          <div className="text-xs text-slate-500 mt-1">Declined or errored entries</div>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 text-slate-900 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tx ID, player ID, username, or external ref..."
            className="w-full pl-9 pr-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-yellow-400 focus:border-slate-900"
          />
        </div>

        <select
          value={typeFilter}
          onChange={(e) => {
            setTypeFilter(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 bg-white"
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
          className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 bg-white"
        >
          <option value="all">All Statuses</option>
          <option value="pending">Pending</option>
          <option value="completed">Completed</option>
          <option value="failed">Failed</option>
        </select>
      </div>

      {/* Transactions Table */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden text-slate-900">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">Transaction Ledger</h3>
          <span className="text-xs text-slate-500 tabular-nums">
            {txPage?.total ?? 0} total entries
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3.5 px-5">Transaction / Ref</th>
                <th className="py-3.5 px-4">Player</th>
                <th className="py-3.5 px-4">Type & Provider</th>
                <th className="py-3.5 px-4 text-right">Amount</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4">Audit</th>
                <th className="py-3.5 px-5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading && !txPage ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400 text-xs">
                    Loading transactions...
                  </td>
                </tr>
              ) : !txPage || txPage.items.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-500 text-xs">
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
                  return (
                    <tr key={tx.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 px-5">
                        <div className="font-mono text-xs font-semibold text-slate-900">
                          {tx.id}
                        </div>
                        <div className="text-xs text-slate-500 font-mono">
                          {tx.external_ref ? `Ref: ${tx.external_ref}` : "Internal ledger"}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-slate-900 text-xs">
                          {tx.username || `Player_${tx.user_id}`}
                        </div>
                        <div className="text-xs text-slate-500 font-mono">ID: {tx.user_id}</div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="text-xs font-semibold uppercase text-slate-800">
                          {tx.type.replace("_", " ")}
                        </div>
                        <div className="text-xs text-slate-500">
                          {tx.payment_provider || "Platform Wallet"}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums font-bold text-slate-900">
                        {tx.amount.toLocaleString()} ETB
                      </td>
                      <td className="py-3.5 px-4">
                        <StatusLabel tone={statusTone} label={tx.status} />
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-500">
                        <div>{new Date(tx.created_at).toLocaleString()}</div>
                        {tx.reconciled_by && (
                          <div className="text-[11px] text-slate-400">
                            By {tx.reconciled_by}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        {canReconcile ? (
                          <button
                            type="button"
                            onClick={() => openReconcileModal(tx)}
                            className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-800 whitespace-nowrap cursor-pointer"
                          >
                            Reconcile
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">Read-only</span>
                        )}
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
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden text-slate-900">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileCheck2 className="w-4 h-4 text-slate-500" />
            <h3 className="text-sm font-bold text-slate-900">Payment Proofs Queue</h3>
          </div>
          <span className="text-xs text-slate-500 tabular-nums">
            {paymentProofs.length} submissions
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3.5 px-5">Player</th>
                <th className="py-3.5 px-4">Provider & Ref</th>
                <th className="py-3.5 px-4 text-right">Amount</th>
                <th className="py-3.5 px-4">Notes & Receipt</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-5 text-right">Review</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {paymentProofs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500 text-xs">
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
                    <tr key={proof.id} className="hover:bg-slate-50/80">
                      <td className="py-3.5 px-5">
                        <div className="font-semibold text-xs text-slate-900">{proof.username}</div>
                        <div className="text-xs text-slate-500 font-mono">ID: {proof.user_id}</div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="text-xs font-semibold uppercase text-slate-800">
                          {proof.provider}
                        </div>
                        <div className="text-xs font-mono text-slate-600">{proof.ref_id}</div>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums font-bold text-slate-900">
                        {proof.amount.toLocaleString()} ETB
                      </td>
                      <td className="py-3.5 px-4 max-w-xs">
                        <div className="text-xs text-slate-700 truncate">
                          {proof.notes || "No note attached"}
                        </div>
                        {proof.receipt_filename && (
                          <div className="text-[11px] text-slate-400 font-mono truncate">
                            {proof.receipt_filename}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <StatusLabel tone={tone} label={proof.status} />
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        {canReconcile && proof.status === "pending" ? (
                          <div className="inline-flex items-center gap-2">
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
                              className="px-2.5 py-1 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 text-xs font-semibold cursor-pointer disabled:opacity-50"
                            >
                              Reject
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">
                            {proof.reviewed_by ? `By ${proof.reviewed_by}` : "Reviewed"}
                          </span>
                        )}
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
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-md shadow-2xl text-slate-900 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">Reconcile Transaction</h3>
                <p className="text-xs text-slate-500 font-mono mt-0.5">{reconcileTx.id}</p>
              </div>
              <button
                type="button"
                onClick={() => setReconcileTx(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleReconcileSubmit} className="p-6 space-y-4">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-500">Player</span>
                  <span className="font-semibold text-slate-900">
                    {reconcileTx.username || reconcileTx.user_id}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Type / Amount</span>
                  <span className="font-bold font-mono text-slate-900">
                    {reconcileTx.type.toUpperCase()} · {reconcileTx.amount.toLocaleString()} ETB
                  </span>
                </div>
                {reconcileTx.external_ref && (
                  <div className="flex justify-between">
                    <span className="text-slate-500">External Ref</span>
                    <span className="font-mono text-slate-900">{reconcileTx.external_ref}</span>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Updated Status
                </label>
                <select
                  value={reconcileStatus}
                  onChange={(e) =>
                    setReconcileStatus(e.target.value as "completed" | "failed" | "pending")
                  }
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 bg-white"
                >
                  <option value="completed">Completed (Confirmed)</option>
                  <option value="pending">Pending</option>
                  <option value="failed">Failed / Rejected</option>
                </select>
              </div>

              {reconcileTx.type === "deposit" &&
                reconcileTx.status !== "completed" &&
                reconcileStatus === "completed" && (
                  <label className="flex items-start gap-2.5 text-xs text-slate-700 bg-amber-50 border border-amber-200 rounded-xl p-3">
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

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Reconciliation Note (recorded in audit trail)
                </label>
                <textarea
                  rows={3}
                  value={reconcileNote}
                  onChange={(e) => setReconcileNote(e.target.value)}
                  placeholder="Verified against Telebirr / CBE statement..."
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm text-slate-900"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setReconcileTx(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-xl bg-[#0A1628] hover:bg-slate-800 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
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
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-md shadow-2xl text-slate-900 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {reviewProof.decision === "approved"
                    ? "Approve Payment Proof"
                    : "Reject Payment Proof"}
                </h3>
                <p className="text-xs text-slate-500 font-mono mt-0.5">
                  Ref: {reviewProof.proof.ref_id}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReviewProof(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleProofReviewSubmit} className="p-6 space-y-4">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-500">Player</span>
                  <span className="font-semibold text-slate-900">
                    {reviewProof.proof.username} (ID: {reviewProof.proof.user_id})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Provider</span>
                  <span className="font-semibold uppercase text-slate-900">
                    {reviewProof.proof.provider}
                  </span>
                </div>
              </div>

              {reviewProof.decision === "approved" && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Confirmed Deposit Amount (ETB)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={proofAmount}
                      onChange={(e) => setProofAmount(e.target.value)}
                      placeholder="e.g. 500"
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 bg-white font-mono"
                    />
                  </div>

                  <label className="flex items-start gap-2.5 text-xs text-slate-700 bg-emerald-50 border border-emerald-200 rounded-xl p-3">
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
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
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
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm text-slate-900"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setReviewProof(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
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
    </div>
  );
};

export default AdminTransactionsPage;
