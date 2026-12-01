import React, { useState, useEffect, useRef } from "react";
import { supabase } from "../services/supabaseClient";
import { Language, SupabaseProfile } from "../types";
import { APP_CONFIG } from "../config";
import { generateFiveDigitId } from "../lib/utils";
import { createTranslator, LANGUAGE_META } from "../services/i18n";
import { Eye, EyeOff, Hash, Phone, Lock, ShieldCheck, ArrowRight, RefreshCw, CheckCircle2, AlertCircle } from "lucide-react";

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
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  // Form Fields
  const [phone, setPhone] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [referralCode, setReferralCode] = useState(() => {
    return localStorage.getItem("hb_referral_code") || "";
  });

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
      let profileData: SupabaseProfile | null = null;

      if (supabase) {
        const { data, error: fetchError } = await supabase
          .from("profiles")
          .select("*")
          .or(`phone.eq.${identifier},username.eq.${identifier}`)
          .maybeSingle();

        if (fetchError || !data) {
          throw new Error("User not found or incorrect information");
        }

        if (data.password !== password) {
          throw new Error("Incorrect password. Please try again.");
        }

        profileData = data as SupabaseProfile;
      } else {
        const res = await fetch("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ identifier, password }),
        });
        const result = await res.json();
        if (!res.ok) {
          throw new Error(result.error || "User not found or incorrect information");
        }
        profileData = result.profile as SupabaseProfile;
      }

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

    if (password !== confirmPassword) {
      setError(t("passwordsMismatch"));
      setLoading(false);
      return;
    }

    if (password.length < 6) {
      setError(t("passwordMinLength"));
      setLoading(false);
      return;
    }

    try {
      const phoneIdentifier = "+251" + phone;

      if (supabase) {
        const { data: existing } = await supabase
          .from("profiles")
          .select("id")
          .or(`phone.eq.${phoneIdentifier},username.eq.${username}`)
          .maybeSingle();

        if (existing) {
          throw new Error("Phone or Username already registered");
        }
      } else {
        const checkRes = await fetch("/api/auth/check-user", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ phone: phoneIdentifier, username }),
        });
        const checkData = await checkRes.json();
        if (!checkRes.ok || checkData.exists) {
          throw new Error(checkData.error || "Phone or Username already registered");
        }
      }

      const otpRes = await fetch("/api/auth/send-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: phoneIdentifier }),
      });
      const otpData = await otpRes.json().catch(() => ({}));

      setSuccess(
        otpData.devOtp
          ? `OTP: ${otpData.devOtp}`
          : t("enterOtpSubtitle")
      );
      setMode("otp");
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
      if (supabase) {
        const { data: existing } = await supabase
          .from("profiles")
          .select("id, phone")
          .or(`phone.eq.${identifier},username.eq.${identifier}`)
          .maybeSingle();

        if (!existing) {
          throw new Error("No account matched these credentials");
        }
      } else {
        const checkRes = await fetch("/api/auth/check-user", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ identifier }),
        });
        const checkData = await checkRes.json();
        if (!checkRes.ok || !checkData.exists) {
          throw new Error("No account matched these credentials");
        }
      }

      const otpRes = await fetch("/api/auth/send-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier }),
      });
      const otpData = await otpRes.json().catch(() => ({}));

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
      if (supabase) {
        const { error: updateError } = await supabase
          .from("profiles")
          .update({ password })
          .or(`phone.eq.${identifier},username.eq.${identifier}`);

        if (updateError) throw updateError;
      } else {
        const res = await fetch("/api/auth/reset-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ identifier, password }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Could not update password.");
      }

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
        let profileData: SupabaseProfile | null = null;

        if (supabase) {
          const fiveDigitId = generateFiveDigitId();
          const cleanRef = referralCode.trim();
          let validReferrerId: number | null = null;

          if (/^\d{5}$/.test(cleanRef)) {
            const { data: refProfile } = await supabase
              .from("profiles")
              .select("telegram_id")
              .eq("telegram_id", Number(cleanRef))
              .maybeSingle();
            if (refProfile) {
              validReferrerId = Number(refProfile.telegram_id);
            }
          }

          const { data, error: insertError } = await supabase
            .from("profiles")
            .insert([
              {
                username,
                phone: "+251" + phone,
                password,
                balance: APP_CONFIG.BONUS.NEW_USER_ETB,
                bonus_balance: validReferrerId ? APP_CONFIG.BONUS.INVITE_BONUS_ETB : 0.0,
                telegram_id: fiveDigitId,
                referrer_id: validReferrerId,
              },
            ])
            .select()
            .single();

          if (insertError) throw insertError;

          if (validReferrerId) {
            await supabase.rpc("add_bonus_to_referrer", {
              r_id: validReferrerId,
              amount: APP_CONFIG.BONUS.INVITE_BONUS_ETB,
            });
          }

          profileData = {
            ...(data as SupabaseProfile),
            referral_id: String(fiveDigitId),
          };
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
          const regData = await regRes.json();
          if (!regRes.ok) throw new Error(regData.error || "Registration failed");
          profileData = regData.profile as SupabaseProfile;
        }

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
          <div className="w-20 h-20 relative flex items-center justify-center bg-orange-600/20 border-2 border-orange-500/30 rounded-2xl shadow-xl">
            <div className="flex font-black text-3xl italic tracking-tighter">
              <span className="text-green-500">E</span>
              <span className="text-yellow-400">L</span>
              <span className="text-red-500">B</span>
            </div>
          </div>

          <h1 className="mt-4 font-black italic tracking-tighter uppercase drop-shadow-lg flex flex-col items-center leading-none">
            <div className="text-xl">
              <span className="text-green-500">ETHIO</span>
              <span className="text-yellow-400">LOTTORY</span>
            </div>
            <span className="text-red-500 text-2xl">BINGO</span>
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
                    {t("phoneOrUsername")}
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
                      placeholder={t("enterMobileOrUsername")}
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

                <div className="space-y-1.5 text-left">
                  <label className="text-[10px] uppercase font-black text-hb-muted tracking-widest ml-1">
                    {t("phoneNumberPrefixLabel")}
                  </label>
                  <div className="relative group">
                    <div className="absolute left-4 top-1/2 -translate-y-1/2 text-hb-gold font-bold text-sm">
                      +251
                    </div>
                    <input
                      type="tel"
                      required
                      maxLength={9}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value.replace(/\D/g, ""))}
                      placeholder="912345678"
                      className="w-full h-14 bg-[#0d1b2a] border border-white/10 rounded-2xl pl-16 pr-4 text-sm font-bold text-white placeholder:text-hb-muted/40 focus:border-hb-gold/50 focus:ring-1 focus:ring-hb-gold/50 transition-all outline-none"
                    />
                  </div>
                </div>

                <div className="space-y-1.5 text-left">
                  <label className="text-[10px] uppercase font-black text-hb-muted tracking-widest ml-1">
                    {t("username")}
                  </label>
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="User123"
                    className="w-full h-14 bg-[#0d1b2a] border border-white/10 rounded-2xl px-4 text-sm text-white placeholder:text-hb-muted/40 focus:border-hb-gold/50 outline-none"
                  />
                </div>

                <div className="space-y-1.5 text-left">
                  <label className="text-[10px] uppercase font-black text-hb-muted tracking-widest ml-1">
                    {t("createPasswordLabel")}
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
                    {t("confirmPasswordLabel")}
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
                <Phone className="w-5 h-5" />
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
                    ? t("getOtpCode")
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
              className="flex flex-col items-center gap-1 py-2 px-1 rounded-xl bg-[#0d1b2a] border border-white/5 hover:border-hb-gold/40 transition-colors"
            >
              <i className="fas fa-envelope text-red-400 text-xs"></i>
              <span className="text-[9px] font-bold text-white">{t("emailSupport")}</span>
            </a>
            <a
              href={APP_CONFIG.SUPPORT.TELEGRAM_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="flex flex-col items-center gap-1 py-2 px-1 rounded-xl bg-[#0d1b2a] border border-white/5 hover:border-hb-gold/40 transition-colors"
            >
              <i className="fab fa-telegram-plane text-sky-400 text-xs"></i>
              <span className="text-[9px] font-bold text-white">{APP_CONFIG.SUPPORT.TELEGRAM_HANDLE}</span>
            </a>
            <a
              href={APP_CONFIG.SUPPORT.WHATSAPP_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="flex flex-col items-center gap-1 py-2 px-1 rounded-xl bg-[#0d1b2a] border border-white/5 hover:border-hb-gold/40 transition-colors"
            >
              <i className="fab fa-whatsapp text-emerald-400 text-xs"></i>
              <span className="text-[9px] font-bold text-white">{t("whatsappLabel")}</span>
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
