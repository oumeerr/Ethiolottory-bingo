import React, { useState } from "react";
import { Language } from "../types";
import { createTranslator, LANGUAGE_META } from "../services/i18n";
import SupportChannels from "./SupportChannels";

interface SettingsViewProps {
  soundEnabled: boolean;
  onToggleSound: () => void;
  lang: Language;
  onLangChange: (lang: Language) => void;
  onOpenAssistant: () => void;
}

const SettingsView: React.FC<SettingsViewProps> = ({
  soundEnabled,
  onToggleSound,
  lang,
  onLangChange,
  onOpenAssistant,
}) => {
  const [vibration, setVibration] = useState(true);
  const [notifications, setNotifications] = useState(true);
  const t = createTranslator(lang);
  const langOptions = [Language.ENGLISH, Language.AMHARIC, Language.OROMOO];

  return (
    <div className="p-5 pb-20">
      <div className="mb-6">
        <h2 className="text-2xl font-black text-white mb-1 italic tracking-tight uppercase">
          {t("appSettings")}
        </h2>
        <p className="text-[11px] text-hb-muted font-bold uppercase tracking-widest">
          {t("preferencesConfig")}
        </p>
      </div>

      {/* Language Selection Card */}
      <div className="bg-hb-surface rounded-[24px] border border-hb-border overflow-hidden shadow-sm mb-6 p-5">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h3 className="text-xs font-black text-hb-gold uppercase tracking-widest">
              {t("languageLabel")}
            </h3>
            <p className="text-[11px] text-hb-muted font-medium">
              {t("languageSub")}
            </p>
          </div>
          <i className="fas fa-globe text-hb-gold text-lg"></i>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {langOptions.map((code) => (
            <button
              key={code}
              type="button"
              onClick={() => onLangChange(code)}
              className={`py-3 px-2 rounded-xl text-xs font-black transition-all border ${
                lang === code
                  ? "bg-hb-gold text-hb-blueblack border-hb-gold shadow-md"
                  : "bg-[#121212] text-hb-muted border-hb-border hover:text-white"
              }`}
            >
              {LANGUAGE_META[code].nativeName}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white rounded-[24px] border border-hb-border overflow-hidden shadow-sm mb-6">
        <SettingItem
          icon="fa-volume-up"
          color="bg-hb-blue text-white"
          label={t("gameSounds")}
          value={soundEnabled}
          onChange={onToggleSound}
        />
        <SettingItem
          icon="fa-mobile-alt"
          color="bg-hb-gold text-white"
          label={t("hapticVibration")}
          value={vibration}
          onChange={setVibration}
        />
        <SettingItem
          icon="fa-bell"
          color="bg-hb-emerald text-white"
          label={t("pushNotifications")}
          value={notifications}
          onChange={setNotifications}
        />
      </div>

      <div className="bg-white rounded-[24px] border border-hb-border overflow-hidden shadow-sm mb-6 p-6">
        <h3 className="text-[12px] font-black text-hb-muted uppercase tracking-widest mb-4">
          {t("supportAndInfo")}
        </h3>
        <div className="space-y-3">
          <button
            type="button"
            onClick={onOpenAssistant}
            className="w-full py-4 bg-hb-gold text-hb-blueblack rounded-xl text-xs font-black uppercase flex items-center justify-center gap-2 hover:brightness-110 transition-all shadow-md"
          >
            <i className="fas fa-robot"></i>
            {t("openAiAssistant")}
          </button>

          <div className="flex justify-between items-center p-3 bg-slate-100 rounded-xl border border-slate-200">
            <span className="font-bold text-hb-navy text-sm">{t("version")}</span>
            <span className="font-black text-hb-muted text-xs uppercase tracking-wide">
              3.0.1
            </span>
          </div>
          <div className="flex justify-between items-center p-3 bg-slate-100 rounded-xl border border-slate-200">
            <span className="font-bold text-hb-navy text-sm">{t("buildId")}</span>
            <span className="font-black text-hb-muted text-xs uppercase tracking-wide">
              HB-2025-PRO
            </span>
          </div>
        </div>

        <div className="mt-6 pt-5 border-t border-slate-100">
          <SupportChannels variant="light" lang={lang} />
        </div>
      </div>
    </div>
  );
};

interface SettingItemProps {
  icon: string;
  color: string;
  label: string;
  value: boolean;
  onChange: (val: boolean) => void;
}

const SettingItem: React.FC<SettingItemProps> = ({
  icon,
  color,
  label,
  value,
  onChange,
}) => (
  <div className="flex items-center justify-between p-5 border-b border-hb-border last:border-0 hover:bg-slate-50 transition-colors">
    <div className="flex items-center gap-4">
      <div
        className={`w-10 h-10 rounded-full flex items-center justify-center shadow-sm ${color}`}
      >
        <i className={`fas ${icon} text-lg`}></i>
      </div>
      <span className="font-bold text-hb-navy text-sm">{label}</span>
    </div>
    <button
      onClick={() => onChange(!value)}
      className={`w-12 h-7 rounded-full p-1 transition-colors shadow-inner ${value ? "bg-hb-emerald" : "bg-gray-200"}`}
    >
      <div
        className={`w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${value ? "translate-x-5" : "translate-x-0"}`}
      />
    </button>
  </div>
);

export default SettingsView;
