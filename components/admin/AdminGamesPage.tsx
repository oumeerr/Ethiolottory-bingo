import React, { useEffect, useState, useCallback } from "react";
import { Search, RotateCcw, Eye, X } from "lucide-react";
import { fetchAdminGames, resetLobbyStakes } from "../../services/adminApi";
import type {
  AdminCompletedGameItem,
  AdminGamesResponse,
  AdminSessionUser,
} from "../../types/admin";
import { PaginationBar, StatusLabel } from "./AdminCharts";
import { useAdminTheme } from "./AdminThemeContext";
import CalledNumbersMiniTable from "../CalledNumbersMiniTable";

interface AdminGamesPageProps {
  admin: AdminSessionUser;
}

const AdminGamesPage: React.FC<AdminGamesPageProps> = ({ admin }) => {
  const { theme } = useAdminTheme();
  const canWrite =
    admin.role === "super_admin" || admin.permissions.includes("games:write");

  const [modeFilter, setModeFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<AdminGamesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedGame, setSelectedGame] = useState<AdminCompletedGameItem | null>(null);
  const [resetting, setResetting] = useState(false);

  const loadGames = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchAdminGames({
        mode: modeFilter,
        search: search.trim(),
        page,
        pageSize: 10,
      });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load games.");
    } finally {
      setLoading(false);
    }
  }, [modeFilter, search, page]);

  useEffect(() => {
    void loadGames();
  }, [loadGames]);

  const handleResetLobby = async () => {
    if (!canWrite) return;
    setResetting(true);
    try {
      await resetLobbyStakes();
      await loadGames();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to reset lobby stakes.");
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
            Games & Card History Audit
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Monitor live lobby rounds, card history, player balances, and house fee (tax) breakdown per stake amount.
          </p>
        </div>

        {canWrite && (
          <button
            type="button"
            disabled={resetting}
            onClick={() => void handleResetLobby()}
            className="px-4 py-2 rounded-xl bg-[#FACC15] hover:bg-yellow-400 text-[#0A1628] text-xs font-bold inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
          >
            <RotateCcw className={`w-3.5 h-3.5 ${resetting ? "animate-spin" : ""}`} />
            Reset Stale Lobby Stakes
          </button>
        )}
      </div>

      {/* Financial Summaries: Total House Fee & Total User Balances */}
      {data && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-gradient-to-br dark:from-slate-900 dark:to-[#0A1628] rounded-2xl border border-slate-200 dark:border-white/10 p-6 text-slate-900 dark:text-white shadow-sm dark:shadow-xl transition-colors">
            <div className="text-xs font-bold uppercase tracking-widest text-amber-600 dark:text-yellow-400 mb-1">
              Total House Fee (Tax) Collected
            </div>
            <div className="text-3xl font-black font-mono tabular-nums text-slate-900 dark:text-white">
              {data.totalHouseFee.toLocaleString()} ETB
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-2">
              Aggregated house commission (20%) across all completed game rounds.
            </p>
          </div>

          <div className="bg-white dark:bg-gradient-to-br dark:from-slate-900 dark:to-[#0A1628] rounded-2xl border border-slate-200 dark:border-white/10 p-6 text-slate-900 dark:text-white shadow-sm dark:shadow-xl transition-colors">
            <div className="text-xs font-bold uppercase tracking-widest text-emerald-600 dark:text-emerald-400 mb-1">
              Total Player Balances (Liability)
            </div>
            <div className="text-3xl font-black font-mono tabular-nums text-slate-900 dark:text-white">
              {data.totalUserBalance.toLocaleString()} ETB
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-2">
              Combined main wallet and bonus balances of all registered players.
            </p>
          </div>
        </div>
      )}

      {/* House Fee (Tax) Breakdown per Stake Amount */}
      {data && data.stakeBreakdown && data.stakeBreakdown.length > 0 && (
        <div className="bg-white dark:bg-[#0F1D32] rounded-2xl border border-slate-200 dark:border-slate-800 p-6 text-slate-900 dark:text-slate-100 transition-colors">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-3">
            House Fee (Tax) Breakdown per Stake Amount
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1526] text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-4">Stake Amount</th>
                  <th className="py-2.5 px-4 text-right">Completed Games</th>
                  <th className="py-2.5 px-4 text-right">Total Pool Volume</th>
                  <th className="py-2.5 px-4 text-right">House Fee Tax (20%)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono">
                {data.stakeBreakdown.map((b) => (
                  <tr
                    key={b.stakeAmount}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/50"
                  >
                    <td className="py-2.5 px-4 font-bold text-slate-900 dark:text-white">
                      {b.stakeAmount} ETB
                    </td>
                    <td className="py-2.5 px-4 text-right">{b.gamesCount}</td>
                    <td className="py-2.5 px-4 text-right">
                      {b.totalPool.toLocaleString()} ETB
                    </td>
                    <td className="py-2.5 px-4 text-right font-semibold text-emerald-700 dark:text-emerald-400">
                      {b.totalHouseFee.toLocaleString()} ETB
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* All Player Balances Table */}
      {data && data.allUsersBalances && data.allUsersBalances.length > 0 && (
        <div className="bg-white dark:bg-[#0F1D32] rounded-2xl border border-slate-200 dark:border-slate-800 p-6 text-slate-900 dark:text-slate-100 transition-colors">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-3">
            All Player Balances ({data.allUsersBalances.length} Users)
          </h3>
          <div className="max-h-64 overflow-y-auto overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-slate-50 dark:bg-[#0B1526] z-10">
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-4">Player ID</th>
                  <th className="py-2.5 px-4">Username</th>
                  <th className="py-2.5 px-4 text-right">Main Balance</th>
                  <th className="py-2.5 px-4 text-right">Bonus Balance</th>
                  <th className="py-2.5 px-4 text-right">Total Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono">
                {data.allUsersBalances.map((u) => (
                  <tr
                    key={u.telegram_id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/50"
                  >
                    <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-white">
                      {u.telegram_id}
                    </td>
                    <td className="py-2.5 px-4 font-sans font-medium text-slate-900 dark:text-slate-200">
                      {u.username || "Player"}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      {u.balance.toLocaleString()} ETB
                    </td>
                    <td className="py-2.5 px-4 text-right text-amber-600 dark:text-yellow-400">
                      {u.bonus_balance.toLocaleString()} ETB
                    </td>
                    <td className="py-2.5 px-4 text-right font-bold text-emerald-700 dark:text-emerald-400">
                      {((u.balance || 0) + (u.bonus_balance || 0)).toLocaleString()} ETB
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Search & Mode Filter */}
      <div className="bg-white dark:bg-[#0F1D32] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 text-slate-900 dark:text-slate-100 flex flex-wrap items-center gap-3 transition-colors">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search winner username, user ID, card # or game ID..."
            className="w-full h-10 pl-10 pr-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0A1628] text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-slate-900 dark:focus:border-yellow-400"
          />
        </div>

        <select
          value={modeFilter}
          onChange={(e) => {
            setModeFilter(e.target.value);
            setPage(1);
          }}
          className="h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-[#0A1628]"
        >
          <option value="all">All Modes</option>
          <option value="classic">Classic (5x5)</option>
          <option value="mini">Mini (3x3)</option>
        </select>
      </div>

      {error && (
        <div className="bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-500/30 rounded-xl p-4 text-xs text-red-700 dark:text-red-300 font-medium">
          {error}
        </div>
      )}

      {/* Completed Games & Min Card History Table */}
      <div className="bg-white dark:bg-[#0F1D32] rounded-2xl border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 overflow-hidden transition-colors">
        <div className="p-4 bg-slate-50 dark:bg-[#0B1526] border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Game Card History & Payout Audit
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Showing completed round card numbers, prize payouts, and house fees (tax).
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1526] text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="py-3.5 px-5">Game ID / Mode</th>
                <th className="py-3.5 px-4">Winner & Card History</th>
                <th className="py-3.5 px-4 text-right">Players</th>
                <th className="py-3.5 px-4 text-right">Prize Payout</th>
                <th className="py-3.5 px-4 text-right">House Fee Tax (20%)</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4">Completed At</th>
                <th className="py-3.5 px-5 text-right">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {loading && !data ? (
                [1, 2, 3].map((r) => (
                  <tr key={r}>
                    <td colSpan={8} className="py-4 px-5">
                      <div className="h-5 bg-slate-100 dark:bg-slate-800 rounded animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : !data || data.completedGames.items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                    No completed game records found.
                  </td>
                </tr>
              ) : (
                data.completedGames.items.map((g) => (
                  <tr
                    key={g.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors"
                  >
                    <td className="py-3.5 px-5">
                      <div className="font-mono text-xs font-semibold text-slate-900 dark:text-white">
                        {g.id.slice(0, 12)}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 uppercase">
                        {g.mode}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {g.winner_username || `Player_${g.winner_id}`}
                      </div>
                      <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                        Card #{g.card_id} · {g.win_numbers?.length || 0} win ·{" "}
                        {g.called_numbers?.length || 0} called
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                      {g.player_count}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                      {g.prize_amount.toLocaleString()} ETB
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {g.house_fee.toLocaleString()} ETB
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusLabel tone="success" label={g.status} />
                    </td>
                    <td className="py-3.5 px-4 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {new Date(g.created_at).toLocaleString()}
                    </td>
                    <td className="py-3.5 px-5 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedGame(g)}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0A1628] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Card History
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {data && (
          <PaginationBar
            page={data.completedGames.page}
            totalPages={data.completedGames.totalPages}
            total={data.completedGames.total}
            pageSize={data.completedGames.pageSize}
            onPageChange={setPage}
          />
        )}
      </div>

      {/* Game Card History & Audit Modal */}
      {selectedGame && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setSelectedGame(null)}
        >
          <div
            className="w-full max-w-lg bg-white dark:bg-[#0F1D32] text-slate-900 dark:text-slate-100 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-2xl space-y-5 transition-colors"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Detailed Card History & Win Audit · Card #{selectedGame.card_id}
                </h3>
                <p className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                  {selectedGame.id}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedGame(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-4 text-xs">
              <div>
                <span className="text-slate-500 dark:text-slate-400">Winner</span>
                <div className="font-bold text-slate-900 dark:text-white mt-0.5">
                  {selectedGame.winner_username} (ID {selectedGame.winner_id})
                </div>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400">
                  Payout / House Fee (Tax)
                </span>
                <div className="font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                  {selectedGame.prize_amount.toLocaleString()} ETB /{" "}
                  {selectedGame.house_fee.toLocaleString()} ETB
                </div>
              </div>
            </div>

            <div>
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                Winning Card Numbers ({selectedGame.win_numbers.length})
              </div>
              <div className="flex flex-wrap gap-1.5">
                {selectedGame.win_numbers.map((num, idx) => (
                  <span
                    key={idx}
                    className="px-2.5 py-1 rounded-md bg-yellow-100 dark:bg-yellow-500/20 border border-yellow-300 dark:border-yellow-400/40 font-mono text-xs font-bold text-slate-900 dark:text-yellow-300 tabular-nums"
                  >
                    {num === 0 ? "★" : num}
                  </span>
                ))}
              </div>
            </div>

            <CalledNumbersMiniTable
              calledNumbers={selectedGame.called_numbers}
              winNumbers={selectedGame.win_numbers}
              mode={selectedGame.mode}
              theme={theme}
              title="Calling Number History"
            />
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminGamesPage;
