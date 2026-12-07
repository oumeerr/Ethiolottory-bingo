import React, { useState, useEffect, useRef } from "react";
import { supabase } from "../services/supabaseClient";
import { Language, SupabaseProfile } from "../types";
import { APP_CONFIG } from "../config";
import { createTranslator, LANGUAGE_META } from "../services/i18n";
import { safeReadJson } from "../lib/safeJson";
import { Eye, EyeOff, Hash, Mail, Phone, Lock, ShieldCheck, ArrowRight, RefreshCw, CheckCircle2, AlertCircle } from "lucide-react";

interface LoginViewProps {
  lang: Language;
  onLangChange: (lang: Language) => void;
  onOpenAssistant: () => void;
  onLogin: (data?: SupabaseProfile) => void;
}

type AuthMode = "login" | "register" | "otp" | "forgot" | "reset_otp" | "new_password";

const LoginView: React.FC<LoginViewProps> = ({
  lang,
  onLangChange,
  onOpenAssistant,
  onLogin,
}) => {
  const t = createTranslator(lang);
  const langOptions = [Language.ENGLISH, Language.AMHARIC, Language.OROMOO];

  const [mode, setMode] = useState<AuthMode>("login");
  const [regMethod, setRegMethod] = useState<"phone" | "email">("phone");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  // Form Fields
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [referralCode, setReferralCode] = useState(() => {
    return localStorage.getItem("hb_referral_code") || "";
  });

  const handlePhoneDigitsChange = (raw: string) => {
    let digits = raw.replace(/\D/g, "");
    if (digits.startsWith("251") && digits.length > 9) {
      digits = digits.slice(3);
    } else if (digits.startsWith("0") && digits.length > 9) {
      digits = digits.slice(1);
    }
    setPhone(digits.slice(0, 9));
  };

  // OTP Timer
  const [timeLeft, setTimeLeft] = useState(180);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    if (mode === "otp" || mode === "reset_otp") {
      startTimer();
    } else {
      stopTimer();
    }
    return () => stopTimer();
  }, [mode]);

  const startTimer = () => {
    setTimeLeft(180);
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          if (timerRef.current) clearInterval(timerRef.current);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  };

  const stopTimer = () => {
    if (timerRef.current) clearInterval(timerRef.current);
  };

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s < 10 ? "0" : ""}${s}`;
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setSuccess(null);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier, password }),
      });
      const result = await safeReadJson<{ error?: string; profile?: SupabaseProfile }>(res);
      if (!res.ok) {
        throw new Error(result.error || "User not found or incorrect information");
      }
      const profileData = result.profile as SupabaseProfile;

      setSuccess(t("loginSuccessMsg"));
      setTimeout(() => onLogin(profileData || undefined), 800);
    } catch (err: unknown) {
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError("An unexpected error occurred during login");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setSuccess(null);

    if (password.length < 6) {
      setError(t("passwordMinLength"));
      setLoading(false);
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    const hasValidPhone = /^[79]\d{8}$/.test(phone);
    const hasValidEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail);

    if (regMethod === "phone" && !hasValidPhone) {
      setError(t("providePhoneOrEmailError"));
      setLoading(false);
      return;
    }

    if (regMethod === "email" && !hasValidEmail) {
      setError(t("providePhoneOrEmailError"));
      setLoading(false);
      return;
    }

    if (regMethod === "email" && phone.length > 0 && !hasValidPhone) {
      setError(t("providePhoneOrEmailError"));
      setLoading(false);
      return;
    }

    try {
      const phonePayload = hasValidPhone ? `+251${phone}` : undefined;
      const emailPayload = regMethod === "email" ? cleanEmail : undefined;

      const regRes = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: username.trim() || undefined,
          phone: phonePayload,
          email: emailPayload,
          password,
          referralCode: referralCode.trim() || undefined,
        }),
      });
      const regData = await safeReadJson<{ error?: string; profile?: SupabaseProfile }>(regRes);
      if (!regRes.ok) {
        throw new Error(regData.error || "Registration failed");
      }

      const profileData = regData.profile as SupabaseProfile;
      const assignedId = profileData?.referral_id || String(profileData?.telegram_id || "");
      setSuccess(
        assignedId
          ? t("accountCreatedSuccess", { id: assignedId })
          : t("loginSuccessMsg")
      );
      setTimeout(() => onLogin(profileData || undefined), 700);
    } catch (err: unknown) {
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError("An unexpected error occurred during registration");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setSuccess(null);

    try {
      const checkRes = await fetch("/api/auth/check-user", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier }),
      });
      const checkData = await safeReadJson<{ exists?: boolean; error?: string }>(checkRes);
      if (!checkRes.ok || !checkData.exists) {
        throw new Error(checkData.error || "No account matched these credentials");
      }

      const otpRes = await fetch("/api/auth/send-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier }),
      });
      const otpData = await safeReadJson<{ devOtp?: string }>(otpRes).catch(() => ({} as { devOtp?: string }));

      setSuccess(
        otpData.devOtp
          ? `OTP: ${otpData.devOtp}`
          : t("enterOtpSubtitle")
      );
      setMode("reset_otp");
    } catch (err: unknown) {
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError("Failed to process recovery. Please contact support.");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    if (password !== confirmPassword) {
      setError(t("passwordsMismatch"));
      setLoading(false);
      return;
    }

    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier, password }),
      });
      const data = await safeReadJson<{ error?: string }>(res);
      if (!res.ok) throw new Error(data.error || "Could not update password.");

      setSuccess(t("loginSuccessMsg"));
      setTimeout(() => {
        setMode("login");
        setPassword("");
        setConfirmPassword("");
      }, 1500);
    } catch (err: unknown) {
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError("Could not update password. Try again later.");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const identifierValue = mode === "otp" ? "+251" + phone : identifier;

      const res = await fetch("/api/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: identifierValue, otp }),
      });

      if (!res.ok) throw new Error("Invalid OTP code.");

      if (mode === "reset_otp") {
        setMode("new_password");
        setSuccess(t("verified"));
      } else {
        const regRes = await fetch("/api/auth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            username,
            phone: "+251" + phone,
            password,
            referralCode: referralCode.trim(),
          }),
        });
        const regData = await safeReadJson<{ error?: string; profile?: SupabaseProfile }>(regRes);
        if (!regRes.ok) throw new Error(regData.error || "Registration failed");
        const profileData = regData.profile as SupabaseProfile;

        const assignedId = profileData?.referral_id || String(profileData?.telegram_id || "");
        setSuccess(
          assignedId
            ? `ID: ${assignedId}`
            : t("loginSuccessMsg")
        );
        setTimeout(() => onLogin(profileData || undefined), 900);
      }
    } catch (err: unknown) {
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError("An unexpected error occurred during verification");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-screen bg-[#0d1b2a] relative overflow-y-auto py-6 px-4 flex flex-col items-center justify-center font-sans">
      <div className="absolute top-[-20%] left-[-20%] w-[140%] h-[60%] bg-gradient-to-b from-[#22C55E]/10 to-transparent rounded-full blur-3xl pointer-events-none"></div>
      <div className="absolute bottom-[-10%] right-[-10%] w-[60%] h-[40%] bg-gradient-to-t from-hb-gold/5 to-transparent rounded-full blur-3xl pointer-events-none"></div>

      <div className="z-10 flex flex-col items-center text-center w-full max-w-sm">
        {/* Clean Full-Select Language Switcher */}
        <div className="w-full flex items-center justify-between gap-2 mb-5">
          <div className="flex flex-1 bg-[#1b263b]/80 border border-white/10 p-1 rounded-2xl gap-1">
            {langOptions.map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => onLangChange(code)}
                className={`flex-1 py-2 px-2 rounded-xl text-[11px] font-black transition-all ${
                  lang === code
                    ? "bg-hb-gold text-hb-blueblack shadow-md"
                    : "text-hb-muted hover:text-white"
                }`}
              >
                {LANGUAGE_META[code].nativeName}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onOpenAssistant}
            className="px-3 py-2.5 rounded-2xl bg-hb-gold/15 border border-hb-gold/30 text-hb-gold text-[11px] font-black flex items-center gap-1.5 hover:bg-hb-gold hover:text-hb-blueblack transition-all shrink-0"
          >
            <i className="fas fa-robot"></i>
          </button>
        </div>

        <div className="relative mb-6 flex flex-col items-center">
          <div className="w-20 h-20 relative flex items-center justify-center bg-sky-500/10 border border-sky-400/25 rounded-2xl p-2 shadow-[0_8px_24px_rgba(56,189,248,0.18)]">
            <img
              src="/assets/ethiolottory-logo.png"
              alt={t("brandFullName")}
              className="w-full h-full object-contain drop-shadow-[0_4px_12px_rgba(56,189,248,0.28)]"
            />
          </div>

          <h1 className="mt-4 font-black italic tracking-tighter uppercase drop-shadow-[0_2px_12px_rgba(56,189,248,0.35)] flex flex-col items-center leading-tight">
            <span className="text-xl text-sky-400">{t("brandPrimary")}</span>
            <span className="text-2xl text-sky-300">{t("brandSecondary")}</span>
          </h1>
          <p className="text-hb-muted text-[10px] font-black uppercase tracking-[0.3em] opacity-60 mt-1">
            {t("officialLotteryGame")}
          </p>
        </div>

        {error && (
          <div className="w-full bg-red-500/10 border border-red-500/20 p-3 rounded-xl mb-4 flex items-center gap-3 animate-in fade-in slide-in-from-top-2">
            <AlertCircle className="w-4 h-4 text-red-500 shrink-0" />
            <p className="text-[11px] text-red-500 font-bold text-left">{error}</p>
          </div>
        )}
        {success && (
          <div className="w-full bg-green-500/10 border border-green-500/20 p-3 rounded-xl mb-4 flex items-center gap-3 animate-in fade-in slide-in-from-top-2">
            <CheckCircle2 className="w-4 h-4 text-green-500 shrink-0" />
            <p className="text-[11px] text-green-500 font-bold text-left">{success}</p>
          </div>
        )}

        <div className="w-full bg-[#1b263b]/80 backdrop-blur-xl border border-white/10 p-7 rounded-[32px] shadow-2xl relative overflow-hidden">
          {(mode === "login" || mode === "register" || mode === "forgot") && (
            <div className="flex bg-[#0d1b2a]/50 p-1.5 rounded-2xl mb-6 border border-white/5">
              <button
                type="button"
                onClick={() => { setMode("login"); setError(null); setSuccess(null); }}
                className={`flex-1 py-3 text-[11px] font-black uppercase tracking-widest rounded-xl transition-all ${mode === "login" || mode === "forgot" ? "bg-hb-gold text-hb-blueblack shadow-lg" : "text-hb-muted hover:text-white"}`}
              >
                {t("signIn")}
              </button>
              <button
                type="button"
                onClick={() => { setMode("register"); setError(null); setSuccess(null); }}
                className={`flex-1 py-3 text-[11px] font-black uppercase tracking-widest rounded-xl transition-all ${mode === "register" ? "bg-hb-gold text-hb-blueblack shadow-lg" : "text-hb-muted hover:text-white"}`}
              >
                {t("signUp")}
              </button>
            </div>
          )}

          <form
            className="space-y-4"
            onSubmit={
              mode === "login"
                ? handleLogin
                : mode === "register"
                  ? handleRegister
                  : mode === "forgot"
                    ? handleForgotPassword
                    : mode === "new_password"
                      ? handleResetPassword
                      : handleVerifyOtp
            }
          >
            {(mode === "login" || mode === "forgot") && (
              <>
                <div className="space-y-1.5 text-left">
                  <label className="text-[10px] uppercase font-black text-hb-muted tracking-widest ml-1">
                    {t("phoneEmailOrUsername")}
                  </label>
                  <div className="relative group">
                    <div className="absolute left-4 top-1/2 -translate-y-1/2 text-hb-muted group-focus-within:text-hb-gold transition-colors">
                      <Hash className="w-4 h-4" />
                    </div>
                    <input
                      type="text"
                      required
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder={t("enterPhoneEmailOrUsername")}
                      className="w-full h-14 bg-[#0d1b2a] border border-white/10 rounded-2xl pl-12 pr-4 text-sm text-white placeholder:text-hb-muted/40 focus:border-hb-gold/50 focus:ring-1 focus:ring-hb-gold/50 transition-all outline-none"
                    />
                  </div>
                </div>

                {mode === "login" && (
                  <div className="space-y-1.5 text-left">
                    <div className="flex justify-between items-center px-1">
                      <label className="text-[10px] uppercase font-black text-hb-muted tracking-widest">
                        {t("password")}
                      </label>
                      <button
                        type="button"
                        onClick={() => setMode("forgot")}
                        className="text-[9px] font-black uppercase text-hb-gold hover:underline"
                      >
                        {t("forgotQuestion")}
                      </button>
                    </div>
                    <div className="relative group">
                      <div className="absolute left-4 top-1/2 -translate-y-1/2 text-hb-muted group-focus-within:text-hb-gold transition-colors">
                        <Lock className="w-4 h-4" />
                      </div>
                      <input
                        type={showPassword ? "text" : "password"}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••"
                        className="w-full h-14 bg-[#0d1b2a] border border-white/10 rounded-2xl pl-12 pr-12 text-sm font-mono tracking-widest text-white placeholder:text-hb-muted/40 focus:border-hb-gold/50 focus:ring-1 focus:ring-hb-gold/50 transition-all outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-4 top-1/2 -translate-y-1/2 text-hb-muted hover:text-white"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}

            {mode === "register" && (
              <>
                <div className="bg-hb-gold/10 border border-hb-gold/25 rounded-2xl px-4 py-2.5 flex items-center justify-between text-left gap-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-hb-gold">
                    {t("newUserWelcomeBadge", { amount: APP_CONFIG.BONUS.NEW_USER_ETB })}
                  </span>
                  <span className="text-[9px] font-black uppercase text-emerald-400 shrink-0">
                    {t("inviteBadge", { amount: APP_CONFIG.BONUS.INVITE_BONUS_ETB })}
                  </span>
                </div>

                {/* Phone OR Email Toggle */}
                <div className="grid grid-cols-2 gap-1.5 bg-[#0d1b2a]/70 p-1 rounded-2xl border border-white/10">
                  <button
                    type="button"
                    onClick={() => { setRegMethod("phone"); setError(null); }}
                    className={`py-2.5 rounded-xl text-[11px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all ${
                      regMethod === "phone"
                        ? "bg-hb-gold text-hb-blueblack shadow"
                        : "text-hb-muted hover:text-white"
                    }`}
                  >
                    <Phone className="w-3.5 h-3.5" />
                    {t("registerWithPhone")}
                  </button>
                  <button
                    type="button"
                    onClick={() => { setRegMethod("email"); setError(null); }}
                    className={`py-2.5 rounded-xl text-[11px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all ${
                      regMethod === "email"
                        ? "bg-hb-gold text-hb-blueblack shadow"
                        : "text-hb-muted hover:text-white"
                    }`}
                  >
                    <Mail className="w-3.5 h-3.5" />
                    {t("registerWithEmail")}
                  </button>
                </div>

                {regMethod === "phone" ? (
                  <div className="space-y-1.5 text-left">
                    <div className="flex items-center justify-between px-1">
                      <label className="text-[10px] uppercase font-black text-hb-muted tracking-widest">
                        {t("phoneNumberPrefixLabel")}
                      </label>
                      <span className="text-[9px] font-bold text-emerald-400">
                        {t("savedToAccountNotice")}
                      </span>
                    </div>
                    <div className="relative group">
                      <div className="absolute left-4 top-1/2 -translate-y-1/2 text-hb-gold font-bold text-sm">
                        +251
                      </div>
                      <input
                        type="tel"
                        required
                        maxLength={13}
                        value={phone}
                        onChange={(e) => handlePhoneDigitsChange(e.target.value)}
                        placeholder="912345678"
                        className="w-full h-14 bg-[#0d1b2a] border border-white/10 rounded-2xl pl-16 pr-4 text-sm font-bold text-white placeholder:text-hb-muted/40 focus:border-hb-gold/50 focus:ring-1 focus:ring-hb-gold/50 transition-all outline-none"
                      />
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="space-y-1.5 text-left">
                      <label className="text-[10px] uppercase font-black text-hb-muted tracking-widest ml-1">
                        {t("emailAddressLabel")}
                      </label>
                      <div className="relative group">
                        <div className="absolute left-4 top-1/2 -translate-y-1/2 text-hb-muted group-focus-within:text-hb-gold transition-colors">
                          <Mail className="w-4 h-4" />
                        </div>
                        <input
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder={t("emailPlaceholder")}
                          className="w-full h-14 bg-[#0d1b2a] border border-white/10 rounded-2xl pl-12 pr-4 text-sm text-white placeholder:text-hb-muted/40 focus:border-hb-gold/50 focus:ring-1 focus:ring-hb-gold/50 transition-all outline-none"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5 text-left">
                      <label className="text-[10px] uppercase font-black text-hb-muted tracking-widest ml-1">
                        {t("optionalPhoneSaveLabel")}
                      </label>
                      <div className="relative group">
                        <div className="absolute left-4 top-1/2 -translate-y-1/2 text-hb-gold font-bold text-sm">
                          +251
                        </div>
                        <input
                          type="tel"
                          maxLength={13}
                          value={phone}
                          onChange={(e) => handlePhoneDigitsChange(e.target.value)}
                          placeholder="912345678"
                          className="w-full h-12 bg-[#0d1b2a] border border-white/10 rounded-2xl pl-16 pr-4 text-sm font-bold text-white placeholder:text-hb-muted/40 focus:border-hb-gold/50 focus:ring-1 focus:ring-hb-gold/50 transition-all outline-none"
                        />
                      </div>
                    </div>
                  </>
                )}

                <div className="space-y-1.5 text-left">
                  <label className="text-[10px] uppercase font-black text-hb-muted tracking-widest ml-1">
                    {t("createPasswordLabel")}
                  </label>
                  <div className="relative group">
                    <div className="absolute left-4 top-1/2 -translate-y-1/2 text-hb-muted group-focus-within:text-hb-gold transition-colors">
                      <Lock className="w-4 h-4" />
                    </div>
                    <input
                      type={showPassword ? "text" : "password"}
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••"
                      className="w-full h-14 bg-[#0d1b2a] border border-white/10 rounded-2xl pl-12 pr-12 text-sm font-mono tracking-widest text-white placeholder:text-hb-muted/40 focus:border-hb-gold/50 outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-4 top-1/2 -translate-y-1/2 text-hb-muted hover:text-white"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5 text-left">
                  <label className="text-[10px] uppercase font-black text-hb-muted tracking-widest ml-1">
                    {t("optionalUsernameLabel")}
                  </label>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder={t("optionalUsernamePlaceholder")}
                    className="w-full h-12 bg-[#0d1b2a] border border-white/10 rounded-2xl px-4 text-sm text-white placeholder:text-hb-muted/40 focus:border-hb-gold/50 outline-none"
                  />
                </div>

                <div className="space-y-1.5 text-left">
                  <div className="flex items-center justify-between px-1">
                    <label className="text-[10px] uppercase font-black text-hb-muted tracking-widest">
                      {t("inviteCodeLabel", { amount: APP_CONFIG.BONUS.INVITE_BONUS_ETB })}
                    </label>
                    {referralCode && /^\d{5}$/.test(referralCode) && (
                      <span className="text-[9px] font-black text-emerald-400 uppercase">
                        {t("applied")}
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    maxLength={5}
                    value={referralCode}
                    onChange={(e) => setReferralCode(e.target.value.replace(/\D/g, ""))}
                    placeholder={t("inviteCodePlaceholder")}
                    className="w-full h-12 bg-[#0d1b2a] border border-white/10 rounded-2xl px-4 text-sm font-mono tracking-widest text-hb-gold placeholder:text-hb-muted/40 focus:border-hb-gold/50 outline-none"
                  />
                </div>
              </>
            )}

            {mode === "new_password" && (
              <>
                <div className="space-y-1.5 text-left">
                  <h3 className="text-white font-black uppercase text-center mb-4 italic tracking-widest">
                    {t("setNewPassword")}
                  </h3>
                  <label className="text-[10px] uppercase font-black text-hb-muted tracking-widest ml-1">
                    {t("newPassword")}
                  </label>
                  <div className="relative group">
                    <input
                      type={showPassword ? "text" : "password"}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••"
                      className="w-full h-14 bg-[#0d1b2a] border border-white/10 rounded-2xl px-4 pr-12 text-sm font-mono tracking-widest text-white placeholder:text-hb-muted/40 focus:border-hb-gold/50 outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-4 top-1/2 -translate-y-1/2 text-hb-muted hover:text-white"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5 text-left">
                  <label className="text-[10px] uppercase font-black text-hb-muted tracking-widest ml-1">
                    {t("confirmNewPassword")}
                  </label>
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder={t("repeatPasswordPlaceholder")}
                    className="w-full h-14 bg-[#0d1b2a] border border-white/10 rounded-2xl px-4 text-sm font-mono tracking-widest text-white placeholder:text-hb-muted/40 focus:border-hb-gold/50 outline-none"
                  />
                </div>
              </>
            )}

            {(mode === "otp" || mode === "reset_otp") && (
              <div className="space-y-6">
                <div className="text-center space-y-2">
                  <h3 className="text-white font-black uppercase italic tracking-widest">
                    {t("verification")}
                  </h3>
                  <p className="text-[11px] text-hb-muted">
                    {t("enterOtpSubtitle")}
                  </p>
                </div>

                <div className="flex flex-col items-center gap-4">
                  <input
                    type="text"
                    maxLength={6}
                    required
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                    placeholder="000000"
                    className="w-full h-16 bg-[#0d1b2a] border-2 border-hb-gold/30 rounded-2xl text-center text-3xl font-black text-hb-gold tracking-[0.5em] outline-none focus:border-hb-gold animate-pulse"
                  />

                  <div className="flex items-center gap-2">
                    <RefreshCw className={`w-3 h-3 ${timeLeft > 0 ? "text-hb-muted" : "text-hb-gold animate-spin"}`} />
                    {timeLeft > 0 ? (
                      <span className="text-[11px] font-black text-hb-muted uppercase tracking-widest">
                        {t("waitTime", { time: formatTime(timeLeft) })}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={startTimer}
                        className="text-[11px] font-black text-hb-gold uppercase tracking-widest underline decoration-hb-gold/30"
                      >
                        {t("resendCode")}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full h-14 bg-hb-gold text-hb-blueblack font-black text-sm uppercase tracking-[0.15em] rounded-2xl shadow-[0_10px_30px_rgba(249,115,22,0.3)] active:scale-[0.97] transition-all flex items-center justify-center gap-3 hover:brightness-110 disabled:opacity-70 disabled:cursor-wait mt-4"
            >
              {loading ? (
                <RefreshCw className="w-5 h-5 animate-spin" />
              ) : mode === "login" ? (
                <ArrowRight className="w-5 h-5" />
              ) : mode === "register" ? (
                <CheckCircle2 className="w-5 h-5" />
              ) : mode === "forgot" ? (
                <RefreshCw className="w-5 h-5" />
              ) : mode === "new_password" ? (
                <Lock className="w-5 h-5" />
              ) : (
                <ShieldCheck className="w-5 h-5" />
              )}
              {loading
                ? t("processing")
                : mode === "login"
                  ? t("enterTheGame")
                  : mode === "register"
                    ? t("createAccount")
                    : mode === "forgot"
                      ? t("sendRecoveryCode")
                      : mode === "new_password"
                        ? t("updatePassword")
                        : t("confirmCode")}
            </button>

            {mode === "login" && !supabase && (
              <button
                type="button"
                disabled={loading}
                onClick={() => {
                  onLogin({
                    id: "demo-user-1",
                    telegram_id: 48291,
                    referral_id: "48291",
                    username: "DemoPlayer",
                    phone: "+251911223344",
                    balance: 250,
                    bonus_balance: 25,
                    games_played: 0,
                    games_won: 0,
                    games_won_after_deposit: 0,
                    has_deposited: false,
                    referrals_count: 0,
                    is_admin: false,
                  });
                }}
                className="w-full h-12 bg-white/5 border border-white/10 text-hb-gold font-black text-[11px] uppercase tracking-[0.15em] rounded-2xl hover:bg-white/10 active:scale-[0.98] transition-all flex items-center justify-center gap-2"
              >
                {t("quickDemoPlay")}
              </button>
            )}

            {mode === "forgot" && (
              <button
                type="button"
                onClick={() => setMode("login")}
                className="w-full text-[10px] font-black uppercase text-hb-muted tracking-widest hover:text-white transition-colors"
              >
                {t("backToLogin")}
              </button>
            )}
          </form>
        </div>

        <div className="w-full mt-5 bg-[#1b263b]/60 border border-white/10 rounded-2xl p-3.5">
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-[9px] font-black uppercase tracking-[0.2em] text-hb-muted">
              {t("customerSupport")}
            </span>
            <button
              type="button"
              onClick={onOpenAssistant}
              className="text-[10px] font-black text-hb-gold hover:underline flex items-center gap-1"
            >
              <i className="fas fa-robot"></i>
              {t("openAiAssistant")}
            </button>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <a
              href={`mailto:${APP_CONFIG.SUPPORT.EMAIL}`}
              className="flex flex-col items-center gap-1 py-2 px-1.5 rounded-xl bg-[#0d1b2a] border border-white/5 hover:border-hb-gold/40 transition-colors min-w-0"
            >
              <i className="fas fa-envelope text-red-400 text-xs"></i>
              <span className="text-[9px] font-bold text-white truncate max-w-full">{t("emailSupport")}</span>
            </a>
            <a
              href={APP_CONFIG.SUPPORT.TELEGRAM_URL}
              target="_blank"
              rel="noopener noreferrer"
              title={t("telegramLabel")}
              className="flex flex-col items-center gap-1 py-2 px-1.5 rounded-xl bg-[#0d1b2a] border border-white/5 hover:border-hb-gold/40 transition-colors min-w-0"
            >
              <i className="fab fa-telegram-plane text-sky-400 text-xs"></i>
              <span className="text-[9px] font-bold text-white truncate max-w-full">{APP_CONFIG.SUPPORT.TELEGRAM_HANDLE}</span>
            </a>
            <a
              href={APP_CONFIG.SUPPORT.TELEGRAM_CHANNEL_URL}
              target="_blank"
              rel="noopener noreferrer"
              title={t("telegramChannelLabel")}
              className="flex flex-col items-center gap-1 py-2 px-1.5 rounded-xl bg-[#0d1b2a] border border-white/5 hover:border-hb-gold/40 transition-colors min-w-0"
            >
              <i className="fas fa-bullhorn text-cyan-400 text-xs"></i>
              <span className="text-[9px] font-bold text-white truncate max-w-full">{APP_CONFIG.SUPPORT.TELEGRAM_CHANNEL_HANDLE}</span>
            </a>
          </div>
        </div>

        <p className="max-w-[260px] text-[10px] text-hb-muted/50 font-bold leading-relaxed mt-5">
          {t("termsFooterLine1")}
          <br />
          {t("termsFooterLine2")}
        </p>
      </div>
    </div>
  );
};

export default LoginView;
