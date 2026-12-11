import React, { useCallback, useEffect, useState } from "react";
import {
  RefreshCw,
  AlertCircle,
  Shield,
  UserPlus,
  CheckCircle2,
  XCircle,
  SlidersHorizontal,
  Clock,
  Lock,
} from "lucide-react";
import {
  createAdminMember,
  fetchAdminSettings,
  updateAdminMember,
  updateAdminWithdrawalSchedule,
} from "../../services/adminApi";
import type { AdminRole, AdminSettingsResponse } from "../../types/admin";

const ROLE_OPTIONS: AdminRole[] = [
  "super_admin",
  "admin",
  "finance_ops",
  "support_agent",
  "auditor",
];

const AdminSettingsPage: React.FC = () => {
  const [data, setData] = useState<AdminSettingsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const [newEmail, setNewEmail] = useState("");
  const [newFullName, setNewFullName] = useState("");
  const [newRole, setNewRole] = useState<AdminRole>("support_agent");
  const [saving, setSaving] = useState(false);

  const [schedMode, setSchedMode] = useState<"scheduled" | "closed">("scheduled");
  const [schedStartTime, setSchedStartTime] = useState("08:00");
  const [schedEndTime, setSchedEndTime] = useState("20:00");
  const [savingSchedule, setSavingSchedule] = useState(false);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchAdminSettings();
      setData(res);
      if (res.withdrawalSchedule) {
        setSchedMode(res.withdrawalSchedule.mode);
        setSchedStartTime(res.withdrawalSchedule.startTime);
        setSchedEndTime(res.withdrawalSchedule.endTime);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load admin settings.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const isSuperAdmin = data?.currentAdmin.role === "super_admin";
  const canManageSchedule = Boolean(
    data?.currentAdmin.permissions.includes("transactions:reconcile") ||
      data?.currentAdmin.permissions.includes("settings:write"),
  );

  const handleSaveSchedule = async (
    overrideMode?: "scheduled" | "closed",
    overrideStart?: string,
    overrideEnd?: string,
  ) => {
    if (!canManageSchedule || savingSchedule) return;
    const nextMode = overrideMode || schedMode;
    const nextStart = overrideStart || schedStartTime;
    const nextEnd = overrideEnd || schedEndTime;

    setSavingSchedule(true);
    setError(null);
    setBanner(null);
    try {
      const res = await updateAdminWithdrawalSchedule({
        mode: nextMode,
        startTime: nextStart,
        endTime: nextEnd,
      });
      setSchedMode(res.withdrawalSchedule.mode);
      setSchedStartTime(res.withdrawalSchedule.startTime);
      setSchedEndTime(res.withdrawalSchedule.endTime);
      setBanner(
        res.withdrawalSchedule.mode === "closed"
          ? "Withdrawals are now CLOSED always for all players."
          : `Withdrawal schedule synced (${res.withdrawalSchedule.windowLabel}). Withdrawals automatically open and close depending on this set time.`,
      );
      await loadSettings();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save withdrawal schedule.");
    } finally {
      setSavingSchedule(false);
    }
  };

  const handleCreateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin) return;
    setSaving(true);
    setError(null);
    setBanner(null);
    try {
      await createAdminMember({
        email: newEmail.trim(),
        full_name: newFullName.trim(),
        role: newRole,
      });
      setNewEmail("");
      setNewFullName("");
      setBanner("Administrator added and recorded in audit logs.");
      await loadSettings();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add admin member.");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (id: string, currentActive: boolean) => {
    if (!isSuperAdmin) return;
    setSaving(true);
    setError(null);
    setBanner(null);
    try {
      await updateAdminMember(id, { is_active: !currentActive });
      setBanner(`Admin status updated to ${!currentActive ? "active" : "disabled"}.`);
      await loadSettings();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update admin status.");
    } finally {
      setSaving(false);
    }
  };

  const handleRoleChange = async (id: string, role: AdminRole) => {
    if (!isSuperAdmin) return;
    setSaving(true);
    setError(null);
    setBanner(null);
    try {
      await updateAdminMember(id, { role });
      setBanner(`Administrator role updated to ${role}.`);
      await loadSettings();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to change role.");
    } finally {
      setSaving(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="bg-white dark:bg-[#0F1D32] rounded-2xl border border-slate-200 dark:border-slate-800 p-6 h-40 animate-pulse" />
        <div className="bg-white dark:bg-[#0F1D32] rounded-2xl border border-slate-200 dark:border-slate-800 p-6 h-64 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
            Settings, Roles & Configuration
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Manage RBAC administrator access, inspect server-side environment status, and review EthioLottoryBingo platform rules.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadSettings()}
          disabled={loading}
          className="px-4 py-2 rounded-xl bg-[#FACC15] hover:bg-yellow-400 text-[#0A1628] text-xs font-bold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh Status
        </button>
      </div>

      {error && (
        <div className="bg-white dark:bg-[#0F1D32] rounded-2xl border border-red-200 dark:border-red-500/30 p-4 text-sm text-red-700 dark:text-red-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {banner && (
        <div className="bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-500/30 rounded-2xl px-4 py-3 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
          {banner}
        </div>
      )}

      {data && (
        <>
          {/* Current Admin + Integration Readiness */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-[#0F1D32] rounded-2xl border border-slate-200 dark:border-slate-800 p-6 text-slate-900 dark:text-slate-100 transition-colors">
              <div className="flex items-center gap-2 mb-4">
                <Shield className="w-4 h-4 text-slate-600 dark:text-sky-400" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Signed-In Administrator
                </h3>
              </div>
              <dl className="grid grid-cols-2 gap-4 text-xs">
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Full Name</dt>
                  <dd className="font-semibold text-slate-900 dark:text-white mt-0.5">
                    {data.currentAdmin.fullName}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Email</dt>
                  <dd className="font-mono text-slate-900 dark:text-slate-200 mt-0.5">
                    {data.currentAdmin.email}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Assigned Role</dt>
                  <dd className="font-mono font-bold text-slate-900 dark:text-yellow-400 uppercase mt-0.5">
                    {data.currentAdmin.role}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Session Expires</dt>
                  <dd className="font-mono text-slate-700 dark:text-slate-300 mt-0.5">
                    {new Date(data.currentAdmin.expiresAt).toLocaleString()}
                  </dd>
                </div>
              </dl>
              <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                  Granted Permissions ({data.currentAdmin.permissions.length})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {data.currentAdmin.permissions.map((perm) => (
                    <span
                      key={perm}
                      className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-[#0A1628] border border-transparent dark:border-slate-700 text-slate-700 dark:text-slate-300 font-mono text-[11px]"
                    >
                      {perm}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="bg-white dark:bg-[#0F1D32] rounded-2xl border border-slate-200 dark:border-slate-800 p-6 text-slate-900 dark:text-slate-100 transition-colors">
              <div className="flex items-center gap-2 mb-4">
                <SlidersHorizontal className="w-4 h-4 text-slate-600 dark:text-sky-400" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Server Environment Readiness
                </h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                Secrets stay strictly server-side; only boolean configuration status is reported.
              </p>
              <div className="space-y-2.5 text-xs">
                {[
                  {
                    label: "Supabase Project URL",
                    ok: data.services.supabaseUrlConfigured,
                  },
                  {
                    label: "Supabase Anon Key",
                    ok: data.services.supabaseAnonConfigured,
                  },
                  {
                    label: "Supabase Service-Role Key (Server-Only)",
                    ok: data.services.supabaseServiceRoleConfigured,
                  },

                  {
                    label: "Gemini Support API Key (Server-Only)",
                    ok: data.services.geminiServerConfigured,
                  },
                  {
                    label: "Admin Session HMAC Secret (>= 16 chars)",
                    ok: data.services.adminSessionSecretConfigured,
                  },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800 last:border-0"
                  >
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      {item.label}
                    </span>
                    {item.ok ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Configured
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-400">
                        <XCircle className="w-3.5 h-3.5" /> Missing / Fallback
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Withdrawal Window Control (Auto Open/Close by Set Time or Close Always) */}
          <div className="bg-white dark:bg-[#0F1D32] rounded-2xl border border-slate-200 dark:border-slate-800 p-6 text-slate-900 dark:text-slate-100 transition-colors">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-slate-600 dark:text-yellow-400" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Withdrawal Window & Auto-Close Schedule
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Withdrawals automatically open and close depending on this set time (EAT) or stay closed always.
                  </p>
                </div>
              </div>
              {data.withdrawalSchedule && (
                <div className="flex items-center gap-2">
                  <span
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold uppercase ${
                      data.withdrawalSchedule.isOpen
                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                        : "bg-red-500/15 text-red-700 dark:text-red-400"
                    }`}
                  >
                    {data.withdrawalSchedule.isOpen ? "Currently OPEN" : "Currently CLOSED"}
                  </span>
                  <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                    {data.withdrawalSchedule.currentTimeLabel}
                  </span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400 mb-1">
                  Control Mode
                </label>
                <select
                  value={schedMode}
                  disabled={!canManageSchedule || savingSchedule}
                  onChange={(e) => setSchedMode(e.target.value as "scheduled" | "closed")}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs bg-white dark:bg-[#0A1628] text-slate-900 dark:text-white"
                >
                  <option value="scheduled">Depend on Set Time (Auto)</option>
                  <option value="closed">Close Withdrawal Always</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400 mb-1">
                  Open Time (EAT)
                </label>
                <input
                  type="time"
                  value={schedStartTime}
                  disabled={!canManageSchedule || savingSchedule || schedMode === "closed"}
                  onChange={(e) => setSchedStartTime(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-mono bg-white dark:bg-[#0A1628] text-slate-900 dark:text-white disabled:opacity-50"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400 mb-1">
                  Close Time (EAT)
                </label>
                <input
                  type="time"
                  value={schedEndTime}
                  disabled={!canManageSchedule || savingSchedule || schedMode === "closed"}
                  onChange={(e) => setSchedEndTime(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-mono bg-white dark:bg-[#0A1628] text-slate-900 dark:text-white disabled:opacity-50"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!canManageSchedule || savingSchedule}
                  onClick={() => void handleSaveSchedule()}
                  className="px-4 py-2 rounded-xl bg-[#FACC15] hover:bg-yellow-400 text-[#0A1628] text-xs font-bold whitespace-nowrap disabled:opacity-50 cursor-pointer"
                >
                  {savingSchedule ? "Saving..." : "Save Schedule"}
                </button>
                <button
                  type="button"
                  disabled={!canManageSchedule || savingSchedule}
                  onClick={() =>
                    void handleSaveSchedule(
                      schedMode === "closed" ? "scheduled" : "closed",
                    )
                  }
                  className={`px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50 cursor-pointer ${
                    schedMode === "closed"
                      ? "bg-emerald-600 hover:bg-emerald-500 text-white"
                      : "bg-red-600 hover:bg-red-500 text-white"
                  }`}
                >
                  <Lock className="w-3.5 h-3.5" />
                  {schedMode === "closed" ? "Re-open Schedule" : "Close Always"}
                </button>
              </div>
            </div>

            {canManageSchedule && (
              <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
                <span className="text-slate-500 dark:text-slate-400 font-semibold">Presets:</span>
                <button
                  type="button"
                  disabled={savingSchedule}
                  onClick={() => {
                    setSchedMode("scheduled");
                    setSchedStartTime("08:00");
                    setSchedEndTime("20:00");
                    void handleSaveSchedule("scheduled", "08:00", "20:00");
                  }}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#0A1628] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-semibold hover:border-yellow-400"
                >
                  Open 8:00 AM – 8:00 PM (Close 8 PM – 8 AM)
                </button>
                <button
                  type="button"
                  disabled={savingSchedule}
                  onClick={() => {
                    setSchedMode("scheduled");
                    setSchedStartTime("08:00");
                    setSchedEndTime("15:00");
                    void handleSaveSchedule("scheduled", "08:00", "15:00");
                  }}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#0A1628] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-semibold hover:border-yellow-400"
                >
                  Open 8:00 AM – 3:00 PM
                </button>
              </div>
            )}
          </div>

          {/* Platform Rules Summary */}
          <div className="bg-white dark:bg-[#0F1D32] rounded-2xl border border-slate-200 dark:border-slate-800 p-6 text-slate-900 dark:text-slate-100 transition-colors">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-4">
              EthioLottoryBingo Active Platform Rules
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 text-xs">
              <div>
                <div className="text-slate-500 dark:text-slate-400">Payment Channels</div>
                <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
                  {data.platformRules.depositProviders.join(" & ")}
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">Official Payout Wallet</div>
                <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">
                  {data.platformRules.payoutPhone}
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">
                  Deposit / Withdrawal Limits
                </div>
                <div className="font-mono font-semibold text-slate-900 dark:text-white mt-0.5">
                  {data.platformRules.minDepositEtb}–
                  {(data.platformRules.maxDepositEtb ?? 5000).toLocaleString()} /{" "}
                  {data.platformRules.minWithdrawalEtb}–
                  {(data.platformRules.maxWithdrawalEtb ?? 10000).toLocaleString()} ETB
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">Withdrawal Window</div>
                <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
                  {data.platformRules.withdrawalHours}
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">
                  Welcome / Invite Bonus
                </div>
                <div className="font-mono font-semibold text-slate-900 dark:text-white mt-0.5">
                  {data.platformRules.newUserBonusEtb} / {data.platformRules.inviteBonusEtb} ETB
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">Bonus Unlock Rule</div>
                <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
                  Deposit + {data.platformRules.bonusMinWinsAfterDeposit} wins
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">
                  House Fee / Transfer Fee
                </div>
                <div className="font-mono font-semibold text-slate-900 dark:text-white mt-0.5">
                  {data.platformRules.houseFeePercent}% / {data.platformRules.transferFeePercent}%
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">Lobby Countdown</div>
                <div className="font-mono font-semibold text-slate-900 dark:text-white mt-0.5">
                  {data.platformRules.roundSeconds}s shared cycle
                </div>
              </div>
            </div>
          </div>

          {/* Admin Team RBAC Table */}
          <div className="bg-white dark:bg-[#0F1D32] rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden text-slate-900 dark:text-slate-100 transition-colors">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Administrator Accounts & RBAC
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isSuperAdmin
                    ? "As super_admin, you can add operators, reassign roles, or deactivate accounts."
                    : "Only super_admin accounts can create or modify administrator roles."}
                </p>
              </div>
            </div>

            {isSuperAdmin && (
              <form
                onSubmit={handleCreateAdmin}
                className="p-4 bg-slate-50 dark:bg-[#0B1526] border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-end gap-3"
              >
                <div className="flex-1 min-w-[180px]">
                  <label className="block text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400 mb-1">
                    Email
                  </label>
                  <input
                    type="email"
                    required
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder="operator@ethiolottory.com"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs bg-white dark:bg-[#0A1628] text-slate-900 dark:text-white"
                  />
                </div>
                <div className="flex-1 min-w-[160px]">
                  <label className="block text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400 mb-1">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={newFullName}
                    onChange={(e) => setNewFullName(e.target.value)}
                    placeholder="Abebe Kebede"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs bg-white dark:bg-[#0A1628] text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400 mb-1">
                    Role
                  </label>
                  <select
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value as AdminRole)}
                    className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold bg-white dark:bg-[#0A1628] text-slate-900 dark:text-white"
                  >
                    {ROLE_OPTIONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-[#0A1628] dark:bg-[#FACC15] hover:bg-slate-800 dark:hover:bg-yellow-400 text-white dark:text-[#0A1628] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  Add Admin
                </button>
              </form>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0B1526] text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <th className="py-3.5 px-5">Admin</th>
                    <th className="py-3.5 px-4">Role</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-4">Last Login</th>
                    <th className="py-3.5 px-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {data.teamMembers.map((member) => (
                    <tr
                      key={member.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      <td className="py-3.5 px-5">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {member.full_name}
                        </div>
                        <div className="font-mono text-slate-500 dark:text-slate-400">
                          {member.email}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        {isSuperAdmin ? (
                          <select
                            value={member.role}
                            disabled={saving}
                            onChange={(e) =>
                              void handleRoleChange(member.id, e.target.value as AdminRole)
                            }
                            className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0A1628] text-slate-900 dark:text-white font-mono text-xs font-semibold"
                          >
                            {ROLE_OPTIONS.map((r) => (
                              <option key={r} value={r}>
                                {r}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                            {member.role}
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`font-semibold ${
                            member.is_active
                              ? "text-emerald-700 dark:text-emerald-400"
                              : "text-red-700 dark:text-red-400"
                          }`}
                        >
                          {member.is_active ? "Active" : "Disabled"}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-slate-500 dark:text-slate-400 font-mono">
                        {member.last_login_at
                          ? new Date(member.last_login_at).toLocaleString()
                          : "Never"}
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        {isSuperAdmin && member.id !== data.currentAdmin.id ? (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => void handleToggleActive(member.id, member.is_active)}
                            className="px-3 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0A1628] hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                          >
                            {member.is_active ? "Disable" : "Activate"}
                          </button>
                        ) : (
                          <span className="text-slate-400 dark:text-slate-500">
                            {member.id === data.currentAdmin.id ? "Current session" : "-"}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default AdminSettingsPage;
