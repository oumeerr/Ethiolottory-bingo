import React, { useState } from "react";
import { APP_CONFIG } from "../config";
import { Language } from "../types";
import { createTranslator } from "../services/i18n";

interface SupportChannelsProps {
  variant?: "dark" | "light";
  compact?: boolean;
  lang?: Language;
}

const SupportChannels: React.FC<SupportChannelsProps> = ({
  variant = "dark",
  compact = false,
  lang = Language.ENGLISH,
}) => {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const t = createTranslator(lang);

  const handleCopy = (key: string, value: string) => {
    navigator.clipboard.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const channels = [
    {
      key: "email",
      label: t("emailSupport"),
      value: APP_CONFIG.SUPPORT.EMAIL,
      href: `mailto:${APP_CONFIG.SUPPORT.EMAIL}?subject=ETHIOLOTTORY%20BINGO%20Support`,
      icon: "fas fa-envelope",
      accent: "bg-red-500/15 text-red-400 border-red-500/25",
    },
    {
      key: "telegram",
      label: t("telegramLabel"),
      value: APP_CONFIG.SUPPORT.TELEGRAM_HANDLE,
      href: APP_CONFIG.SUPPORT.TELEGRAM_URL,
      icon: "fab fa-telegram-plane",
      accent: "bg-sky-500/15 text-sky-400 border-sky-500/25",
    },
    {
      key: "telegram-channel",
      label: t("telegramChannelLabel"),
      value: APP_CONFIG.SUPPORT.TELEGRAM_CHANNEL_HANDLE,
      href: APP_CONFIG.SUPPORT.TELEGRAM_CHANNEL_URL,
      icon: "fas fa-bullhorn",
      accent: "bg-cyan-500/15 text-cyan-400 border-cyan-500/25",
    },
  ];

  const isLight = variant === "light";

  return (
    <div
      className={
        compact
          ? "space-y-2"
          : `rounded-2xl border p-4 space-y-3 ${
              isLight
                ? "bg-slate-50 border-slate-200"
                : "bg-hb-surface border-hb-border"
            }`
      }
    >
      {!compact && (
        <div className="flex items-center justify-between">
          <div>
            <h4
              className={`text-xs font-black uppercase tracking-widest ${
                isLight ? "text-hb-navy" : "text-white"
              }`}
            >
              {t("customerSupport")}
            </h4>
            <p className="text-[10px] font-bold text-hb-muted">
              {t("directAssistance247")}
            </p>
          </div>
          <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-md bg-hb-gold/15 text-hb-gold border border-hb-gold/25">
            {t("fastReply")}
          </span>
        </div>
      )}

      <div className="space-y-2">
        {channels.map((ch) => (
          <div
            key={ch.key}
            className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border transition-colors ${
              isLight
                ? "bg-white border-slate-200 hover:border-slate-300"
                : "bg-[#121212] border-hb-border/80 hover:border-hb-gold/30"
            }`}
          >
            <a
              href={ch.href}
              target={ch.key === "email" ? undefined : "_blank"}
              rel={ch.key === "email" ? undefined : "noopener noreferrer"}
              className="flex items-center gap-3 flex-1 min-w-0"
            >
              <div
                className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${ch.accent}`}
              >
                <i className={`${ch.icon} text-sm`}></i>
              </div>
              <div className="min-w-0">
                <div className="text-[9px] font-black uppercase tracking-wider text-hb-muted">
                  {ch.label}
                </div>
                <div
                  className={`text-xs font-bold truncate ${
                    isLight ? "text-hb-navy" : "text-white"
                  }`}
                >
                  {ch.value}
                </div>
              </div>
            </a>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => handleCopy(ch.key, ch.value)}
                className={`px-2.5 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-wider border transition-all ${
                  copiedKey === ch.key
                    ? "bg-emerald-500 text-white border-emerald-500"
                    : isLight
                      ? "bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200"
                      : "bg-white/5 text-hb-muted border-white/10 hover:text-white"
                }`}
              >
                {copiedKey === ch.key ? t("copied") : t("copy")}
              </button>
              <a
                href={ch.href}
                target={ch.key === "email" ? undefined : "_blank"}
                rel={ch.key === "email" ? undefined : "noopener noreferrer"}
                className="px-2.5 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-wider bg-hb-gold text-hb-blueblack hover:brightness-110 transition-all"
              >
                {t("open")}
              </a>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default SupportChannels;
