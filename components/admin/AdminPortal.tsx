import React, { useEffect, useState } from "react";
import {
  LayoutDashboard,
  Users,
  Gamepad2,
  Wallet,
  FileBarChart2,
  Settings,
  ClipboardList,
  LogOut,
  Menu,
  X,
  ArrowLeft,
  Database,
  RefreshCw,
} from "lucide-react";
import { adminLogout, getAdminSession } from "../../services/adminApi";
import type {
  AdminDataMode,
  AdminPageId,
  AdminPermission,
  AdminSessionUser,
} from "../../types/admin";
import { AdminThemeProvider, AdminThemeToggle } from "./AdminThemeContext";
import AdminLogin from "./AdminLogin";
import AdminOverviewPage from "./AdminOverviewPage";
import AdminUsersPage from "./AdminUsersPage";
import AdminGamesPage from "./AdminGamesPage";
import AdminTransactionsPage from "./AdminTransactionsPage";
import AdminReportsPage from "./AdminReportsPage";
import AdminSettingsPage from "./AdminSettingsPage";
import AdminAuditLogsPage from "./AdminAuditLogsPage";

interface NavItemConfig {
  id: AdminPageId;
  label: string;
  permission: AdminPermission;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItemConfig[] = [
  { id: "overview", label: "Overview", permission: "overview:read", icon: LayoutDashboard },
  { id: "users", label: "Users", permission: "users:read", icon: Users },
  { id: "games", label: "Games", permission: "games:read", icon: Gamepad2 },
  { id: "transactions", label: "Transactions", permission: "transactions:read", icon: Wallet },
  { id: "reports", label: "Reports", permission: "reports:export", icon: FileBarChart2 },
  { id: "settings", label: "Settings", permission: "settings:read", icon: Settings },
  { id: "audit", label: "Audit Logs", permission: "audit:read", icon: ClipboardList },
];

const AdminPortalContent: React.FC = () => {
  const [admin, setAdmin] = useState<AdminSessionUser | null>(null);
  const [dataMode, setDataMode] = useState<AdminDataMode>("local_demo");
  const [checkingSession, setCheckingSession] = useState(true);
  const [activePage, setActivePage] = useState<AdminPageId>("overview");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const verifySession = async () => {
      try {
        const res = await getAdminSession();
        if (!cancelled) {
          setAdmin(res.admin);
          setDataMode(res.dataMode);
        }
      } catch {
        if (!cancelled) {
          setAdmin(null);
        }
      } finally {
        if (!cancelled) {
          setCheckingSession(false);
        }
      }
    };
    void verifySession();
    return () => {
      cancelled = true;
    };
  }, []);

  if (checkingSession) {
    return (
      <div className="min-h-screen bg-slate-100 text-slate-900 dark:bg-[#0A1628] dark:text-white flex items-center justify-center p-6 font-sans transition-colors">
        <div className="flex flex-col items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-sky-50 border border-sky-200 dark:bg-sky-500/10 dark:border-sky-400/30 p-2 flex items-center justify-center">
            <img
              src="/assets/ethiolottory-logo.png"
              alt="ETHIOLOTTORY BINGO"
              className="w-full h-full object-contain"
            />
          </div>
          <p className="text-xs font-semibold tracking-wider uppercase text-slate-500 dark:text-slate-400">
            Verifying administrator session...
          </p>
        </div>
      </div>
    );
  }

  if (!admin) {
    return (
      <AdminLogin
        onSuccess={(sessionAdmin, mode) => {
          setAdmin(sessionAdmin);
          setDataMode(mode);
          setActivePage("overview");
        }}
      />
    );
  }

  const hasPermission = (perm: AdminPermission) =>
    admin.permissions.includes(perm);

  const visibleNavItems = NAV_ITEMS.filter((item) => hasPermission(item.permission));
  const currentNav =
    visibleNavItems.find((n) => n.id === activePage) || visibleNavItems[0];
  const resolvedPage = currentNav?.id || "overview";

  const handleLogout = async () => {
    await adminLogout();
    setAdmin(null);
  };

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full bg-white border-r border-slate-200 text-slate-900 dark:bg-[#0F1D32] dark:border-slate-800 dark:text-white transition-colors">
      {/* Brand */}
      <div className="px-5 py-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-sky-50 border border-sky-200 dark:bg-sky-500/10 dark:border-sky-400/30 p-1.5 flex items-center justify-center shrink-0">
            <img
              src="/assets/ethiolottory-logo.png"
              alt="ETHIOLOTTORY BINGO"
              className="w-full h-full object-contain"
            />
          </div>
          <div className="leading-tight">
            <div className="text-sm font-black italic tracking-tight uppercase text-sky-600 dark:text-sky-400">
              ETHIOLOTTORY <span className="text-sky-500 dark:text-sky-300">BINGO</span>
            </div>
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Admin Console
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto p-3 space-y-1">
        {visibleNavItems.map((item) => {
          const Icon = item.icon;
          const isActive = resolvedPage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActivePage(item.id);
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                isActive
                  ? "bg-[#FACC15] text-[#0A1628] font-bold shadow-sm"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-white"
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${
                  isActive ? "text-[#0A1628]" : "text-slate-400 dark:text-slate-400"
                }`}
              />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Footer Session Controls */}
      <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
        <div className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 dark:bg-[#0A1628] dark:border-slate-800">
          <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
            {admin.fullName}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate font-mono">
            {admin.email}
          </div>
          <div className="text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-yellow-400 mt-1">
            Role: {admin.role}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <a
            href="/"
            className="px-3 py-2 rounded-xl border border-slate-300 hover:border-slate-400 hover:bg-slate-50 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:hover:border-slate-500 dark:hover:bg-slate-800/40 dark:text-slate-200 flex items-center justify-center gap-1.5 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Player App
          </a>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="px-3 py-2 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-xs font-semibold text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:hover:bg-red-500/20 dark:text-red-300 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div
      className="min-h-screen bg-slate-100 text-slate-900 dark:bg-[#0A1628] dark:text-white flex transition-colors"
      style={{ fontFamily: "'Plus Jakarta Sans', Inter, sans-serif" }}
    >
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[260px] shrink-0 sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-[270px] max-w-[85vw] h-full">{renderSidebarContent()}</div>
          <div
            className="flex-1 bg-slate-950/60 dark:bg-slate-950/75"
            onClick={() => setMobileMenuOpen(false)}
          />
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 bg-white/95 border-b border-slate-200 dark:bg-[#0F1D32]/95 dark:border-slate-800 backdrop-blur-md px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4 transition-colors">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-xl bg-slate-100 border border-slate-200 text-slate-700 dark:bg-[#0A1628] dark:border-slate-700 dark:text-slate-200"
              aria-label="Open admin navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div>
              <h1 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white tracking-tight">
                {currentNav?.label || "Overview"}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5">
            <AdminThemeToggle />
            <button
              type="button"
              onClick={() => setRefreshTick((k) => k + 1)}
              title="Refresh admin data"
              className="px-3 py-1.5 rounded-xl bg-slate-100 border border-slate-200 hover:border-sky-400 text-xs font-semibold text-sky-700 dark:bg-[#0A1628] dark:border-slate-700 dark:hover:border-sky-400/60 dark:text-sky-300 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <div
              className={`px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 ${
                dataMode === "supabase_live"
                  ? "bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-950/60 dark:border-emerald-500/40 dark:text-emerald-300"
                  : "bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-950/60 dark:border-yellow-400/40 dark:text-yellow-300"
              }`}
            >
              <Database className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">
                {dataMode === "supabase_live"
                  ? "Live Supabase PostgreSQL"
                  : "Local In-Memory Demo Store"}
              </span>
            </div>
          </div>
        </header>

        {/* Active Page Canvas */}
        <main
          className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto"
          key={`${resolvedPage}-${refreshTick}`}
        >
          {resolvedPage === "overview" && (
            <AdminOverviewPage
              onNavigate={setActivePage}
              canReconcile={hasPermission("transactions:reconcile")}
              canVerifyUsers={
                hasPermission("users:write") || hasPermission("transactions:reconcile")
              }
            />
          )}
          {resolvedPage === "users" && <AdminUsersPage admin={admin} />}
          {resolvedPage === "games" && <AdminGamesPage admin={admin} />}
          {resolvedPage === "transactions" && (
            <AdminTransactionsPage
              canReconcile={hasPermission("transactions:reconcile")}
              canVerifyUsers={
                hasPermission("users:write") || hasPermission("transactions:reconcile")
              }
            />
          )}
          {resolvedPage === "reports" && <AdminReportsPage />}
          {resolvedPage === "settings" && <AdminSettingsPage />}
          {resolvedPage === "audit" && <AdminAuditLogsPage />}
        </main>
      </div>
    </div>
  );
};

const AdminPortal: React.FC = () => (
  <AdminThemeProvider>
    <AdminPortalContent />
  </AdminThemeProvider>
);

export default AdminPortal;
