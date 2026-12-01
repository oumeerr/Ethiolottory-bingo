import React, { useEffect, useState, useCallback } from "react";
import { ShieldAlert, CheckCircle2 } from "lucide-react";
import { fetchAdminOtpMonitoring } from "../../services/adminApi";
import type { AdminOtpMonitoringResponse } from "../../types/admin";
import { AdminBarChart, PaginationBar, StatusLabel } from "./AdminCharts";

const AdminOtpPage: React.FC = () => {
  const [statusFilter, setStatusFilter] = useState("all");
  const [providerFilter, setProviderFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<AdminOtpMonitoringResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOtp = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchAdminOtpMonitoring({
        status: statusFilter,
        provider: providerFilter,
        page,
        pageSize: 12,
      });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load OTP metrics.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, providerFilter, page]);

  useEffect(() => {
    void loadOtp();
  }, [loadOtp]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-white tracking-tight">
          OTP Verification Monitoring
        </h2>
        <p className="text-xs text-slate-400 mt-0.5">
          Track Vonage Verify delivery health, request volume, and failure rates. Plaintext OTP codes and API credentials are never stored or exposed.
        </p>
      </div>

      {/* Provider Banner */}
      {data && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 text-slate-900 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {data.providerStatus.vonageConfigured ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            ) : (
              <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0" />
            )}
            <div>
              <div className="text-sm font-bold text-slate-900">
                Active OTP Provider:{" "}
                {data.providerStatus.vonageConfigured
                  ? `Vonage Verify (${data.providerStatus.brandName})`
                  : "Local Fallback Mode (Vonage Secrets Unset)"}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                {data.providerStatus.vonageConfigured
                  ? "Vonage Verify API keys are loaded strictly on the server."
                  : "Configure VONAGE_API_KEY and VONAGE_API_SECRET in Vercel / server env to dispatch live SMS."}
              </div>
            </div>
          </div>
          <StatusLabel
            tone={data.providerStatus.vonageConfigured ? "success" : "warning"}
            label={data.providerStatus.vonageConfigured ? "Vonage Connected" : "Fallback Mode"}
          />
        </div>
      )}

      {/* Metrics Row */}
      {data && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 text-slate-900">
            <div className="text-xs font-semibold text-slate-500">Total Requests</div>
            <div className="text-2xl font-extrabold font-mono tabular-nums mt-1.5">
              {data.metrics.totalRequests.toLocaleString()}
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-5 text-slate-900">
            <div className="text-xs font-semibold text-slate-500">Requests (24h)</div>
            <div className="text-2xl font-extrabold font-mono tabular-nums mt-1.5">
              {data.metrics.requests24h.toLocaleString()}
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-5 text-slate-900">
            <div className="text-xs font-semibold text-slate-500">Verified Count</div>
            <div className="text-2xl font-extrabold font-mono tabular-nums text-emerald-700 mt-1.5">
              {data.metrics.verifiedCount.toLocaleString()}
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-5 text-slate-900">
            <div className="text-xs font-semibold text-slate-500">Failure Rate</div>
            <div className="text-2xl font-extrabold font-mono tabular-nums text-red-700 mt-1.5">
              {data.metrics.failureRatePercent}%
            </div>
          </div>
        </div>
      )}

      {data && (
        <AdminBarChart
          title="OTP Verification Outcomes (Last 7 Days)"
          subtitle="Verified vs failed verification attempts (anonymized)"
          data={data.hourlySeries}
          primaryLabel="Verified"
          secondaryLabel="Failed"
          primaryColor="#16A34A"
          secondaryColor="#DC2626"
        />
      )}

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 text-slate-900 flex flex-wrap items-center gap-3">
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="h-10 px-3 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 bg-white"
        >
          <option value="all">All Event Statuses</option>
          <option value="requested">Requested</option>
          <option value="verified">Verified</option>
          <option value="failed">Failed</option>
          <option value="expired">Expired</option>
        </select>

        <select
          value={providerFilter}
          onChange={(e) => {
            setProviderFilter(e.target.value);
            setPage(1);
          }}
          className="h-10 px-3 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 bg-white"
        >
          <option value="all">All Providers</option>
          <option value="vonage">Vonage Verify</option>
          <option value="local_fallback">Local Fallback</option>
        </select>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-xs text-red-700 font-medium">
          {error}
        </div>
      )}

      {/* Events Table */}
      <div className="bg-white rounded-2xl border border-slate-200 text-slate-900 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3.5 px-5">Masked Recipient</th>
                <th className="py-3.5 px-4">Provider</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4">Diagnostic</th>
                <th className="py-3.5 px-5 text-right">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {loading && !data ? (
                [1, 2, 3].map((r) => (
                  <tr key={r}>
                    <td colSpan={5} className="py-4 px-5">
                      <div className="h-5 bg-slate-100 rounded animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : !data || data.events.items.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-xs text-slate-500">
                    No OTP telemetry events recorded yet.
                  </td>
                </tr>
              ) : (
                data.events.items.map((evt) => (
                  <tr key={evt.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3.5 px-5 font-mono text-xs font-semibold text-slate-900 tabular-nums">
                      {evt.masked_recipient}
                    </td>
                    <td className="py-3.5 px-4 text-xs font-medium text-slate-700">
                      {evt.provider === "vonage" ? "Vonage Verify" : "Local Fallback"}
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusLabel
                        tone={
                          evt.status === "verified"
                            ? "success"
                            : evt.status === "requested"
                              ? "warning"
                              : "danger"
                        }
                        label={evt.status}
                      />
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-500">
                      {evt.error_code ? `${evt.error_code}: ${evt.error_summary || ""}` : "—"}
                    </td>
                    <td className="py-3.5 px-5 text-right font-mono text-xs tabular-nums text-slate-500">
                      {new Date(evt.created_at).toLocaleString()}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {data && (
          <PaginationBar
            page={data.events.page}
            totalPages={data.events.totalPages}
            total={data.events.total}
            pageSize={data.events.pageSize}
            onPageChange={setPage}
          />
        )}
      </div>
    </div>
  );
};

export default AdminOtpPage;
