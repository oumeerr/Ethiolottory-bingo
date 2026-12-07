import React, { useEffect, useState } from "react";
import { RefreshCw, AlertCircle, Users, Gamepad2, Wallet, ShieldCheck } from "lucide-react";
import { fetchAdminOverview } from "../../services/adminApi";
import type { AdminOverviewResponse, AdminPageId } from "../../types/admin";
import { AdminBarChart, StatusLabel } from "./AdminCharts";

interface AdminOverviewPageProps {
  onNavigate: (page: AdminPageId) => void;
}

const AdminOverviewPage: React.FC<AdminOverviewPageProps> = ({ onNavigate }) => {
  const [data, setData] = useState<AdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOverview = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchAdminOverview();
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load overview metrics.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadOverview();
  }, []);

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
