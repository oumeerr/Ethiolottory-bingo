import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { RefreshCw } from "lucide-react";
import { Language } from "../types";
import { createTranslator } from "../services/i18n";
import { safeReadJson } from "../lib/safeJson";

interface LeaderboardEntry {
  telegramId: number;
  username: string;
  balance: number;
  rank: number;
  prize: string;
  coinsWon: number;
  gamesPlayed: number;
  gamesWon: number;
}

interface RecentWinnerItem {
  id: string;
  winner_id: number;
  winner_username: string;
  prize_amount: number;
  card_id: number;
  mode: "classic" | "mini";
  player_count: number;
  created_at: string;
}

interface ApiLeaderboardPlayer {
  telegram_id: number;
  username: string;
  balance: number;
  games_played: number;
  games_won: number;
  dailyWinnings: number;
  weeklyWinnings: number;
  dailyWins: number;
  weeklyWins: number;
}

const TIERS = {
  10: { minGames: 300, multiplier: 1, basePrize: 3000 },
  20: { minGames: 250, multiplier: 2, basePrize: 3000 },
  1000: { minGames: 200, multiplier: 1, basePrize: 50000 },
};

interface LeaderboardViewProps {
  lang: Language;
  onPlay?: () => void;
}

const LeaderboardView: React.FC<LeaderboardViewProps> = ({ lang, onPlay }) => {
  const t = createTranslator(lang);
  const etbLabel = t("etb");
  const [tab, setTab] = useState<"daily" | "weekly">("daily");
  const [selectedBet, setSelectedBet] = useState<10 | 20 | 1000>(10);
  const [rawPlayers, setRawPlayers] = useState<ApiLeaderboardPlayer[]>([]);
  const [recentHistory, setRecentHistory] = useState<RecentWinnerItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>("");
  const [countdown, setCountdown] = useState({ daily: "", weekly: "" });

  const inFlightRef = useRef(false);
  const mountedRef = useRef(true);

  const calculatePrize = useCallback(
    (rank: number, bet: 10 | 20 | 1000) => {
      if (rank > 4) return `0 ${etbLabel}`;

      const config = TIERS[bet];
      let prize = 0;
      if (rank === 1)
        prize = config.basePrize * (bet === 20 ? config.multiplier : 1);
      else if (rank === 2)
        prize = (config.basePrize / 2) * (bet === 20 ? config.multiplier : 1);
      else if (rank === 3)
        prize = (config.basePrize / 3) * (bet === 20 ? config.multiplier : 1);
      else if (rank === 4) prize = 100 * (bet === 20 ? config.multiplier : 1);

      if (bet === 1000) {
        if (rank === 1) prize = 50000;
        else if (rank === 2) prize = 25000;
        else if (rank === 3) prize = 15000;
        else if (rank === 4) prize = 5000;
      }

      return `${prize.toLocaleString()} ${etbLabel}`;
    },
    [etbLabel],
  );

  const getTimers = useCallback(() => {
    const now = new Date();
    const endOfDay = new Date(now);
    endOfDay.setHours(23, 59, 59, 999);
    const dDiff = endOfDay.getTime() - now.getTime();
    const dh = Math.floor(dDiff / (1000 * 60 * 60));
    const dm = Math.floor((dDiff % (1000 * 60 * 60)) / (1000 * 60));
    const ds = Math.floor((dDiff % (1000 * 60)) / 1000);

    const daysUntilNextWeek = (7 - now.getDay()) % 7;
    const nextWeek = new Date(now);
    nextWeek.setDate(
      now.getDate() + (daysUntilNextWeek === 0 ? 7 : daysUntilNextWeek),
    );
    nextWeek.setHours(23, 59, 59, 999);
    const wDiff = nextWeek.getTime() - now.getTime();
    const wd = Math.floor(wDiff / (1000 * 60 * 60 * 24));
    const wh = Math.floor((wDiff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));

    setCountdown({
      daily: `${dh.toString().padStart(2, "0")}:${dm.toString().padStart(2, "0")}:${ds.toString().padStart(2, "0")}`,
      weekly: `${wd}d : ${wh}h`,
    });
  }, []);

  const fetchLeaderboard = useCallback(async (silent = false) => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    if (!silent) setLoading(true);
    else setRefreshing(true);

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 10000);

    try {
      const res = await fetch(`/api/leaderboard?t=${Date.now()}`, {
        cache: "no-store",
        signal: controller.signal,
      });
      const data = await safeReadJson<{
        players?: ApiLeaderboardPlayer[];
        recentHistory?: RecentWinnerItem[];
        syncedAt?: string;
        error?: string;
      }>(res);
      if (!res.ok) {
        throw new Error(data.error || `Failed to sync leaderboard (${res.status})`);
      }

      if (!mountedRef.current) return;
      const isExcludedEntry = (tid?: number, name?: string) => {
        const idNum = Number(tid);
        const uname = String(name || "").trim().toLowerCase();
        return (
          idNum === 0 ||
          idNum === 37719 ||
          idNum === 91357 ||
          idNum === 10001 ||
          idNum === 48291 ||
          uname === "sarp" ||
          uname.includes("sarp") ||
          uname === "house" ||
          uname === "home" ||
          uname.includes("house (") ||
          uname === "admin" ||
          uname === "demoplayer"
        );
      };
      setRawPlayers(
        (data.players || []).filter(
          (p) => !isExcludedEntry(p.telegram_id, p.username),
        ),
      );
      setRecentHistory(
        (data.recentHistory || []).filter(
          (g) => !isExcludedEntry(g.winner_id, g.winner_username),
        ),
      );
      setFetchError(null);
      if (data.syncedAt) {
        setLastSyncedAt(new Date(data.syncedAt).toLocaleTimeString());
      }
    } catch (error) {
      if (!mountedRef.current) return;
      if (!silent) {
        setFetchError(
          error instanceof Error ? error.message : "Failed to load leaderboard",
        );
      }
      console.error("Error fetching real-time leaderboard:", error);
    } finally {
      window.clearTimeout(timeoutId);
      inFlightRef.current = false;
      if (mountedRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  const leaders = useMemo<LeaderboardEntry[]>(() => {
    const sorted = [...rawPlayers].sort((a, b) => {
      if (tab === "daily") {
        return b.balance - a.balance || b.games_won - a.games_won;
      }
      return (
        b.games_won - a.games_won ||
        b.weeklyWinnings - a.weeklyWinnings ||
        b.balance - a.balance
      );
    });

    return sorted.slice(0, 20).map((profile, index) => ({
      telegramId: profile.telegram_id,
      username: profile.username,
      balance: profile.balance,
      rank: index + 1,
      prize: calculatePrize(index + 1, selectedBet),
      coinsWon:
        tab === "daily"
          ? profile.balance
          : profile.weeklyWinnings || profile.games_won * 100,
      gamesPlayed: profile.games_played,
      gamesWon: profile.games_won,
    }));
  }, [rawPlayers, tab, selectedBet, calculatePrize]);

  useEffect(() => {
    mountedRef.current = true;
    void fetchLeaderboard(false);
    const syncInterval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void fetchLeaderboard(true);
      }
    }, 15000);
    return () => {
      mountedRef.current = false;
      window.clearInterval(syncInterval);
    };
  }, [fetchLeaderboard]);

  useEffect(() => {
    getTimers();
    const interval = setInterval(getTimers, 1000);
    return () => clearInterval(interval);
  }, [getTimers]);

  const minGames = TIERS[selectedBet].minGames;

  return (
    <div className="p-4 pb-24">
      <div className="bg-gradient-to-br from-orange-600 to-red-600 p-8 rounded-[2.5rem] text-white mb-6 shadow-2xl relative overflow-hidden">
        <div className="relative z-10">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-3xl font-black mb-1 italic tracking-tighter uppercase leading-none">
                {t("hallOfFame")}
              </h2>
              <p className="text-[10px] font-bold opacity-80 uppercase tracking-[0.25em]">
                {t("legendsSubtitle")}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void fetchLeaderboard(true)}
              className="bg-white/15 hover:bg-white/25 text-white px-3 py-1.5 rounded-xl border border-white/20 text-[10px] font-black uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <RefreshCw
                className={`w-3 h-3 ${refreshing ? "animate-spin" : ""}`}
              />
              {lastSyncedAt ? lastSyncedAt : t("realTime")}
            </button>
          </div>

          <div className="mt-8 grid grid-cols-2 gap-4">
            <div className="bg-white/10 backdrop-blur-md rounded-2xl p-4 border border-white/10">
              <span className="text-[8px] font-black uppercase opacity-60 block mb-1">
                {t("dailyReset")}
              </span>
              <span className="text-lg font-black italic tracking-wider tabular-nums">
                {countdown.daily}
              </span>
            </div>
            <div className="bg-white/10 backdrop-blur-md rounded-2xl p-4 border border-white/10">
              <span className="text-[8px] font-black uppercase opacity-60 block mb-1">
                {t("weeklyPrize")}
              </span>
              <span className="text-lg font-black italic tracking-wider tabular-nums">
                {countdown.weekly}
              </span>
            </div>
          </div>
        </div>
        <i className="fas fa-trophy absolute -right-6 -bottom-6 text-white/10 text-[8rem] rotate-12"></i>
      </div>

      <div className="px-1 mb-6">
        <label className="text-[10px] font-black text-hb-muted uppercase tracking-widest mb-3 block">
          {t("gameStakes")}
        </label>
        <div className="grid grid-cols-3 gap-2 bg-[#1A1A1A] p-2 rounded-[2rem] border border-hb-border shadow-inner">
          {[10, 20, 1000].map((bet) => (
            <button
              key={bet}
              onClick={() => setSelectedBet(bet as 10 | 20 | 1000)}
              className={`py-3.5 rounded-3xl font-black text-[11px] uppercase transition-all flex flex-col items-center gap-0.5
                ${selectedBet === bet ? "bg-hb-gold text-hb-blueblack shadow-lg scale-[1.02]" : "text-hb-muted hover:text-white"}`}
            >
              <span>
                {bet} {t("etb")}
              </span>
              {bet === 20 && (
                <span className="text-[7px] font-black bg-black/10 px-1.5 py-0.5 rounded-full">
                  {t("twoXReward")}
                </span>
              )}
              {bet === 1000 && (
                <span className="text-[7px] font-black bg-black/10 px-1.5 py-0.5 rounded-full">
                  {t("eliteTag")}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      <div className="flex gap-2 mb-6 bg-hb-surface/50 p-1.5 rounded-[2rem] border border-hb-border/50">
        <button
          onClick={() => setTab("daily")}
          className={`flex-1 py-4 rounded-[1.5rem] font-black text-[10px] uppercase transition-all flex items-center justify-center gap-2 ${tab === "daily" ? "bg-white text-orange-600 shadow-xl" : "text-hb-muted"}`}
        >
          <i className="fas fa-chart-line"></i>
          {t("topBalances")}
        </button>
        <button
          onClick={() => setTab("weekly")}
          className={`flex-1 py-4 rounded-[1.5rem] font-black text-[10px] uppercase transition-all flex items-center justify-center gap-2 ${tab === "weekly" ? "bg-white text-orange-600 shadow-xl" : "text-hb-muted"}`}
        >
          <i className="fas fa-crown"></i>
          {t("victoryCount")}
        </button>
      </div>

      <div className="bg-[#0A0A0A] rounded-[2.5rem] border border-hb-border overflow-hidden shadow-2xl mb-6">
        {loading && leaders.length === 0 ? (
          <div className="p-20 flex flex-col items-center gap-4">
            <div className="w-10 h-10 border-4 border-hb-gold/20 border-t-hb-gold rounded-full animate-spin"></div>
            <span className="text-[10px] font-black text-hb-muted uppercase tracking-widest">
              {t("loadingRankings")}
            </span>
          </div>
        ) : fetchError && leaders.length === 0 ? (
          <div className="p-10 flex flex-col items-center gap-3 text-center">
            <p className="text-xs font-bold text-red-400">{fetchError}</p>
            <button
              type="button"
              onClick={() => void fetchLeaderboard(false)}
              className="px-4 py-2 rounded-xl bg-hb-gold text-hb-blueblack text-[10px] font-black uppercase tracking-wider"
            >
              {t("refreshBtn")}
            </button>
          </div>
        ) : leaders.length === 0 ? (
          <div className="p-12 text-center text-xs font-bold text-hb-muted uppercase tracking-widest">
            {t("noMatchRecords")}
          </div>
        ) : (
          <div>
            {leaders.map((l) => (
              <div
                key={l.telegramId}
                className={`flex flex-col gap-4 p-6 border-b border-hb-border/50 last:border-0 ${l.rank === 1 ? "bg-hb-gold/5" : ""}`}
              >
                <div className="flex items-center gap-4">
                  <div
                    className={`w-10 h-10 rounded-2xl flex items-center justify-center font-black text-sm shadow-lg border-2
                      ${
                        l.rank === 1
                          ? "bg-hb-gold text-hb-blueblack border-white/20"
                          : l.rank === 2
                            ? "bg-gray-400 text-hb-blueblack border-white/10"
                            : l.rank === 3
                              ? "bg-orange-400 text-hb-blueblack border-white/10"
                              : "bg-[#151515] text-hb-muted border-hb-border"
                      }`}
                  >
                    {l.rank}
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-black text-white text-sm tracking-tight">
                        {l.username}
                      </span>
                      <span className="text-[9px] font-mono text-hb-muted">
                        #{l.telegramId}
                      </span>
                    </div>
                    <div className="text-[9px] text-hb-muted font-bold uppercase tracking-wider">
                      {tab === "daily"
                        ? `${l.balance.toLocaleString()} ${t("etb")} · ${l.gamesWon} ${t("wonLabel")}`
                        : `${l.gamesWon} ${t("wonLabel")} · ${t("coinsWon", { amount: l.coinsWon.toLocaleString() })}`}
                    </div>
                  </div>
                  <div className="text-right flex flex-col items-end gap-1">
                    <div className="text-[13px] font-black text-hb-gold italic">
                      {l.prize}
                    </div>
                    {l.rank <= 4 ? (
                      <div className="text-[8px] text-emerald-500 font-black uppercase tracking-tighter">
                        {t("guaranteed")}
                      </div>
                    ) : (
                      <button
                        onClick={onPlay}
                        className="text-[8px] bg-hb-gold text-hb-blueblack px-2 py-0.5 rounded-full font-black uppercase tracking-tighter hover:scale-105 transition-transform"
                      >
                        {t("play")}
                      </button>
                    )}
                  </div>
                </div>

                <div className="px-1">
                  <div className="flex justify-between items-center mb-1.5 px-0.5">
                    <span className="text-[8px] font-black text-hb-muted uppercase tracking-widest">
                      {t("eligibilityStatus")}
                    </span>
                    <span className="text-[8px] font-black text-white uppercase tracking-tighter">
                      {t("gamesProgress", { played: l.gamesPlayed, min: minGames })}
                    </span>
                  </div>
                  <div className="w-full h-2 bg-white/5 rounded-full overflow-hidden border border-white/5 p-[1px]">
                    <div
                      className={`h-full rounded-full transition-all duration-1000 ${l.gamesPlayed >= minGames ? "bg-hb-emerald shadow-[0_0_10px_rgba(16,185,129,0.4)]" : "bg-hb-gold"}`}
                      style={{
                        width: `${Math.min(100, (l.gamesPlayed / minGames) * 100)}%`,
                      }}
                    ></div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Real-Time Winner Match History Feed */}
      <div className="bg-[#0A0A0A] rounded-[2.5rem] border border-hb-border overflow-hidden shadow-2xl mb-6">
        <div className="px-6 py-4 bg-hb-surface/40 border-b border-hb-border flex items-center justify-between">
          <div>
            <h3 className="text-xs font-black text-white uppercase tracking-widest">
              {t("activityLogs")} · {t("realTime")}
            </h3>
            <p className="text-[9px] text-hb-muted font-bold uppercase tracking-wider mt-0.5">
              {t("detailedMatchHistory")}
            </p>
          </div>
          <span className="w-2 h-2 rounded-full bg-hb-emerald animate-pulse"></span>
        </div>

        {recentHistory.length === 0 ? (
          <div className="p-8 text-center text-[11px] font-bold text-hb-muted uppercase tracking-widest">
            {t("noMatchRecords")}
          </div>
        ) : (
          <div className="divide-y divide-hb-border/50 max-h-80 overflow-y-auto no-scrollbar">
            {recentHistory.map((item) => (
              <div
                key={item.id}
                className="px-6 py-3.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-black text-white truncate">
                      {item.winner_username}
                    </span>
                    <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-hb-surface text-hb-gold border border-hb-border uppercase">
                      {item.mode} #{item.card_id}
                    </span>
                  </div>
                  <div className="text-[9px] font-mono text-hb-muted mt-0.5">
                    {item.player_count} {t("playerPlural")} ·{" "}
                    {new Date(item.created_at).toLocaleString()}
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <span className="text-xs font-black text-hb-emerald font-mono">
                    +{item.prize_amount.toLocaleString()} {t("etb")}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="mt-8 p-8 bg-orange-500/5 rounded-[2.5rem] border border-orange-500/20 text-center">
        <div className="w-10 h-10 bg-orange-500/10 text-orange-500 rounded-full flex items-center justify-center mx-auto mb-4">
          <i className="fas fa-info-circle text-xs"></i>
        </div>
        <p className="text-[10px] text-orange-200/60 font-bold leading-relaxed uppercase tracking-widest px-4">
          {t("eligibilityNote", {
            min: minGames,
            bet: selectedBet,
            period: tab === "daily" ? t("period24Hours") : t("period7Days"),
          })}
        </p>
      </div>
    </div>
  );
};

export default LeaderboardView;
