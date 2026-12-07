import React, { useEffect, useState } from "react";
import { User, DBTable } from "../types";
import { isAuthorizedAdminOrOwner } from "../config";
import { adminLoginWithCredentials, getAdminSession } from "../services/adminApi";
import { safeReadJson } from "../lib/safeJson";

interface SqlAdminViewProps {
  user: User;
}

const MOCK_SCHEMAS: DBTable[] = [
  { name: "profiles", columns: ["id", "telegram_id", "username", "balance", "bonus_balance"] },
  { name: "transactions", columns: ["id", "user_id", "amount", "type", "status", "created_at"] },
  { name: "game_history", columns: ["id", "winner_id", "prize_amount", "card_id", "created_at"] },
  { name: "current_stakes", columns: ["id", "card_id", "user_id", "created_at"] },
];

const SqlAdminView: React.FC<SqlAdminViewProps> = ({ user }) => {
  const adminIdentifier = (user.email || user.phone || user.mobile || "").trim();
  const canAccess = isAuthorizedAdminOrOwner(user.email, user.phone || user.mobile);

  const [query, setQuery] = useState("SELECT * FROM profiles LIMIT 10;");
  const [results, setResults] = useState<Record<string, unknown>[]>([]);
  const [columns, setColumns] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<"query" | "schema">("query");
  const [hasAdminSession, setHasAdminSession] = useState<boolean | null>(null);
  const [adminPassword, setAdminPassword] = useState("");
  const [unlocking, setUnlocking] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);

  useEffect(() => {
    if (!canAccess) return;
    let cancelled = false;
    getAdminSession()
      .then((res) => {
        if (!cancelled) {
          setHasAdminSession(Boolean(res.admin));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setHasAdminSession(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [canAccess]);

  const handleUnlockSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminIdentifier || !adminPassword.trim()) return;
    setUnlocking(true);
    setUnlockError(null);
    try {
      await adminLoginWithCredentials(adminIdentifier, adminPassword);
      setHasAdminSession(true);
      setAdminPassword("");
    } catch (err) {
      setUnlockError(
        err instanceof Error ? err.message : "Failed to verify admin credentials.",
      );
    } finally {
      setUnlocking(false);
    }
  };

  const executeQuery = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/sql/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ query }),
      });
      const data = await safeReadJson<{
        error?: string;
        result?: Array<Record<string, unknown>>;
      }>(response);
      if (response.status === 401 || response.status === 403) {
        setHasAdminSession(false);
        throw new Error(data.error || "Admin verification required.");
      }
      if (!response.ok) throw new Error(data.error || "Failed to execute query");

      setResults(data.result || []);
      if (data.result && data.result.length > 0) {
        setColumns(Object.keys(data.result[0]));
      } else {
        setColumns([]);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "An unknown error occurred");
      setResults([]);
      setColumns([]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSelectTable = (tableName: string) => {
    setQuery(`SELECT * FROM ${tableName} LIMIT 20;`);
    setActiveTab("query");
  };

  if (!canAccess) {
    return (
      <div className="flex flex-col items-center justify-center h-full p-8 text-center text-red-500">
        <i className="fas fa-lock text-4xl mb-4 opacity-50"></i>
        <h2 className="font-black uppercase tracking-widest text-lg">Access Denied</h2>
        <p className="text-sm opacity-70 mt-2">
          SQL Admin is restricted to authorized Owner and Admin accounts only.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full bg-hb-bg overflow-y-auto px-4 py-6 animation-fade-in pb-32">
      <div className="flex items-center gap-3 mb-6">
        <div className="w-10 h-10 rounded-xl bg-hb-gold/10 flex items-center justify-center border border-hb-gold/20 text-hb-gold shadow-inner">
          <i className="fas fa-database text-lg"></i>
        </div>
        <div>
          <h2 className="font-black text-xl italic tracking-tight uppercase line-clamp-1">
            Database Admin
          </h2>
          <p className="text-[10px] font-bold text-hb-muted uppercase tracking-[0.2em]">
            Owner & Admin SQL Interface
          </p>
        </div>
      </div>

      {hasAdminSession === false && (
        <form
          onSubmit={handleUnlockSession}
          className="mb-5 p-4 rounded-xl bg-[#121212] border border-hb-gold/30 space-y-3"
        >
          <div className="text-xs font-bold text-hb-gold uppercase tracking-wider">
            Verify Admin Password to Unlock SQL Execution
          </div>
          <p className="text-[11px] text-hb-muted">
            Signed in as <span className="font-mono text-white">{adminIdentifier}</span>
          </p>
          {unlockError && <p className="text-xs text-red-400 font-semibold">{unlockError}</p>}
          <div className="flex gap-2">
            <input
              type="password"
              required
              minLength={6}
              value={adminPassword}
              onChange={(e) => setAdminPassword(e.target.value)}
              placeholder="Enter admin portal password..."
              className="flex-1 h-10 px-3 rounded-lg bg-black border border-hb-border text-xs text-white focus:outline-none focus:border-hb-gold"
            />
            <button
              type="submit"
              disabled={unlocking}
              className="px-4 h-10 rounded-lg bg-hb-gold text-black text-xs font-black uppercase tracking-wider disabled:opacity-50"
            >
              {unlocking ? "Verifying..." : "Unlock"}
            </button>
          </div>
        </form>
      )}

      <div className="flex bg-[#121212] p-1 rounded-xl border border-hb-border mb-4">
        <button
          onClick={() => setActiveTab("query")}
          className={`flex-1 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all ${activeTab === "query" ? "bg-hb-surface text-hb-gold shadow-sm" : "text-hb-muted hover:text-white"}`}
        >
          <i className="fas fa-terminal mr-2"></i> Query Editor
        </button>
        <button
          onClick={() => setActiveTab("schema")}
          className={`flex-1 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all ${activeTab === "schema" ? "bg-hb-surface text-hb-gold shadow-sm" : "text-hb-muted hover:text-white"}`}
        >
          <i className="fas fa-project-diagram mr-2"></i> Schema Explorer
        </button>
      </div>

      {activeTab === "query" ? (
        <div className="flex flex-col gap-2">
          <div className="p-4 bg-[#121212] rounded-xl border border-hb-border">
            <textarea
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="w-full h-32 bg-transparent text-hb-muted font-mono text-xs border-0 outline-none"
            />
            <button
              onClick={executeQuery}
              disabled={isLoading}
              className="mt-2 w-full py-2 bg-hb-gold text-black font-black uppercase text-[10px] rounded-lg tracking-widest"
            >
              {isLoading ? "Executing..." : "Execute Query"}
            </button>
          </div>
          <div className="p-4 bg-[#121212] rounded-xl border border-hb-border">
            {error && <p className="text-red-500 text-xs mb-2">{error}</p>}
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-hb-muted">
                <thead>
                  <tr>
                    {columns.map((col) => (
                      <th key={col} className="text-left p-2 border-b border-hb-border">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {results.map((row, i) => (
                    <tr key={i}>
                      {columns.map((col) => (
                        <td key={col} className="p-2 border-b border-hb-border">
                          {String(row[col])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <div className="p-4 bg-[#121212] rounded-xl border border-hb-border">
          {MOCK_SCHEMAS.map((table) => (
            <div
              key={table.name}
              className="py-2 cursor-pointer hover:text-white"
              onClick={() => handleSelectTable(table.name)}
            >
              <span className="font-bold">{table.name}</span>
              <p className="text-xs text-hb-muted">{table.columns.join(", ")}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default SqlAdminView;
