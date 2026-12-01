import React from "react";
import { Language } from "../types";
import { createTranslator } from "../services/i18n";

interface HowToPlayViewProps {
  lang: Language;
}

const HowToPlayView: React.FC<HowToPlayViewProps> = ({ lang }) => {
  const t = createTranslator(lang);

  return (
    <div className="p-6 pb-20">
      <div className="mb-10 text-center flex flex-col items-center">
        <h2 className="text-2xl font-black text-hb-gold mb-1 italic tracking-tight uppercase">
          {t("masterGuide")}
        </h2>
        <p className="text-[11px] text-hb-muted font-bold uppercase tracking-widest mb-6">
          {t("masterEngineSub")}
        </p>

        <div className="pt-6 border-t border-hb-border w-full flex flex-col items-center">
          <span className="text-[9px] font-black text-hb-muted uppercase tracking-[0.4em] mb-2">
            {t("poweredBy")}
          </span>
          <div className="flex flex-col items-center leading-none font-black italic tracking-tighter uppercase">
            <div className="text-lg">
              <span className="text-green-500">ETHIO</span>
              <span className="text-yellow-400">LOTTORY</span>
            </div>
            <span className="text-red-500 text-2xl">BINGO</span>
          </div>
        </div>
      </div>

      <div className="space-y-8">
        <div className="space-y-6">
          <Step num="1" title={t("step1Title")} desc={t("step1Desc")} />
          <Step num="2" title={t("step2Title")} desc={t("step2Desc")} />
          <Step num="3" title={t("step3Title")} desc={t("step3Desc")} />
          <Step num="4" title={t("step4Title")} desc={t("step4Desc")} />
        </div>

        <div className="pt-8 border-t border-hb-border">
          <h3 className="text-xs font-black text-hb-gold uppercase mb-6 tracking-[0.2em] italic flex items-center gap-2">
            <i className="fas fa-star text-hb-gold"></i> {t("validWinningPatterns")}
          </h3>

          <div className="space-y-6">
            <PatternCard
              name={t("patternMainDiagonal")}
              definition={t("patternMainDiagonalDesc")}
              pattern={[
                [1, 0, 0, 0, 0],
                [0, 1, 0, 0, 0],
                [0, 0, 1, 0, 0],
                [0, 0, 0, 1, 0],
                [0, 0, 0, 0, 1],
              ]}
            />

            <PatternCard
              name={t("patternHorizontalRow")}
              definition={t("patternHorizontalRowDesc")}
              pattern={[
                [1, 1, 1, 1, 1],
                [0, 0, 0, 0, 0],
                [0, 0, 0, 0, 0],
                [0, 0, 0, 0, 0],
                [0, 0, 0, 0, 0],
              ]}
            />

            <PatternCard
              name={t("patternVerticalColumn")}
              definition={t("patternVerticalColumnDesc")}
              pattern={[
                [1, 0, 0, 0, 0],
                [1, 0, 0, 0, 0],
                [1, 0, 0, 0, 0],
                [1, 0, 0, 0, 0],
                [1, 0, 0, 0, 0],
              ]}
            />

            <PatternCard
              name={t("patternFourCorners")}
              definition={t("patternFourCornersDesc")}
              pattern={[
                [1, 0, 0, 0, 1],
                [0, 0, 0, 0, 0],
                [0, 0, 0, 0, 0],
                [0, 0, 0, 0, 0],
                [1, 0, 0, 0, 1],
              ]}
            />
          </div>
        </div>
      </div>

      <div className="mt-12 p-8 bg-hb-navy rounded-[2.5rem] text-white text-center shadow-2xl border-4 border-hb-gold/20">
        <div className="flex justify-center gap-1 mb-4">
          {[...Array(5)].map((_, i) => (
            <i key={i} className="fas fa-star text-hb-gold text-[10px]"></i>
          ))}
        </div>
        <p className="text-[12px] font-black uppercase tracking-widest text-hb-gold mb-3 italic">
          {t("fairPlayCardTitle")}
        </p>
        <p className="text-xs leading-relaxed font-medium opacity-80">
          {t("fairPlayCardDesc")}
        </p>
      </div>
    </div>
  );
};

const Step: React.FC<{ num: string; title: string; desc: string }> = ({
  num,
  title,
  desc,
}) => (
  <div className="flex gap-5 group">
    <div className="w-12 h-12 rounded-[18px] bg-hb-navy text-hb-gold flex items-center justify-center font-black shrink-0 shadow-lg border-2 border-hb-gold/20 transition-transform group-hover:scale-110">
      {num}
    </div>
    <div>
      <h4 className="font-black text-white text-[14px] uppercase tracking-tight mb-1">
        {title}
      </h4>
      <p className="text-[12px] text-hb-muted font-semibold leading-relaxed">
        {desc}
      </p>
    </div>
  </div>
);

const PatternCard: React.FC<{
  name: string;
  definition: string;
  pattern: number[][];
}> = ({ name, definition, pattern }) => (
  <div className="bg-white p-6 rounded-[2.5rem] border border-hb-border shadow-md flex items-center gap-6 hover:border-hb-gold/30 transition-colors">
    <div className="grid grid-cols-5 gap-1.5 shrink-0 p-3 bg-hb-bg rounded-2xl border border-hb-border shadow-inner">
      {pattern.flat().map((cell, i) => (
        <div
          key={i}
          className={`w-3.5 h-3.5 rounded-sm ${cell === 1 ? "bg-hb-gold shadow-[0_0_10px_rgba(249,115,22,0.5)]" : "bg-slate-200"}`}
        />
      ))}
    </div>
    <div className="flex-1">
      <h4 className="font-black text-hb-navy text-[14px] uppercase italic mb-1 tracking-tight">
        {name}
      </h4>
      <p className="text-[11px] text-hb-muted leading-snug font-semibold">
        {definition}
      </p>
    </div>
  </div>
);

export default HowToPlayView;
