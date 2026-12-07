import React, { useCallback, useEffect, useState } from "react";
import { Search, RefreshCw, AlertCircle, ShieldAlert } from "lucide-react";
import { fetchAdminAuditLogs } from "../../services/adminApi";
import type { AdminAuditLogRecord, PaginatedResponse } from "../../types/admin";
import { PaginationBar } from "./AdminCharts";

const AdminAuditLogsPage: React.FC = () => {
  const [data, setData] = useState<PaginatedResponse<AdminAuditLogRecord> | null>(null);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [actionFilter, setActionFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchAdminAuditLogs({
        search: debouncedSearch,
        action: actionFilter,
        page,
        pageSize: 20,
      });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load audit logs.");
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, actionFilter, page]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
            Administrative Audit Logs
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Immutable security trail of admin sign-ins, user moderation, transaction reconciliations, and RBAC changes.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadLogs()}
          disabled={loading}
          className="px-4 py-2 rounded-xl bg-[#FACC15] hover:bg-yellow-400 text-[#0A1628] text-xs font-bold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh Trail
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white dark:bg-[#0F1D32] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 text-slate-900 dark:text-slate-100 flex flex-wrap items-center gap-3 transition-colors">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search actor email, action, target type, or record ID..."
            className="w-full pl-9 pr-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0A1628] text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-yellow-400 focus:border-slate-900 dark:focus:border-yellow-400"
          />
        </div>

        <select
          value={actionFilter}
          onChange={(e) => {
            setActionFilter(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-[#0A1628]"
        >
          <option value="all">All Action Categories</option>
          <option value="admin.">Admin Auth & Roles</option>
          <option value="user.">User Moderation</option>
          <option value="transaction.">Transaction Reconciliation</option>
          <option value="payment_proof.">Payment Proofs</option>
          <option value="games.">Lobby & Game Controls</option>
        </select>
      </div>

      {error && (
        <div className="bg-white dark:bg-[#0F1D32] rounded-2xl border border-red-200 dark:border-red-500/30 p-4 text-sm text-red-700 dark:text-red-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Table */}
      <div className="bg-white dark:bg-[#0F1D32] rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden text-slate-900 dark:text-slate-100 transition-colors">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-slate-500 dark:text-slate-400" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Recorded Events
            </h3>
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {data?.total ?? 0} entries
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0B1526] text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="py-3.5 px-5">Timestamp</th>
                <th className="py-3.5 px-4">Actor</th>
                <th className="py-3.5 px-4">Action</th>
                <th className="py-3.5 px-4">Affected Record</th>
                <th className="py-3.5 px-4">Details</th>
                <th className="py-3.5 px-5 text-right">IP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {loading && !data ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400 dark:text-slate-500">
                    Loading audit trail...
                  </td>
                </tr>
              ) : !data || data.items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-500 dark:text-slate-400">
                    No audit log entries recorded for this filter yet.
                  </td>
                </tr>
              ) : (
                data.items.map((log) => (
                  <tr
                    key={log.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 align-top transition-colors"
                  >
                    <td className="py-3.5 px-5 font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {new Date(log.created_at).toLocaleString()}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {log.actor_email}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 uppercase">
                        {log.actor_role}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-mono font-semibold text-slate-900 dark:text-sky-300">
                      {log.action}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-slate-700 dark:text-slate-300">
                      {log.target_type}:{log.target_id}
                    </td>
                    <td className="py-3.5 px-4 max-w-xs">
                      <code className="text-[11px] font-mono text-slate-600 dark:text-slate-400 break-all">
                        {Object.keys(log.details || {}).length > 0
                          ? JSON.stringify(log.details)
                          : "{}"}
                      </code>
                    </td>
                    <td className="py-3.5 px-5 text-right font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {log.ip_address || "-"}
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
    </div>
  );
};

export default AdminAuditLogsPage;
