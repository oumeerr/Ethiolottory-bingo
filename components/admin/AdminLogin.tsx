import React, { useState, useEffect } from "react";
import { Shield, Lock, Mail, Eye, EyeOff, ArrowRight, AlertCircle, ArrowLeft, KeyRound } from "lucide-react";
import { supabase } from "../../services/supabaseClient";
import {
  AdminApiError,
  adminClaimFirstRun,
  adminLoginWithCredentials,
  adminLoginWithSupabaseToken,
  getAdminAuthStatus,
} from "../../services/adminApi";
import type { AdminDataMode, AdminSessionUser } from "../../types/admin";
import { AdminThemeToggle } from "./AdminThemeContext";

interface AdminLoginProps {
  onSuccess: (admin: AdminSessionUser, dataMode: AdminDataMode) => void;
}

const AdminLogin: React.FC<AdminLoginProps> = ({ onSuccess }) => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [setupMode, setSetupMode] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [authModeInfo, setAuthModeInfo] = useState<{
    dataMode: AdminDataMode;
    supabaseConfigured: boolean;
    needsSetup: boolean;
  } | null>(null);

  useEffect(() => {
    getAdminAuthStatus()
      .then((info) => {
        setAuthModeInfo(info);
        if (info.needsSetup) {
          setSetupMode(true);
        }
      })
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      if (setupMode) {
        if (password.length < 6) {
          throw new Error("Password must be at least 6 characters.");
        }
        if (password !== confirmPassword) {
          throw new Error("Passwords do not match.");
        }
        const result = await adminClaimFirstRun(email.trim(), password);
        onSuccess(result.admin, result.dataMode);
      } else {
        const result = await adminLoginWithCredentials(email.trim(), password);
        onSuccess(result.admin, result.dataMode);
      }
    } catch (err) {
      if (err instanceof AdminApiError && err.needsSetup) {
        setSetupMode(true);
      }
      setError(err instanceof Error ? err.message : "Failed to verify admin session.");
    } finally {
      setLoading(false);
    }
  };

  const handleSupabaseSessionLogin = async () => {
    if (!supabase) return;
    setLoading(true);
    setError(null);
    try {
      const { data } = await supabase.auth.getSession();
      const accessToken = data.session?.access_token;
      if (!accessToken) {
        throw new Error("No active Supabase Auth session found in this browser.");
      }
      const result = await adminLoginWithSupabaseToken(accessToken);
      onSuccess(result.admin, result.dataMode);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Supabase session verification failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="min-h-screen w-full bg-slate-100 text-slate-900 dark:bg-[#0A1628] dark:text-white flex flex-col items-center justify-center p-4 sm:p-6 relative transition-colors"
      style={{ fontFamily: "'Plus Jakarta Sans', 'Inter', sans-serif" }}
    >
      {/* Top-Right Theme Toggle */}
      <div className="absolute top-4 right-4 sm:top-6 sm:right-6">
        <AdminThemeToggle />
      </div>

      <div className="w-full max-w-md">
        {/* Branding Header */}
        <div className="flex flex-col items-center text-center mb-8">
          <div className="w-16 h-16 rounded-2xl bg-sky-50 border border-sky-200 dark:bg-sky-500/10 dark:border-sky-400/30 p-2 flex items-center justify-center mb-4 shadow-lg">
            <img
              src="/assets/ethiolottory-logo.png"
              alt="ETHIOLOTTORY BINGO"
              className="w-full h-full object-contain"
            />
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-sky-600 dark:text-sky-400">
            ETHIOLOTTORY <span className="text-sky-500 dark:text-sky-300">BINGO</span>
          </h1>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mt-1.5 flex items-center gap-1.5">
            <Shield className="w-3.5 h-3.5 text-amber-500 dark:text-yellow-400" />
            Operations & Security Admin Portal
          </p>
        </div>

        {/* Login / First-Run Setup Card */}
        <div className="bg-white text-slate-900 border border-slate-200 dark:bg-[#0F1D32] dark:text-white dark:border-slate-800 rounded-2xl p-7 sm:p-8 shadow-2xl transition-colors">
          <div className="mb-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                {setupMode ? "First-Run Admin Setup" : "Administrator Sign In"}
              </h2>
              {authModeInfo?.needsSetup && (
                <button
                  type="button"
                  onClick={() => {
                    setSetupMode((prev) => !prev);
                    setError(null);
                  }}
                  className="text-xs font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white underline"
                >
                  {setupMode ? "Sign In Instead" : "Set Password"}
                </button>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {setupMode
                ? "Set your Super Admin password once to initialize and lock the Admin Portal."
                : "Every session is verified on the server against role-based permissions."}
            </p>
          </div>

          {error && (
            <div className="mb-5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 dark:bg-red-950/50 dark:border-red-500/40 dark:text-red-300 flex items-start gap-2.5 text-xs font-medium">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="admin-email"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Admin Email or Phone
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="admin-email"
                  type="text"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="oumerguye09@gmail.com or 0950842537"
                  className="w-full h-11 pl-10 pr-4 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900 focus:ring-2 focus:ring-yellow-400/50 dark:border-slate-700 dark:bg-[#0A1628] dark:text-white dark:placeholder:text-slate-500 dark:focus:border-yellow-400"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="admin-password"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
              >
                {setupMode ? "Choose Admin Password (6+ chars)" : "Password"}
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="admin-password"
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full h-11 pl-10 pr-11 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900 focus:ring-2 focus:ring-yellow-400/50 dark:border-slate-700 dark:bg-[#0A1628] dark:text-white dark:placeholder:text-slate-500 dark:focus:border-yellow-400"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label="Toggle password visibility"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 p-1"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {setupMode && (
              <div>
                <label
                  htmlFor="admin-confirm-password"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Confirm Admin Password
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="admin-confirm-password"
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full h-11 pl-10 pr-4 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900 focus:ring-2 focus:ring-yellow-400/50 dark:border-slate-700 dark:bg-[#0A1628] dark:text-white dark:placeholder:text-slate-500 dark:focus:border-yellow-400"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full h-11 bg-[#FACC15] hover:bg-yellow-400 text-[#0A1628] font-bold text-sm rounded-xl transition-colors flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
            >
              <span>
                {loading
                  ? setupMode
                    ? "Setting up Admin Portal..."
                    : "Verifying credentials..."
                  : setupMode
                    ? "Claim Super Admin & Sign In"
                    : "Sign In to Admin Portal"}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          {!setupMode && supabase && authModeInfo?.supabaseConfigured && (
            <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                disabled={loading}
                onClick={handleSupabaseSessionLogin}
                className="w-full h-10 bg-slate-100 hover:bg-slate-200 text-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-100 font-semibold text-xs rounded-xl transition-colors"
              >
                Continue with Active Supabase Auth Session
              </button>
            </div>
          )}

          {authModeInfo && !authModeInfo.supabaseConfigured && (
            <div className="mt-5 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 dark:bg-amber-950/40 dark:border-amber-500/30 dark:text-amber-200 text-xs space-y-1">
              <div className="font-bold">Local Preview Mode</div>
              <p className="text-[11px] leading-relaxed text-amber-800 dark:text-amber-300/90">
                Running with in-memory data until <code className="font-mono">SUPABASE_SERVICE_ROLE_KEY</code> is configured. Set <code className="font-mono">ADMIN_BOOTSTRAP_PASSWORD</code> in Secrets or claim your password above.
              </p>
            </div>
          )}
        </div>

        <div className="mt-6 flex items-center justify-center">
          <a
            href="/"
            className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-yellow-400 transition-colors inline-flex items-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Return to EthioLottoryBingo Player App
          </a>
        </div>
      </div>
    </div>
  );
};

export default AdminLogin;
