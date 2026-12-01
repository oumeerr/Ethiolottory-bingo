import React, { useState, useEffect } from "react";
import { GameLobbyState, Language } from "../types";
import { createTranslator } from "../services/i18n";

interface HomeViewProps {
  onQuickPlay: () => void;
  onOpenAssistant: () => void;
  lang: Language;
  gameState: GameLobbyState;
  joinedMatch?: {
    roundNumber: number;
    cardIds: number[];
    betAmount: number;
    mode: "classic" | "mini";
  } | null;
}

const HomeView: React.FC<HomeViewProps> = ({
  onQuickPlay,
  onOpenAssistant,
  lang,
  gameState,
  joinedMatch,
}) => {
  const t = createTranslator(lang);
  const [timeLeft, setTimeLeft] = useState<number>(
    gameState.secondsRemaining ?? 59,
  );

  useEffect(() => {
    const computeSeconds = () => {
      if (!gameState.countdown_end) {
        return gameState.secondsRemaining ?? 59;
      }
      const end = new Date(gameState.countdown_end).getTime();
      const diff = Math.floor((end - Date.now()) / 1000);
      return Math.max(0, Math.min(59, diff));
    };

    setTimeLeft(computeSeconds());
    const interval = setInterval(() => {
      setTimeLeft(computeSeconds());
    }, 500);
    return () => clearInterval(interval);
  }, [gameState.countdown_end, gameState.secondsRemaining]);

  const isJoinedThisRound =
    Boolean(joinedMatch) && joinedMatch?.roundNumber === gameState.roundNumber;

  return (
    <div className="p-4 flex flex-col gap-5 animate-in fade-in duration-700">
      {/* Shared 59s / 1-Minute Synchronized Round Lobby Banner */}
      <div className="p-6 rounded-[2.5rem] border transition-all duration-500 overflow-hidden relative shadow-2xl bg-orange-500 border-white/20 shadow-[0_20px_50px_rgba(249,115,22,0.4)]">
        <div className="relative z-10">
          <div className="flex items-center justify-between mb-4 gap-2">
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 rounded-full animate-pulse bg-hb-blueblack shrink-0"></div>
              <span className="text-[10px] font-black uppercase tracking-[0.12em] text-hb-blueblack">
                {t("roundGameLaunching", { round: gameState.roundNumber })}
              </span>
            </div>
            <div className="bg-black/15 px-3 py-1 rounded-full border border-black/10 shrink-0">
              <span className="text-[9px] font-black uppercase text-hb-blueblack">
                {gameState.players}{" "}
                {gameState.players === 1 ? t("playerSingular") : t("playerPlural")}{" "}
                {t("readySuffix")}
              </span>
            </div>
          </div>

          <div className="text-center py-1">
            <span className="text-[52px] font-black text-hb-blueblack tabular-nums tracking-tighter drop-shadow-sm leading-none block mb-1">
              {timeLeft}s
            </span>
            <p className="text-[10px] text-hb-blueblack/75 font-black uppercase tracking-widest">
              {t("syncedStartSub", { round: gameState.roundNumber })}
            </p>
          </div>

          {gameState.activeRound && (
            <div className="mt-4 bg-hb-blueblack/90 text-white px-4 py-2.5 rounded-2xl border border-white/10 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-hb-emerald animate-ping"></span>
                <span className="text-[10px] font-black uppercase tracking-wider text-hb-emerald">
                  {t("roundCallingNumbers", {
                    round: gameState.activeRound.roundNumber,
                  })}
                </span>
              </div>
              <span className="text-[9px] font-bold uppercase text-white/70">
                {gameState.activeRound.playerCount} {t("playingSuffix")}
              </span>
            </div>
          )}

          {isJoinedThisRound && joinedMatch && (
            <div className="mt-3 bg-white text-hb-blueblack px-4 py-3 rounded-2xl shadow-lg flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <i className="fas fa-check-circle text-hb-emerald text-sm"></i>
                <div className="text-left">
                  <div className="text-[10px] font-black uppercase tracking-wider">
                    {t("lockedInRound", { round: joinedMatch.roundNumber })}
                  </div>
                  <div className="text-[9px] font-bold text-hb-blueblack/70 uppercase">
                    {joinedMatch.cardIds.length}{" "}
                    {joinedMatch.cardIds.length === 1
                      ? t("cardSingular")
                      : t("cardPlural")}{" "}
                    ({joinedMatch.betAmount} {t("etb")})
                  </div>
                </div>
              </div>
              <span className="text-[11px] font-black bg-hb-blueblack text-hb-gold px-3 py-1 rounded-xl tabular-nums shrink-0">
                {t("startsInSeconds", { sec: timeLeft })}
              </span>
            </div>
          )}
        </div>

        <i className="fas fa-bolt absolute -right-6 -bottom-6 text-[8rem] rotate-12 opacity-10 text-hb-blueblack"></i>
      </div>

      <div
        className="bg-orange-500 p-8 rounded-[2.5rem] text-white shadow-xl relative overflow-hidden group cursor-pointer"
        onClick={onQuickPlay}
      >
        <div className="relative z-10">
          <h2 className="text-3xl font-black mb-1 italic tracking-tighter uppercase leading-none">
            {t("playGameTitle")}
          </h2>
          <p className="text-[11px] font-bold opacity-80 uppercase tracking-[0.25em]">
            {t("joinRoundNum", { round: gameState.roundNumber })}
          </p>

          <button className="mt-8 flex items-center gap-3 bg-white text-orange-600 px-6 py-3 rounded-2xl font-black uppercase text-[12px] shadow-lg active:scale-95 transition-all">
            {isJoinedThisRound ? t("addMoreCards") : t("playNow")}
            <i className="fas fa-play text-[10px]"></i>
          </button>
        </div>
        <i className="fas fa-dice absolute -right-8 -bottom-8 text-white/20 text-[10rem] rotate-12 group-hover:rotate-45 transition-transform duration-700"></i>
      </div>

      {/* AI Customer Assistant Quick Card */}
      <div className="bg-hb-surface border border-hb-gold/30 p-6 rounded-[2rem] shadow-sm flex items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-12 h-12 rounded-2xl bg-hb-gold/15 border border-hb-gold/30 text-hb-gold flex items-center justify-center shrink-0">
            <i className="fas fa-robot text-xl"></i>
          </div>
          <div className="min-w-0">
            <h3 className="text-xs font-black text-white uppercase tracking-wide truncate">
              {t("askAiHelpCardTitle")}
            </h3>
            <p className="text-[11px] text-hb-muted font-medium leading-snug mt-0.5">
              {t("askAiHelpCardDesc")}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenAssistant}
          className="px-4 py-2.5 rounded-xl bg-hb-gold text-hb-blueblack text-[10px] font-black uppercase tracking-wider shrink-0 hover:brightness-110 active:scale-95 transition-all"
        >
          {t("openAiAssistant")}
        </button>
      </div>

      <div className="bg-hb-surface border border-hb-border p-8 rounded-[2rem] shadow-sm">
        <div className="flex items-center justify-between mb-6">
          <h3 className="text-[12px] font-black text-hb-muted uppercase tracking-widest">
            {t("cardExplorer")}
          </h3>
          <span className="text-[12px] text-hb-gold font-bold px-3 py-1 bg-hb-gold/10 rounded-lg border border-hb-gold/20">
            {t("range1400")}
          </span>
        </div>
        <p className="text-[13px] text-hb-muted opacity-80 mb-6 font-medium leading-relaxed">
          {t("cardExplorerDesc")}
        </p>
        <button
          onClick={onQuickPlay}
          className="w-full py-5 bg-hb-bg rounded-[1.5rem] text-[12px] font-black text-hb-muted uppercase hover:text-white hover:border-hb-muted border border-hb-border transition-all shadow-inner"
        >
          {t("viewAvailableCards")}
        </button>
      </div>
    </div>
  );
};

export default HomeView;
