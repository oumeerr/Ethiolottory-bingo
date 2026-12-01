import React, { useEffect, useState, useCallback } from "react";
import { Search, RotateCcw, Eye, X } from "lucide-react";
import { fetchAdminGames, resetLobbyStakes } from "../../services/adminApi";
import type {
  AdminCompletedGameItem,
  AdminGamesResponse,
  AdminSessionUser,
} from "../../types/admin";
import { PaginationBar, StatusLabel } from "./AdminCharts";

interface AdminGamesPageProps {
  admin: AdminSessionUser;
}

const AdminGamesPage: React.FC<AdminGamesPageProps> = ({ admin }) => {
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
          <h2 className="text-xl font-bold text-white tracking-tight">
            Games & Round Audit History
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Monitor the live 59-second synchronized Bingo lobby, overlapping active rounds, and completed round payouts.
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

      {/* Live Lobby + Active Rounds */}
      {data && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 text-slate-900">
            <h3 className="text-sm font-bold text-slate-900 mb-3">
              Current 59s Lobby Round #{data.lobby.roundNumber}
            </h3>
            <div className="grid grid-cols-3 gap-3 pt-2 border-t border-slate-200">
              <div>
                <div className="text-[11px] text-slate-500">Countdown</div>
                <div className="text-xl font-extrabold font-mono tabular-nums text-slate-900">
                  {data.lobby.secondsRemaining}s
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Players</div>
                <div className="text-xl font-extrabold font-mono tabular-nums text-slate-900">
                  {data.lobby.playersQueued}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Cards Staked</div>
                <div className="text-xl font-extrabold font-mono tabular-nums text-slate-900">
                  {data.lobby.cardsStaked}
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-6 text-slate-900">
            <h3 className="text-sm font-bold text-slate-900 mb-3">
              Overlapping Active & Recent Rounds
            </h3>
            {data.activeRounds.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">
                No active overlapping rounds currently running in memory.
              </p>
            ) : (
              <div className="divide-y divide-slate-200">
                {data.activeRounds.slice(0, 4).map((r) => (
                  <div
                    key={r.roundNumber}
                    className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <span className="font-bold text-slate-900 font-mono">
                        Round #{r.roundNumber}
                      </span>{" "}
                      <span className="text-slate-500">
                        · {r.modeSummary} · {r.playerCount} players · {r.calledCount} balls called
                      </span>
                    </div>
                    <div className="flex items-center gap-4 font-mono tabular-nums">
                      <span className="font-semibold text-slate-900">
                        Pool: {r.totalStakePool.toLocaleString()} ETB
                      </span>
                      <StatusLabel
                        tone={r.status === "playing" ? "warning" : "success"}
                        label={r.winner ? `Won: ${r.winner}` : r.status}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Search & Mode Filter */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 text-slate-900 flex flex-wrap items-center gap-3">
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
            className="w-full h-10 pl-10 pr-3 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900"
          />
        </div>

        <select
          value={modeFilter}
          onChange={(e) => {
            setModeFilter(e.target.value);
            setPage(1);
          }}
          className="h-10 px-3 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 bg-white"
        >
          <option value="all">All Modes</option>
          <option value="classic">Classic (5x5)</option>
          <option value="mini">Mini (3x3)</option>
        </select>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-xs text-red-700 font-medium">
          {error}
        </div>
      )}

      {/* Completed Games Table */}
      <div className="bg-white rounded-2xl border border-slate-200 text-slate-900 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3.5 px-5">Game / Mode</th>
                <th className="py-3.5 px-4">Winner</th>
                <th className="py-3.5 px-4 text-right">Players</th>
                <th className="py-3.5 px-4 text-right">Prize Payout</th>
                <th className="py-3.5 px-4 text-right">House Fee (20%)</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4">Completed At</th>
                <th className="py-3.5 px-5 text-right">Audit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {loading && !data ? (
                [1, 2, 3].map((r) => (
                  <tr key={r}>
                    <td colSpan={8} className="py-4 px-5">
                      <div className="h-5 bg-slate-100 rounded animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : !data || data.completedGames.items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-xs text-slate-500">
                    No completed game records found.
                  </td>
                </tr>
              ) : (
                data.completedGames.items.map((g) => (
                  <tr key={g.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3.5 px-5">
                      <div className="font-mono text-xs font-semibold text-slate-900">
                        {g.id.slice(0, 12)}
                      </div>
                      <div className="text-xs text-slate-500 uppercase">
                        {g.mode} · Card #{g.card_id}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-900">
                        {g.winner_username || `Player_${g.winner_id}`}
                      </div>
                      <div className="text-xs font-mono text-slate-500">ID: {g.winner_id}</div>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                      {g.player_count}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700">
                      {g.prize_amount.toLocaleString()} ETB
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700">
                      {g.house_fee.toLocaleString()} ETB
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusLabel tone="success" label={g.status} />
                    </td>
                    <td className="py-3.5 px-4 text-xs font-mono tabular-nums text-slate-500">
                      {new Date(g.created_at).toLocaleString()}
                    </td>
                    <td className="py-3.5 px-5 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedGame(g)}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1.5"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Inspect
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

      {/* Game Result Audit Modal */}
      {selectedGame && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setSelectedGame(null)}
        >
          <div
            className="w-full max-w-lg bg-white text-slate-900 rounded-2xl border border-slate-200 p-6 shadow-2xl space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Game Result Audit · Card #{selectedGame.card_id}
                </h3>
                <p className="text-xs font-mono text-slate-500 mt-0.5">{selectedGame.id}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedGame(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-4 text-xs">
              <div>
                <span className="text-slate-500">Winner</span>
                <div className="font-bold text-slate-900 mt-0.5">
                  {selectedGame.winner_username} (ID {selectedGame.winner_id})
                </div>
              </div>
              <div>
                <span className="text-slate-500">Payout / House Fee</span>
                <div className="font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                  {selectedGame.prize_amount.toLocaleString()} ETB /{" "}
                  {selectedGame.house_fee.toLocaleString()} ETB
                </div>
              </div>
            </div>

            <div>
              <div className="text-xs font-semibold text-slate-700 mb-2">
                Winning Pattern Numbers ({selectedGame.win_numbers.length})
              </div>
              <div className="flex flex-wrap gap-1.5">
                {selectedGame.win_numbers.map((num, idx) => (
                  <span
                    key={idx}
                    className="px-2.5 py-1 rounded-md bg-yellow-100 border border-yellow-300 font-mono text-xs font-bold text-slate-900 tabular-nums"
                  >
                    {num === 0 ? "★" : num}
                  </span>
                ))}
              </div>
            </div>

            <div>
              <div className="text-xs font-semibold text-slate-700 mb-2">
                Called Ball Sequence ({selectedGame.called_numbers.length} balls)
              </div>
              <div className="max-h-36 overflow-y-auto bg-slate-50 border border-slate-200 rounded-xl p-3 font-mono text-xs text-slate-700 leading-relaxed tabular-nums">
                {selectedGame.called_numbers.join(", ") || "No ball log recorded"}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminGamesPage;
