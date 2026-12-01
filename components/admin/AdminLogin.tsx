import React, { useState, useEffect } from "react";
import { Shield, Lock, Mail, Eye, EyeOff, ArrowRight, AlertCircle, ArrowLeft } from "lucide-react";
import { supabase } from "../../services/supabaseClient";
import {
  adminLoginWithCredentials,
  adminLoginWithSupabaseToken,
  getAdminAuthStatus,
} from "../../services/adminApi";
import type { AdminDataMode, AdminSessionUser } from "../../types/admin";

interface AdminLoginProps {
  onSuccess: (admin: AdminSessionUser, dataMode: AdminDataMode) => void;
}

const AdminLogin: React.FC<AdminLoginProps> = ({ onSuccess }) => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [authModeInfo, setAuthModeInfo] = useState<{
    dataMode: AdminDataMode;
    supabaseConfigured: boolean;
  } | null>(null);

  useEffect(() => {
    getAdminAuthStatus()
      .then((info) => setAuthModeInfo(info))
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const result = await adminLoginWithCredentials(email.trim(), password);
      onSuccess(result.admin, result.dataMode);
    } catch (err) {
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
      className="min-h-screen w-full bg-[#0A1628] text-white flex flex-col items-center justify-center p-4 sm:p-6"
      style={{ fontFamily: "'Plus Jakarta Sans', 'Inter', sans-serif" }}
    >
      <div className="w-full max-w-md">
        {/* Branding Header */}
        <div className="flex flex-col items-center text-center mb-8">
          <div className="w-14 h-14 rounded-2xl bg-[#111E33] border border-yellow-400/40 flex items-center justify-center mb-4 shadow-lg">
            <div className="flex font-black text-xl italic tracking-tighter">
              <span className="text-green-500">E</span>
              <span className="text-yellow-400">L</span>
              <span className="text-red-500">B</span>
            </div>
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white">
            <span className="text-green-500">ETHIO</span>
            <span className="text-yellow-400">LOTTORY</span>{" "}
            <span className="text-red-500">BINGO</span>
          </h1>
          <p className="text-xs font-medium text-slate-400 mt-1.5 flex items-center gap-1.5">
            <Shield className="w-3.5 h-3.5 text-yellow-400" />
            Operations & Security Admin Portal
          </p>
        </div>

        {/* White Card Login Form */}
        <div className="bg-white text-slate-900 rounded-2xl border border-slate-200 p-7 sm:p-8 shadow-2xl">
          <div className="mb-6">
            <h2 className="text-xl font-bold text-slate-900">Administrator Sign In</h2>
            <p className="text-xs text-slate-500 mt-1">
              Every session is verified on the server against role-based permissions.
            </p>
          </div>

          {error && (
            <div className="mb-5 p-3.5 rounded-xl bg-red-50 border border-red-200 flex items-start gap-2.5 text-xs text-red-700 font-medium">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="admin-email"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Admin Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="admin-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@ethiolottorybingo.com"
                  className="w-full h-11 pl-10 pr-4 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900 focus:ring-2 focus:ring-yellow-400/50"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="admin-password"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="admin-password"
                  type={showPassword ? "text" : "password"}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full h-11 pl-10 pr-11 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900 focus:ring-2 focus:ring-yellow-400/50"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label="Toggle password visibility"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full h-11 bg-[#FACC15] hover:bg-yellow-400 text-[#0A1628] font-bold text-sm rounded-xl transition-colors flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
            >
              <span>{loading ? "Verifying credentials..." : "Sign In to Admin Portal"}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          {supabase && authModeInfo?.supabaseConfigured && (
            <div className="mt-4 pt-4 border-t border-slate-200">
              <button
                type="button"
                disabled={loading}
                onClick={handleSupabaseSessionLogin}
                className="w-full h-10 bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold text-xs rounded-xl transition-colors"
              >
                Continue with Active Supabase Auth Session
              </button>
            </div>
          )}

          {authModeInfo && !authModeInfo.supabaseConfigured && (
            <div className="mt-5 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1.5">
              <div className="font-bold">Local Fallback Mode (Supabase Service Key Unset)</div>
              <p className="text-[11px] leading-relaxed text-amber-800">
                Running with in-memory demo records until <code className="font-mono">SUPABASE_SERVICE_ROLE_KEY</code> is added. Default local admin:{" "}
                <span className="font-mono font-semibold">admin@ethiolottorybingo.com</span> /{" "}
                <span className="font-mono font-semibold">Admin@Ethio2026!</span>
              </p>
              <button
                type="button"
                onClick={() => {
                  setEmail("admin@ethiolottorybingo.com");
                  setPassword("Admin@Ethio2026!");
                }}
                className="text-[11px] font-bold text-slate-900 underline hover:text-amber-950"
              >
                Fill local demo credentials
              </button>
            </div>
          )}
        </div>

        <div className="mt-6 flex items-center justify-center">
          <a
            href="/"
            className="text-xs font-medium text-slate-400 hover:text-yellow-400 transition-colors inline-flex items-center gap-1.5"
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
