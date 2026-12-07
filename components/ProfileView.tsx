import React, { useState } from "react";
import { Language, User } from "../types";
import { getUserReferralId, buildInviteLink } from "../lib/utils";
import { createTranslator } from "../services/i18n";
import { safeReadJson } from "../lib/safeJson";

interface ProfileViewProps {
  user: User;
  setUser: React.Dispatch<React.SetStateAction<User>>;
  lang: Language;
}

const ProfileView: React.FC<ProfileViewProps> = ({ user, setUser, lang }) => {
  const t = createTranslator(lang);
  const [editing, setEditing] = useState(false);
  const [newUsername, setNewUsername] = useState(user.username);
  const [newPhone, setNewPhone] = useState(user.phone || user.mobile || "");
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const bonusBalance = user.bonus_balance || 0;
  const referralId = getUserReferralId(user);
  const inviteLink = buildInviteLink(referralId);
  const savedPhone = (user.phone || user.mobile || "").trim();

  const openEditor = () => {
    setNewUsername(user.username);
    setNewPhone(savedPhone);
    setFeedback(null);
    setEditing(true);
  };

  const handleSave = async () => {
    if (!newUsername.trim()) return;

    setLoading(true);
    setFeedback(null);
    try {
      const response = await fetch("/api/profile/update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: user.telegram_id,
          username: newUsername.trim(),
          phone: newPhone.trim(),
        }),
      });

      const data = await safeReadJson<{
        error?: string;
        profile?: { phone?: string; username?: string };
      }>(response);
      if (!response.ok) {
        throw new Error(data.error || t("profileUpdateFailedMsg"));
      }

      const updatedPhone =
        (data.profile?.phone as string | undefined) ?? newPhone.trim();
      const updatedUsername =
        (data.profile?.username as string | undefined) ?? newUsername.trim();

      setUser((prev) => ({
        ...prev,
        username: updatedUsername,
        mobile: updatedPhone || "",
        phone: updatedPhone || "",
      }));
      setNewUsername(updatedUsername);
      setNewPhone(updatedPhone || "");
      setEditing(false);
      setFeedback({ type: "success", text: t("profileUpdatedMsg") });
    } catch (err) {
      const msg = err instanceof Error ? err.message : t("profileUpdateFailedMsg");
      setFeedback({ type: "error", text: msg });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-4">
      <div className="flex flex-col items-center text-center py-8">
        <div className="relative mb-4">
          <img
            src={user.photo}
            alt={user.username}
            className="w-24 h-24 rounded-full border-4 border-white shadow-xl"
          />
          <button
            type="button"
            onClick={openEditor}
            className="absolute bottom-0 right-0 w-8 h-8 bg-hb-gold text-hb-blueblack rounded-full flex items-center justify-center shadow-lg"
          >
            <i className="fas fa-camera text-xs"></i>
          </button>
        </div>

        {feedback && (
          <div
            className={`w-full max-w-[300px] mb-4 px-3.5 py-2.5 rounded-xl border text-xs font-bold ${
              feedback.type === "success"
                ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400"
                : "bg-red-500/10 border-red-500/30 text-red-400"
            }`}
          >
            {feedback.text}
          </div>
        )}

        {editing ? (
          <div className="flex flex-col items-stretch gap-4 animate-in fade-in zoom-in duration-200 w-full max-w-[300px]">
            <div className="space-y-1.5 text-left">
              <label className="text-[10px] font-black text-hb-muted uppercase tracking-widest ml-1">
                {t("username")}
              </label>
              <input
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                className="w-full bg-[#1A1A1A] border border-hb-border px-4 py-3 rounded-2xl font-bold outline-none text-white focus:border-hb-gold/50 transition-colors"
                placeholder={t("username")}
              />
            </div>
            <div className="space-y-1.5 text-left">
              <label className="text-[10px] font-black text-hb-muted uppercase tracking-widest ml-1">
                {t("linkedMobile")}
              </label>
              <input
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                className="w-full bg-[#1A1A1A] border border-hb-border px-4 py-3 rounded-2xl font-bold outline-none text-white focus:border-hb-gold/50 transition-colors"
                placeholder="+251912345678"
              />
            </div>

            <div className="flex gap-2 pt-2">
              <button
                onClick={handleSave}
                disabled={loading}
                className="flex-1 bg-hb-gold text-hb-blueblack font-black text-[11px] uppercase tracking-widest h-12 rounded-2xl active:scale-95 transition-transform"
              >
                {loading ? <i className="fas fa-spinner fa-spin mr-2"></i> : null}
                {t("saveChanges")}
              </button>
              <button
                onClick={() => { setEditing(false); setFeedback(null); }}
                disabled={loading}
                className="px-6 bg-hb-surface border border-hb-border text-hb-muted font-black text-[11px] uppercase tracking-widest h-12 rounded-2xl active:scale-95 transition-transform"
              >
                {t("exit")}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <h2 className="text-2xl font-black text-hb-gold">
              {user.username}
            </h2>
            <button
              onClick={openEditor}
              className="text-gray-300 hover:text-gray-500 transition-colors"
            >
              <i className="fas fa-edit text-sm"></i>
            </button>
          </div>
        )}
      </div>

      <div className="space-y-3 mb-6">
        <div className="bg-hb-surface p-3 rounded-xl border border-hb-border w-full flex justify-between items-center">
          <span className="text-[10px] font-bold text-hb-muted uppercase">
            {t("userReferralId")}
          </span>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard.writeText(referralId);
              setFeedback({ type: "success", text: `ID ${referralId} — ${t("copied")}` });
            }}
            className="text-xs font-black text-hb-gold font-mono select-all flex items-center gap-2 hover:brightness-110"
          >
            <span>{referralId}</span>
            <i className="fas fa-copy text-[10px] opacity-70"></i>
          </button>
        </div>
        <div className="bg-hb-surface p-3 rounded-xl border border-hb-border w-full flex justify-between items-center gap-2">
          <span className="text-[10px] font-bold text-hb-muted uppercase">
            {t("linkedMobile")}
          </span>
          {savedPhone ? (
            <div className="flex items-center gap-2">
              <span className="text-xs font-black text-hb-gold font-mono">
                {savedPhone}
              </span>
              <span
                className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-md border ${
                  user.phone_verified
                    ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                    : "bg-amber-500/15 text-amber-400 border-amber-500/30"
                }`}
              >
                {user.phone_verified ? t("verifiedBadge") : t("unverifiedBadge")}
              </span>
            </div>
          ) : (
            <button
              type="button"
              onClick={openEditor}
              className="text-[11px] font-black text-amber-400 hover:underline flex items-center gap-1.5"
            >
              <i className="fas fa-plus-circle text-[10px]"></i>
              {t("addPhoneNumberBtn")}
            </button>
          )}
        </div>
        {user.email && (
          <div className="bg-hb-surface p-3 rounded-xl border border-hb-border w-full flex justify-between items-center gap-2">
            <span className="text-[10px] font-bold text-hb-muted uppercase">
              {t("emailLabel")}
            </span>
            <span className="text-xs font-bold text-white truncate max-w-[65%]">
              {user.email}
            </span>
          </div>
        )}
        <div className="bg-hb-surface p-3 rounded-xl border border-hb-border w-full flex justify-between items-center">
          <span className="text-[10px] font-bold text-hb-muted uppercase">
            {t("bonusFunds")}
          </span>
          <span className="text-xs font-black text-hb-gold">
            {bonusBalance.toLocaleString()} {t("etb")}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 mb-8">
        <div className="bg-white p-4 rounded-3xl shadow-sm border border-gray-100 flex flex-col items-center">
          <span className="text-[10px] font-black text-gray-400 uppercase mb-1">
            {t("referrals")}
          </span>
          <span className="text-2xl font-black text-hb-gold/60">
            {user.referrals}
          </span>
        </div>
        <div className="bg-white p-4 rounded-3xl shadow-sm border border-gray-100 flex flex-col items-center">
          <span className="text-[10px] font-black text-gray-400 uppercase mb-1">
            {t("totalWins")}
          </span>
          <span className="text-2xl font-black text-hb-gold">{user.games_won || 0}</span>
        </div>
      </div>

      <div className="bg-[#121212] p-6 rounded-3xl text-white shadow-xl relative overflow-hidden border border-hb-border">
        <h3 className="text-lg font-black mb-1 italic relative z-10 text-hb-gold">
          {t("referAndEarnUpper")}
        </h3>
        <p className="text-[10px] opacity-60 mb-6 relative z-10 font-bold uppercase tracking-widest leading-normal">
          {t("referDescProfile")}
        </p>

        <div className="space-y-4 relative z-10">
          <div className="bg-hb-surface p-4 rounded-2xl border border-hb-border flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-[8px] font-black text-hb-muted uppercase tracking-widest">
                {t("yourAppInviteLink")}
              </span>
              <span className="text-[9px] font-black font-mono text-hb-gold">
                ID: {referralId}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-mono truncate mr-2 font-black text-hb-gold">
                {inviteLink}
              </span>
              <button
                onClick={() => {
                  navigator.clipboard.writeText(inviteLink);
                  setFeedback({ type: "success", text: t("copied") });
                }}
                className="bg-hb-gold text-hb-blueblack px-3 py-1.5 rounded-xl text-[10px] font-bold whitespace-nowrap active:scale-95 transition-transform"
              >
                {t("copy")}
              </button>
            </div>
          </div>
        </div>

        <div className="mt-6 flex flex-col items-center gap-1">
          <p className="text-[9px] text-center text-hb-gold font-black italic">
            {t("bonusSplitNote")}
          </p>
          <p className="text-[8px] text-center text-hb-muted uppercase tracking-widest opacity-40">
            {t("creditedWhenEntered")}
          </p>
        </div>
        <i className="fas fa-link absolute -right-4 -bottom-4 text-hb-gold/5 text-7xl rotate-12"></i>
      </div>
    </div>
  );
};

export default ProfileView;
