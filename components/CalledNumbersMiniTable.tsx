import React, { useMemo } from "react";

export interface BingoBallInfo {
  letter: string;
  label: string;
  textClass: string;
  lightTextClass: string;
  badgeDarkClass: string;
  badgeLightClass: string;
  solidClass: string;
  borderClass: string;
  softCellDarkClass: string;
  softCellLightClass: string;
}

const GROUP_STYLES = {
  B: {
    textClass: "text-sky-400",
    lightTextClass: "text-sky-700",
    badgeDarkClass: "bg-sky-500/20 text-sky-300 border-sky-400/50",
    badgeLightClass: "bg-sky-100 text-sky-800 border-sky-300",
    solidClass: "bg-sky-500 text-white border-sky-300",
    borderClass: "border-sky-400",
    softCellDarkClass: "bg-sky-500/10 text-sky-300/40 border-sky-500/15",
    softCellLightClass: "bg-sky-50/70 text-sky-300 border-sky-200/70",
  },
  I: {
    textClass: "text-amber-400",
    lightTextClass: "text-amber-700",
    badgeDarkClass: "bg-amber-500/20 text-amber-300 border-amber-400/50",
    badgeLightClass: "bg-amber-100 text-amber-800 border-amber-300",
    solidClass: "bg-amber-500 text-slate-950 border-amber-300",
    borderClass: "border-amber-400",
    softCellDarkClass: "bg-amber-500/10 text-amber-300/40 border-amber-500/15",
    softCellLightClass: "bg-amber-50/70 text-amber-300 border-amber-200/70",
  },
  N: {
    textClass: "text-emerald-400",
    lightTextClass: "text-emerald-700",
    badgeDarkClass: "bg-emerald-500/20 text-emerald-300 border-emerald-400/50",
    badgeLightClass: "bg-emerald-100 text-emerald-800 border-emerald-300",
    solidClass: "bg-emerald-500 text-white border-emerald-300",
    borderClass: "border-emerald-400",
    softCellDarkClass: "bg-emerald-500/10 text-emerald-300/40 border-emerald-500/15",
    softCellLightClass: "bg-emerald-50/70 text-emerald-300 border-emerald-200/70",
  },
  G: {
    textClass: "text-violet-400",
    lightTextClass: "text-violet-700",
    badgeDarkClass: "bg-violet-500/20 text-violet-300 border-violet-400/50",
    badgeLightClass: "bg-violet-100 text-violet-800 border-violet-300",
    solidClass: "bg-violet-500 text-white border-violet-300",
    borderClass: "border-violet-400",
    softCellDarkClass: "bg-violet-500/10 text-violet-300/40 border-violet-500/15",
    softCellLightClass: "bg-violet-50/70 text-violet-300 border-violet-200/70",
  },
  O: {
    textClass: "text-rose-400",
    lightTextClass: "text-rose-700",
    badgeDarkClass: "bg-rose-500/20 text-rose-300 border-rose-400/50",
    badgeLightClass: "bg-rose-100 text-rose-800 border-rose-300",
    solidClass: "bg-rose-500 text-white border-rose-300",
    borderClass: "border-rose-400",
    softCellDarkClass: "bg-rose-500/10 text-rose-300/40 border-rose-500/15",
    softCellLightClass: "bg-rose-50/70 text-rose-300 border-rose-200/70",
  },
} as const;

export function getBingoLetterForNumber(num: number): "B" | "I" | "N" | "G" | "O" {
  if (num <= 15) return "B";
  if (num <= 30) return "I";
  if (num <= 45) return "N";
  if (num <= 60) return "G";
  return "O";
}

export function getBingoBallInfo(
  num: number,
  mode: "classic" | "mini",
): BingoBallInfo {
  if (num === 0) {
    return {
      letter: "★",
      label: "★",
      ...GROUP_STYLES.N,
    };
  }
  const letter = getBingoLetterForNumber(num);
  const style = GROUP_STYLES[letter];
  if (mode === "mini") {
    return {
      letter,
      label: `${letter}${num}`,
      ...style,
    };
  }
  return {
    letter,
    label: `${letter}${num}`,
    ...style,
  };
}

interface CalledNumbersMiniTableProps {
  calledNumbers: number[];
  winNumbers?: number[];
  mode: "classic" | "mini";
  theme?: "dark" | "light";
  title?: string;
}

const CLASSIC_ROWS: Array<{
  letter: "B" | "I" | "N" | "G" | "O";
  start: number;
  end: number;
}> = [
  { letter: "B", start: 1, end: 15 },
  { letter: "I", start: 16, end: 30 },
  { letter: "N", start: 31, end: 45 },
  { letter: "G", start: 46, end: 60 },
  { letter: "O", start: 61, end: 75 },
];

const CalledNumbersMiniTable: React.FC<CalledNumbersMiniTableProps> = ({
  calledNumbers,
  winNumbers = [],
  mode,
  theme = "dark",
  title = "Calling Number History",
}) => {
  const calledSet = useMemo(() => new Set(calledNumbers), [calledNumbers]);
  const winSet = useMemo(() => new Set(winNumbers), [winNumbers]);
  const latestNum =
    calledNumbers.length > 0 ? calledNumbers[calledNumbers.length - 1] : null;
  const maxPool = mode === "mini" ? 30 : 75;

  const orderedEntries = useMemo(() => {
    return calledNumbers
      .map((num, idx) => ({
        order: idx + 1,
        num,
        info: getBingoBallInfo(num, mode),
        isLatest: idx === calledNumbers.length - 1,
        isWin: winSet.has(num),
      }))
      .reverse();
  }, [calledNumbers, mode, winSet]);

  const isLight = theme === "light";

  return (
    <div
      className={`rounded-2xl border overflow-hidden ${
        isLight
          ? "bg-slate-50 border-slate-200 text-slate-900"
          : "bg-black/90 border-hb-border text-white shadow-xl"
      }`}
    >
      {/* Header */}
      <div
        className={`px-3.5 py-2.5 flex items-center justify-between gap-2 border-b ${
          isLight ? "bg-white border-slate-200" : "bg-hb-surface/40 border-hb-border/70"
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`text-[10px] font-black uppercase tracking-widest truncate ${
              isLight ? "text-slate-700" : "text-hb-gold"
            }`}
          >
            {title}
          </span>
        </div>
        <span
          className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-md ${
            isLight
              ? "bg-slate-100 text-slate-700 border border-slate-200"
              : "bg-black text-hb-emerald border border-hb-border"
          }`}
        >
          {calledNumbers.length}/{maxPool}
        </span>
      </div>

      {/* Recent Called Sequence e.g. B2 · B6 · B9 · I29 · B8 · O70 · O62 · N42 · G55 */}
      {calledNumbers.length > 0 && (
        <div
          className={`px-3 py-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar border-b ${
            isLight ? "bg-slate-50 border-slate-200" : "bg-black/60 border-hb-border/40"
          }`}
        >
          {orderedEntries.slice(0, 12).map((entry) => (
            <span
              key={`${entry.order}-${entry.num}`}
              className={`shrink-0 px-2 py-0.5 rounded-md font-mono text-[11px] font-black border tabular-nums transition-all ${
                entry.isLatest
                  ? `${entry.info.solidClass} ring-2 ring-white/40 scale-105 shadow-md`
                  : isLight
                    ? entry.info.badgeLightClass
                    : entry.info.badgeDarkClass
              }`}
            >
              {entry.info.label}
            </span>
          ))}
        </div>
      )}

      {/* Board Body Only */}
      {calledNumbers.length === 0 ? (
        <div
          className={`py-5 text-center text-[11px] font-semibold ${
            isLight ? "text-slate-400" : "text-hb-muted/60"
          }`}
        >
          Waiting for first number call...
        </div>
      ) : mode === "classic" ? (
        <div className="p-2.5 space-y-1">
          {CLASSIC_ROWS.map((row) => {
            const rowStyle = GROUP_STYLES[row.letter];
            return (
              <div key={row.letter} className="flex items-center gap-1">
                <span
                  className={`w-6 h-5 shrink-0 rounded flex items-center justify-center text-[10px] font-black border ${rowStyle.solidClass}`}
                >
                  {row.letter}
                </span>
                <div className="grid grid-cols-15 gap-0.5 flex-1">
                  {Array.from({ length: 15 }, (_, idx) => row.start + idx).map(
                    (num) => {
                      const isCalled = calledSet.has(num);
                      const isLatest = latestNum === num;
                      const isWin = winSet.has(num);
                      return (
                        <div
                          key={num}
                          className={`h-5 flex items-center justify-center rounded-[4px] font-mono text-[9px] font-bold tabular-nums border transition-all ${
                            isLatest
                              ? `${rowStyle.solidClass} ring-2 ring-white font-black scale-110 z-10 shadow-md`
                              : isWin
                                ? `${rowStyle.solidClass} ring-1 ring-yellow-300 font-black`
                                : isCalled
                                  ? isLight
                                    ? `${rowStyle.badgeLightClass} font-black`
                                    : `${rowStyle.badgeDarkClass} font-black`
                                  : isLight
                                    ? rowStyle.softCellLightClass
                                    : rowStyle.softCellDarkClass
                          }`}
                        >
                          {num}
                        </div>
                      );
                    },
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="p-2.5 space-y-1">
          {[
            { letter: "B" as const, start: 1, count: 15 },
            { letter: "I" as const, start: 16, count: 15 },
          ].map((row) => {
            const rowStyle = GROUP_STYLES[row.letter];
            return (
              <div key={row.letter} className="flex items-center gap-1">
                <span
                  className={`w-6 h-6 shrink-0 rounded flex items-center justify-center text-[10px] font-black border ${rowStyle.solidClass}`}
                >
                  {row.letter}
                </span>
                <div className="grid grid-cols-15 gap-0.5 flex-1">
                  {Array.from({ length: row.count }, (_, idx) => row.start + idx).map(
                    (num) => {
                      const isCalled = calledSet.has(num);
                      const isLatest = latestNum === num;
                      const isWin = winSet.has(num);
                      return (
                        <div
                          key={num}
                          className={`h-6 flex items-center justify-center rounded-[4px] font-mono text-[9px] font-bold tabular-nums border transition-all ${
                            isLatest
                              ? `${rowStyle.solidClass} ring-2 ring-white font-black scale-110 z-10 shadow-md`
                              : isWin
                                ? `${rowStyle.solidClass} ring-1 ring-yellow-300 font-black`
                                : isCalled
                                  ? isLight
                                    ? `${rowStyle.badgeLightClass} font-black`
                                    : `${rowStyle.badgeDarkClass} font-black`
                                  : isLight
                                    ? rowStyle.softCellLightClass
                                    : rowStyle.softCellDarkClass
                          }`}
                        >
                          {num}
                        </div>
                      );
                    },
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default CalledNumbersMiniTable;
