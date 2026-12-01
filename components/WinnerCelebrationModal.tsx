import React, { useEffect, useRef, useState, useCallback } from "react";
import confetti from "canvas-confetti";
import { Language } from "../types";
import { createTranslator } from "../services/i18n";

interface WinnerCelebrationModalProps {
  lang: Language;
  winnerName: string;
  winnings: number;
  updatedBalance: number;
  winningCardIds: number[];
  roundNumber?: number;
  nextRoundTimer: number;
  onClose: () => void;
  onReplaySound?: () => void;
}

const CELEBRATION_COLORS = [
  "#FFD700", // Gold
  "#10B981", // Emerald
  "#F59E0B", // Amber
  "#EF4444", // Crimson
  "#FFFFFF", // Crisp white
];

const WinnerCelebrationModal: React.FC<WinnerCelebrationModalProps> = ({
  lang,
  winnerName,
  winnings,
  updatedBalance,
  winningCardIds,
  roundNumber,
  nextRoundTimer,
  onClose,
  onReplaySound,
}) => {
  const t = createTranslator(lang);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const confettiInstanceRef = useRef<confetti.CreateTypes | null>(null);
  const timeoutsRef = useRef<number[]>([]);
  const [displayedWinnings, setDisplayedWinnings] = useState(0);

  const clearScheduledBursts = useCallback(() => {
    timeoutsRef.current.forEach((id) => window.clearTimeout(id));
    timeoutsRef.current = [];
  }, []);

  const launchCelebrationConfetti = useCallback(() => {
    const fire = confettiInstanceRef.current;
    if (!fire) return;

    clearScheduledBursts();

    // Opening center crown burst
    void fire({
      particleCount: 95,
      spread: 85,
      startVelocity: 45,
      origin: { x: 0.5, y: 0.52 },
      colors: CELEBRATION_COLORS,
      ticks: 240,
      scalar: 1.05,
    });

    const scheduleBurst = (delayMs: number, options: confetti.Options) => {
      const id = window.setTimeout(() => {
        void fire(options);
      }, delayMs);
      timeoutsRef.current.push(id);
    };

    // Twin side cannons - wave 1
    scheduleBurst(220, {
      particleCount: 55,
      angle: 60,
      spread: 65,
      startVelocity: 50,
      origin: { x: 0.05, y: 0.68 },
      colors: CELEBRATION_COLORS,
      ticks: 220,
    });
    scheduleBurst(220, {
      particleCount: 55,
      angle: 120,
      spread: 65,
      startVelocity: 50,
      origin: { x: 0.95, y: 0.68 },
      colors: CELEBRATION_COLORS,
      ticks: 220,
    });

    // Twin side cannons - wave 2
    scheduleBurst(750, {
      particleCount: 45,
      angle: 55,
      spread: 70,
      startVelocity: 46,
      origin: { x: 0.08, y: 0.55 },
      colors: CELEBRATION_COLORS,
      ticks: 220,
    });
    scheduleBurst(750, {
      particleCount: 45,
      angle: 125,
      spread: 70,
      startVelocity: 46,
      origin: { x: 0.92, y: 0.55 },
      colors: CELEBRATION_COLORS,
      ticks: 220,
    });

    // Final golden star shower
    scheduleBurst(1350, {
      particleCount: 70,
      spread: 110,
      startVelocity: 35,
      gravity: 0.85,
      origin: { x: 0.5, y: 0.35 },
      colors: ["#FFD700", "#F59E0B", "#10B981", "#FFFFFF"],
      ticks: 260,
    });
  }, [clearScheduledBursts]);

  // Initialize scoped confetti canvas and fire initial celebration sequence
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const instance = confetti.create(canvas, {
      resize: true,
      useWorker: false,
    });
    confettiInstanceRef.current = instance;
    launchCelebrationConfetti();

    return () => {
      clearScheduledBursts();
      instance.reset();
      confettiInstanceRef.current = null;
    };
  }, [launchCelebrationConfetti, clearScheduledBursts]);

  // Smoothly animate the won balance counter for this specific game
  useEffect(() => {
    if (winnings <= 0) {
      setDisplayedWinnings(0);
      return;
    }

    let rafId = 0;
    const durationMs = 950;
    const startTime = performance.now();

    const step = (now: number) => {
      const progress = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayedWinnings(Math.round(winnings * eased));
      if (progress < 1) {
        rafId = window.requestAnimationFrame(step);
      }
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [winnings]);

  const handleReplay = () => {
    onReplaySound?.();
    launchCelebrationConfetti();
  };

  return (
    <div
      className="fixed inset-0 z-[105] bg-black/88 backdrop-blur-xl flex items-center justify-center p-4 animate-in fade-in duration-300"
      role="dialog"
      aria-modal="true"
      aria-label={t("winnerCelebrationTitle")}
    >
      {/* Dedicated confetti canvas rendered above the celebration modal */}
      <canvas
        ref={canvasRef}
        className="fixed inset-0 w-full h-full pointer-events-none z-[120]"
      />

      <div className="relative z-[110] w-full max-w-[390px] bg-gradient-to-b from-[#17251c] via-[#0e1611] to-[#090d0a] border-2 border-hb-gold/60 rounded-[36px] p-6 sm:p-7 text-center shadow-[0_0_90px_rgba(255,215,0,0.28)] overflow-hidden animate-in zoom-in-95 duration-500">
        {/* Ambient radial celebration glow */}
        <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-72 h-72 bg-hb-gold/15 blur-3xl rounded-full pointer-events-none" />
        <div className="absolute -bottom-24 left-1/2 -translate-x-1/2 w-64 h-64 bg-hb-emerald/15 blur-3xl rounded-full pointer-events-none" />

        {/* Dismiss button */}
        <button
          type="button"
          onClick={onClose}
          aria-label={t("close")}
          className="absolute top-4 right-4 w-9 h-9 rounded-xl bg-white/5 border border-white/10 text-hb-muted hover:text-white flex items-center justify-center transition-colors z-20"
        >
          <i className="fas fa-times text-sm"></i>
        </button>

        {/* Celebration header pill */}
        <div className="relative z-10 inline-flex items-center gap-2 px-4 py-1.5 rounded-xl bg-hb-gold/15 border border-hb-gold/40 text-hb-gold text-[10px] font-black uppercase tracking-[0.22em] mb-5">
          <i className="fas fa-sparkles"></i>
          <span>{t("winnerCelebrationTitle")}</span>
        </div>

        {/* Trophy centerpiece */}
        <div className="relative z-10 w-28 h-28 mx-auto mb-5 bg-gradient-to-br from-hb-gold via-[#fbbf24] to-[#d97706] rounded-full flex items-center justify-center text-[52px] shadow-[0_0_50px_rgba(251,191,36,0.45)] border-4 border-white/25 animate-bounce">
          <span role="img" aria-label="trophy">
            🏆
          </span>
          <div className="absolute -top-2 -right-3 bg-white text-hb-blueblack text-[10px] font-black px-3 py-1 rounded-xl border-2 border-hb-gold uppercase shadow-xl">
            {t("champBadge")}
          </div>
        </div>

        {/* Winner Title & Subtitle */}
        <div className="relative z-10 mb-5">
          <h2 className="text-[30px] font-black italic tracking-tight uppercase leading-none text-white drop-shadow-lg">
            {t("gameChampion")}
          </h2>
          <div className="mt-2 inline-flex items-center gap-1.5 text-sm font-black text-hb-gold uppercase tracking-[0.18em]">
            <i className="fas fa-crown text-xs"></i>
            <span>{winnerName}</span>
          </div>
          <p className="mt-2 text-xs text-white/75 font-medium leading-relaxed px-2">
            {roundNumber
              ? t("winnerCelebrationSub", { round: roundNumber })
              : t("winnerCelebrationSubNoRound")}
          </p>
        </div>

        {/* Total Won Balance for This Specific Game */}
        <div className="relative z-10 bg-black/55 border border-hb-emerald/45 rounded-3xl p-5 mb-4 shadow-inner">
          <div className="text-[10px] font-black uppercase tracking-[0.22em] text-hb-emerald mb-1.5">
            {t("totalWonThisGame")}
          </div>
          <div className="text-[40px] font-black italic tracking-tighter text-white leading-none tabular-nums">
            <span className="text-hb-emerald">+{displayedWinnings.toLocaleString()}</span>{" "}
            <span className="text-base not-italic text-hb-gold font-extrabold">
              {t("etb")}
            </span>
          </div>
          <div className="mt-2.5 inline-flex items-center gap-1.5 text-[10px] font-bold text-hb-emerald/90 bg-hb-emerald/15 px-3 py-1 rounded-lg border border-hb-emerald/25">
            <i className="fas fa-check-circle text-[10px]"></i>
            <span>{t("creditedToWallet")}</span>
          </div>
        </div>

        {/* Winning Cards & Updated Wallet Balance Summary */}
        <div className="relative z-10 bg-white/5 border border-white/10 rounded-2xl p-4 mb-5 space-y-3 text-left">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-white/60">
              {t("ticketsLabel")}
            </span>
            <div className="flex flex-wrap justify-end gap-1.5">
              {winningCardIds.map((id) => (
                <span
                  key={id}
                  className="bg-hb-gold text-hb-blueblack text-[11px] font-black px-2.5 py-1 rounded-xl shadow"
                >
                  #{id}
                </span>
              ))}
            </div>
          </div>

          <div className="h-px bg-white/10" />

          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-white/60">
              {t("newBalanceLabel")}
            </span>
            <span className="text-sm font-black text-white tabular-nums">
              {updatedBalance.toLocaleString()} {t("etb")}
            </span>
          </div>
        </div>

        {/* Actions */}
        <div className="relative z-10 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={nextRoundTimer > 0}
            className={`w-full h-14 font-black rounded-2xl shadow-[0_12px_30px_rgba(255,215,0,0.2)] active:scale-95 uppercase tracking-[0.18em] text-sm transition-all flex items-center justify-center gap-2.5 ${
              nextRoundTimer > 0
                ? "bg-hb-surface text-hb-muted cursor-not-allowed opacity-60 border border-hb-border"
                : "bg-hb-gold text-hb-blueblack hover:brightness-110"
            }`}
          >
            {nextRoundTimer > 0 ? (
              <>
                <i className="fas fa-clock animate-spin text-xs"></i>
                {t("nextRoundTimer", { sec: nextRoundTimer })}
              </>
            ) : (
              <>
                <i className="fas fa-arrow-right text-xs"></i>
                {t("nextGame")}
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleReplay}
            className="w-full py-2.5 rounded-xl bg-white/5 border border-white/10 text-[11px] font-black uppercase tracking-widest text-hb-gold hover:bg-white/10 transition-colors flex items-center justify-center gap-2"
          >
            <i className="fas fa-wand-magic-sparkles text-xs"></i>
            {t("replayConfetti")}
          </button>
        </div>
      </div>
    </div>
  );
};

export default WinnerCelebrationModal;
