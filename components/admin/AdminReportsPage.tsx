import React, { useCallback, useEffect, useState } from "react";
import { Download, RefreshCw, AlertCircle, FileSpreadsheet, Calendar } from "lucide-react";
import { fetchAdminReport } from "../../services/adminApi";
import type { AdminReportResponse } from "../../types/admin";

const todayIso = () => new Date().toISOString().slice(0, 10);
const thirtyDaysAgoIso = () =>
  new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);

const AdminReportsPage: React.FC = () => {
  const [reportType, setReportType] = useState<"financial" | "users" | "games" | "otp">(
    "financial",
  );
  const [dateFrom, setDateFrom] = useState(thirtyDaysAgoIso);
  const [dateTo, setDateTo] = useState(todayIso);
  const [report, setReport] = useState<AdminReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchAdminReport({
        type: reportType,
        dateFrom,
        dateTo,
      });
      setReport(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate report.");
    } finally {
      setLoading(false);
    }
  }, [reportType, dateFrom, dateTo]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  const handleDownloadCsv = () => {
    if (!report) return;
    const blob = new Blob([report.csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute(
      "download",
      `ethiolottory-${report.reportType}-${report.dateFrom}-to-${report.dateTo}.csv`,
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const summaryEntries = report ? Object.entries(report.summary) : [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
            Operational Reports
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Filter platform datasets by date range and export sanitized CSV reports for reconciliation & audits.
          </p>
        </div>
        <button
          type="button"
          onClick={handleDownloadCsv}
          disabled={!report || loading}
          className="px-4 py-2 rounded-xl bg-[#FACC15] hover:bg-yellow-400 text-[#0A1628] text-xs font-bold inline-flex items-center gap-2 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          Export CSV
        </button>
      </div>

      {/* Controls */}
      <div className="bg-white dark:bg-[#0F1D32] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 text-slate-900 dark:text-slate-100 flex flex-wrap items-end gap-4 transition-colors">
        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
            Report Dataset
          </label>
          <select
            value={reportType}
            onChange={(e) =>
              setReportType(e.target.value as "financial" | "users" | "games" | "otp")
            }
            className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-white dark:bg-[#0A1628]"
          >
            <option value="financial">Financial Transactions</option>
            <option value="users">Registered Players</option>
            <option value="games">Completed Bingo Rounds</option>
            <option value="otp">OTP Verification Events</option>
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
            From Date
          </label>
          <div className="relative">
            <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="date"
              value={dateFrom}
              max={dateTo}
              onChange={(e) => setDateFrom(e.target.value)}
              className="pl-8 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-mono text-slate-800 dark:text-slate-100 bg-white dark:bg-[#0A1628] dark:[color-scheme:dark]"
            />
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
            To Date
          </label>
          <div className="relative">
            <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="date"
              value={dateTo}
              min={dateFrom}
              onChange={(e) => setDateTo(e.target.value)}
              className="pl-8 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-mono text-slate-800 dark:text-slate-100 bg-white dark:bg-[#0A1628] dark:[color-scheme:dark]"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadReport()}
          disabled={loading}
          className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-[#FACC15] hover:bg-slate-800 dark:hover:bg-yellow-400 text-white dark:text-[#0A1628] text-xs font-semibold dark:font-bold inline-flex items-center gap-2 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          Run Query
        </button>
      </div>

      {error && (
        <div className="bg-white dark:bg-[#0F1D32] rounded-2xl border border-red-200 dark:border-red-500/30 p-4 text-sm text-red-700 dark:text-red-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Summary Strip */}
      {summaryEntries.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {summaryEntries.map(([key, val]) => (
            <div
              key={key}
              className="bg-white dark:bg-[#0F1D32] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 text-slate-900 dark:text-slate-100 transition-colors"
            >
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {key.replace(/_/g, " ")}
              </div>
              <div className="text-2xl font-extrabold font-mono tabular-nums mt-2 text-slate-900 dark:text-white">
                {typeof val === "number" ? val.toLocaleString() : val}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Preview Table */}
      <div className="bg-white dark:bg-[#0F1D32] rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden text-slate-900 dark:text-slate-100 transition-colors">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-slate-500 dark:text-slate-400" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Report Preview</h3>
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {report?.rows.length ?? 0} rows ({dateFrom} to {dateTo})
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0B1526] text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {(report?.columns || []).map((col) => (
                  <th key={col} className="py-3.5 px-4 whitespace-nowrap">
                    {col.replace(/_/g, " ")}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {loading && !report ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400 dark:text-slate-500">
                    Generating report...
                  </td>
                </tr>
              ) : !report || report.rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={Math.max(1, report?.columns.length || 1)}
                    className="py-12 text-center text-slate-500 dark:text-slate-400"
                  >
                    No records found inside {dateFrom} – {dateTo}.
                  </td>
                </tr>
              ) : (
                report.rows.slice(0, 100).map((row, idx) => (
                  <tr
                    key={idx}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors"
                  >
                    {report.columns.map((col) => (
                      <td
                        key={col}
                        className="py-3 px-4 font-mono text-slate-800 dark:text-slate-200 whitespace-nowrap"
                      >
                        {String(row[col] ?? "-")}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default AdminReportsPage;
