import React from "react";
import { View, Language, User } from "../types";
import { APP_CONFIG, isAuthorizedAdminOrOwner } from "../config";
import { getUserReferralId } from "../lib/utils";
import { createTranslator, LANGUAGE_META } from "../services/i18n";

interface SidebarProps {
  onClose: () => void;
  onNavigate: (view: View) => void;
  onOpenAssistant: () => void;
  currentLang: Language;
  onLangChange: (lang: Language) => void;
  onLogout: () => void;
  user: User;
  soundEnabled: boolean;
  onToggleSound: () => void;
}

const Sidebar: React.FC<SidebarProps> = ({
  onClose,
  onNavigate,
  onOpenAssistant,
  currentLang,
  onLangChange,
  onLogout,
  user,
  soundEnabled,
  onToggleSound,
}) => {
  const t = createTranslator(currentLang);
  const langOptions = [Language.ENGLISH, Language.AMHARIC, Language.OROMOO];
  const canAccessAdminTools = isAuthorizedAdminOrOwner(
    user.email,
    user.phone || user.mobile,
  );

  return (
    <div className="fixed inset-0 z-50 flex">
      <div
        className="absolute inset-0 bg-black/80 backdrop-blur-sm transition-opacity"
        onClick={onClose}
      ></div>
      <div className="relative w-80 h-full bg-hb-surface shadow-[25px_0_50px_-12px_rgba(0,0,0,0.5)] flex flex-col slide-in-left border-r border-hb-border">
        <div className="bg-[#121212] p-10 text-white relative overflow-hidden border-b border-hb-border">
          <div className="relative z-10 flex flex-col items-center">
            <div className="w-24 h-24 rounded-[2rem] bg-sky-500/10 p-3 mb-4 shadow-inner border border-sky-400/25 flex items-center justify-center">
              <img
                src="/assets/ethiolottory-logo.png"
                alt={t("brandFullName")}
                className="w-full h-full object-contain drop-shadow-[0_6px_16px_rgba(56,189,248,0.3)]"
              />
            </div>
            <div className="flex flex-col items-center leading-tight font-black tracking-tight italic uppercase drop-shadow-[0_2px_10px_rgba(56,189,248,0.35)] text-center">
              <span className="text-xl text-sky-400">{t("brandPrimary")}</span>
              <span className="text-2xl text-sky-300">{t("brandSecondary")}</span>
            </div>
            <div className="text-[11px] font-black uppercase opacity-60 tracking-widest mt-1">
              {t("masterTierPlayer")}
            </div>
            <div className="mt-2 bg-hb-gold/15 border border-hb-gold/30 text-hb-gold px-3 py-0.5 rounded-full text-[10px] font-black font-mono tracking-widest">
              ID: {getUserReferralId(user)}
            </div>
          </div>
          <i className="fas fa-certificate absolute -right-8 -top-8 text-white/5 text-[14rem] rotate-45"></i>
        </div>

        <div className="flex-1 overflow-y-auto py-8 px-6 no-scrollbar bg-hb-surface">
          <div className="mb-8">
            <h4 className="text-[11px] font-black text-hb-muted uppercase tracking-[0.2em] mb-4">
              {t("navigation")}
            </h4>
            <div className="space-y-1.5">
              <SidebarLink
                icon="fa-home"
                color="text-white"
                bg="bg-[#121212] group-hover:bg-hb-gold group-hover:text-hb-blueblack"
                label={t("dashboardHome")}
                onClick={() => onNavigate("home")}
              />
              <SidebarLink
                icon="fa-th"
                color="text-white"
                bg="bg-[#121212] group-hover:bg-hb-gold group-hover:text-hb-blueblack"
                label={t("cardGallery")}
                onClick={() => onNavigate("all-cards")}
              />
              <SidebarLink
                icon="fa-file-invoice-dollar"
                color="text-white"
                bg="bg-[#121212] group-hover:bg-hb-gold group-hover:text-hb-blueblack"
                label={t("paymentProof")}
                onClick={() => onNavigate("payment-proof")}
              />
              <SidebarLink
                icon="fa-robot"
                color="text-hb-gold"
                bg="bg-[#121212] group-hover:bg-hb-gold group-hover:text-hb-blueblack"
                label={t("aiAssistantMenu")}
                onClick={() => {
                  onClose();
                  onOpenAssistant();
                }}
              />
              <SidebarLink
                icon="fa-user-circle"
                color="text-white"
                bg="bg-[#121212] group-hover:bg-hb-gold group-hover:text-hb-blueblack"
                label={t("profileSettings")}
                onClick={() => onNavigate("profile")}
              />
              {canAccessAdminTools && (
                <>
                  <SidebarLink
                    icon="fa-shield-alt"
                    color="text-hb-gold"
                    bg="bg-[#121212] group-hover:bg-hb-gold group-hover:text-hb-blueblack"
                    label={t("adminPortal")}
                    onClick={() => {
                      window.location.href = "/admin";
                    }}
                  />
                  <SidebarLink
                    icon="fa-bullhorn"
                    color="text-white"
                    bg="bg-[#121212] group-hover:bg-hb-gold group-hover:text-hb-blueblack"
                    label={t("promoCreator")}
                    onClick={() => onNavigate("promo")}
                  />
                  <SidebarLink
                    icon="fa-database"
                    color="text-hb-gold"
                    bg="bg-[#121212] group-hover:bg-hb-gold group-hover:text-hb-blueblack"
                    label={t("sqlAdmin")}
                    onClick={() => onNavigate("sql-admin")}
                  />
                </>
              )}
              <SidebarLink
                icon="fa-cog"
                color="text-white"
                bg="bg-[#121212] group-hover:bg-hb-gold group-hover:text-hb-blueblack"
                label={t("appSettings")}
                onClick={() => onNavigate("settings")}
              />
            </div>
          </div>

          <div className="mb-8">
            <h4 className="text-[11px] font-black text-hb-muted uppercase tracking-[0.2em] mb-4">
              {t("soundPreferences")}
            </h4>
            <button
              onClick={onToggleSound}
              className="w-full flex items-center justify-between py-3.5 text-white hover:text-hb-gold transition-all group rounded-2xl px-3 hover:bg-[#121212] border border-transparent hover:border-hb-border/50"
            >
              <div className="flex items-center gap-4">
                <div
                  className={`w-10 h-10 rounded-2xl flex items-center justify-center transition-all shadow-inner border border-hb-border/20 bg-[#121212] group-hover:bg-hb-gold group-hover:text-hb-blueblack ${soundEnabled ? "text-hb-gold" : "text-hb-muted"}`}
                >
                  <i className={`fas ${soundEnabled ? "fa-volume-up" : "fa-volume-mute"} text-lg`}></i>
                </div>
                <span className="font-bold text-sm tracking-tight">{t("gameSounds")}</span>
              </div>
              <div
                className={`w-12 h-6 rounded-full p-1 transition-colors ${soundEnabled ? "bg-hb-gold" : "bg-hb-muted/20"}`}
              >
                <div
                  className={`w-4 h-4 rounded-full bg-white transition-transform ${soundEnabled ? "translate-x-6" : "translate-x-0"}`}
                ></div>
              </div>
            </button>
          </div>

          <div>
            <h4 className="text-[11px] font-black text-hb-muted uppercase tracking-[0.2em] mb-3">
              {t("languageLabel")}
            </h4>
            <div className="grid grid-cols-1 gap-2.5">
              {langOptions.map((code) => (
                <LangBtn
                  key={code}
                  active={currentLang === code}
                  onClick={() => onLangChange(code)}
                >
                  {LANGUAGE_META[code].nativeName}
                </LangBtn>
              ))}
            </div>
          </div>

          <div className="mt-8">
            <h4 className="text-[11px] font-black text-hb-muted uppercase tracking-[0.2em] mb-4">
              {t("customerSupport")}
            </h4>
            <div className="space-y-2">
              <a
                href={`mailto:${APP_CONFIG.SUPPORT.EMAIL}`}
                className="flex items-center gap-3 p-3 rounded-2xl bg-[#121212] border border-hb-border/50 hover:border-hb-gold/40 transition-colors"
              >
                <div className="w-8 h-8 rounded-xl bg-red-500/15 text-red-400 flex items-center justify-center shrink-0">
                  <i className="fas fa-envelope text-xs"></i>
                </div>
                <div className="min-w-0">
                  <div className="text-[9px] font-black uppercase text-hb-muted">
                    {t("emailSupport")}
                  </div>
                  <div className="text-[11px] font-bold text-white truncate">
                    {APP_CONFIG.SUPPORT.EMAIL}
                  </div>
                </div>
              </a>
              <a
                href={APP_CONFIG.SUPPORT.TELEGRAM_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-3 p-3 rounded-2xl bg-[#121212] border border-hb-border/50 hover:border-hb-gold/40 transition-colors"
              >
                <div className="w-8 h-8 rounded-xl bg-sky-500/15 text-sky-400 flex items-center justify-center shrink-0">
                  <i className="fab fa-telegram-plane text-xs"></i>
                </div>
                <div className="min-w-0">
                  <div className="text-[9px] font-black uppercase text-hb-muted">
                    {t("telegramLabel")}
                  </div>
                  <div className="text-[11px] font-bold text-white truncate">
                    {APP_CONFIG.SUPPORT.TELEGRAM_HANDLE}
                  </div>
                </div>
              </a>
              <a
                href={APP_CONFIG.SUPPORT.TELEGRAM_CHANNEL_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-3 p-3 rounded-2xl bg-[#121212] border border-hb-border/50 hover:border-hb-gold/40 transition-colors"
              >
                <div className="w-8 h-8 rounded-xl bg-cyan-500/15 text-cyan-400 flex items-center justify-center shrink-0">
                  <i className="fas fa-bullhorn text-xs"></i>
                </div>
                <div className="min-w-0">
                  <div className="text-[9px] font-black uppercase text-hb-muted">
                    {t("telegramChannelLabel")}
                  </div>
                  <div className="text-[11px] font-bold text-white truncate">
                    {APP_CONFIG.SUPPORT.TELEGRAM_CHANNEL_HANDLE}
                  </div>
                </div>
              </a>
            </div>
          </div>
        </div>

        <div className="p-6 border-t border-hb-border flex flex-col gap-3 bg-[#121212]">
          <button
            onClick={onLogout}
            className="w-full flex items-center justify-center gap-3 bg-red-500/10 border border-red-500/20 text-red-500 px-4 py-3.5 rounded-2xl shadow-md active:scale-95 transition-all text-[12px] font-black uppercase tracking-[0.2em] hover:bg-red-500 hover:text-white"
          >
            <i className="fas fa-sign-out-alt"></i>
            {t("logoutGame")}
          </button>
          <div className="flex items-center justify-between opacity-40 px-2">
            <span className="text-[10px] font-black text-hb-muted italic">
              V 3.0.1
            </span>
            <div className="flex gap-2">
              <i className="fab fa-telegram-plane"></i>
              <i className="fas fa-shield-alt"></i>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

const SidebarLink: React.FC<{
  icon: string;
  color: string;
  bg: string;
  label: string;
  onClick: () => void;
}> = ({ icon, color, bg, label, onClick }) => (
  <button
    onClick={onClick}
    className="w-full flex items-center gap-4 py-3 text-white hover:text-hb-gold transition-all group rounded-2xl px-3 hover:bg-[#121212] border border-transparent hover:border-hb-border/50"
  >
    <div
      className={`w-10 h-10 rounded-2xl flex items-center justify-center transition-all shadow-inner border border-hb-border/20 ${bg} ${color}`}
    >
      <i className={`fas ${icon} text-base`}></i>
    </div>
    <span className="font-bold text-sm tracking-tight text-left">{label}</span>
  </button>
);

const LangBtn: React.FC<{
  children: React.ReactNode;
  active: boolean;
  onClick: () => void;
}> = ({ children, active, onClick }) => (
  <button
    onClick={onClick}
    className={`p-3.5 rounded-2xl text-[13px] font-black text-left transition-all border ${active ? "bg-hb-gold text-hb-blueblack border-hb-gold shadow-sm" : "bg-[#121212] text-hb-muted border-hb-border hover:border-hb-muted"}`}
  >
    {children}
  </button>
);

export default Sidebar;
