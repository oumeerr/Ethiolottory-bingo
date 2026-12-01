import express from "express";
import type { NextFunction, Request, Response } from "express";
import cors from "cors";
import path from "path";
import { fileURLToPath } from "url";
import { createClient } from "@supabase/supabase-js";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ViteDevServer } from "vite";
import { GoogleGenAI, Type } from "@google/genai";
import type {
  AdminAuditLogRecord,
  AdminOtpEventItem,
  AdminPaymentProofRecord,
} from "./types/admin";
import {
  checkVonageVerify,
  getVonageConfig,
  hashRecipient,
  maskRecipient,
  startVonageVerify,
} from "./server/vonageService";
import { registerAdminRoutes } from "./server/adminRoutes";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === "production";

const supabaseUrl =
  process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "";
const supabaseAnonKey =
  process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || "";
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

const isSupabaseReady =
  supabaseUrl.startsWith("http") &&
  Boolean(supabaseServiceKey) &&
  supabaseServiceKey !== "your_supabase_service_role_key";

const supabase: SupabaseClient | null = isSupabaseReady
  ? createClient(supabaseUrl, supabaseServiceKey)
  : null;

interface LocalProfile {
  id: string;
  telegram_id: number;
  username: string;
  phone: string;
  password?: string;
  balance: number;
  bonus_balance: number;
  games_played: number;
  games_won: number;
  games_won_after_deposit: number;
  has_deposited: boolean;
  referrals_count: number;
  referrer_id?: number;
  referral_id?: string;
  is_admin?: boolean;
  account_status?: "active" | "suspended" | "flagged";
  phone_verified?: boolean;
  created_at?: string;
}

interface LocalStake {
  card_id: number;
  user_id: number;
  staked_at: string;
}

interface LocalGameHistory {
  id: string;
  winner_id: number;
  prize_amount: number;
  card_id: number;
  mode: "classic" | "mini";
  called_numbers: number[];
  win_numbers: number[];
  player_count: number;
  created_at: string;
}

const localProfiles: LocalProfile[] = [
  {
    id: "demo-user-1",
    telegram_id: 48291,
    referral_id: "48291",
    username: "DemoPlayer",
    phone: "+251911223344",
    password: "password123",
    balance: 250,
    bonus_balance: 25,
    games_played: 0,
    games_won: 0,
    games_won_after_deposit: 0,
    has_deposited: false,
    referrals_count: 0,
    is_admin: false,
    account_status: "active",
    phone_verified: true,
    created_at: new Date(Date.now() - 2 * 86_400_000).toISOString(),
  },
  {
    id: "demo-user-2",
    telegram_id: 59382,
    referral_id: "59382",
    username: "BingoKing",
    phone: "+251922334455",
    password: "password123",
    balance: 500,
    bonus_balance: 0,
    games_played: 12,
    games_won: 4,
    games_won_after_deposit: 2,
    has_deposited: true,
    referrals_count: 3,
    is_admin: false,
    account_status: "active",
    phone_verified: true,
    created_at: new Date(Date.now() - 5 * 86_400_000).toISOString(),
  },
];

const generateUniqueFiveDigitId = (): number => {
  for (let i = 0; i < 100; i++) {
    const candidate = Math.floor(10000 + Math.random() * 90000);
    if (!localProfiles.some((p) => p.telegram_id === candidate || p.referral_id === String(candidate))) {
      return candidate;
    }
  }
  return Math.floor(10000 + Math.random() * 90000);
};
const localOtps = new Map<
  string,
  { otp?: string; vonageRequestId?: string; provider: "vonage" | "local_fallback"; expiresAt: number }
>();
let localStakes: LocalStake[] = [];
const localGames: LocalGameHistory[] = [
  {
    id: "gm-demo-101",
    winner_id: 59382,
    prize_amount: 400,
    card_id: 14,
    mode: "classic",
    called_numbers: [5, 19, 34, 48, 63, 12, 27, 41, 56, 70],
    win_numbers: [5, 19, 34, 48, 63],
    player_count: 5,
    created_at: new Date(Date.now() - 3 * 3600_000).toISOString(),
  },
];
const localTransactions: Array<Record<string, unknown>> = [
  {
    id: "tx-demo-1",
    user_id: 59382,
    amount: 300,
    type: "deposit",
    status: "completed",
    payment_provider: "telebirr",
    external_ref: "TB84920194",
    created_at: new Date(Date.now() - 4 * 3600_000).toISOString(),
  },
  {
    id: "tx-demo-2",
    user_id: 48291,
    amount: 150,
    type: "deposit",
    status: "pending",
    payment_provider: "cbe_birr",
    external_ref: "CBE7729104",
    created_at: new Date(Date.now() - 45 * 60_000).toISOString(),
  },
];
const localOtpEvents: AdminOtpEventItem[] = [
  {
    id: "otp-evt-demo-1",
    masked_recipient: "+25191****344",
    provider: "local_fallback",
    status: "verified",
    created_at: new Date(Date.now() - 2 * 3600_000).toISOString(),
  },
];
const localPaymentProofs: AdminPaymentProofRecord[] = [
  {
    id: "proof-demo-1",
    user_id: 48291,
    username: "DemoPlayer",
    provider: "cbe_birr",
    ref_id: "CBE7729104",
    amount: 150,
    notes: "Transferred to 0950842537, awaiting confirmation",
    receipt_filename: "cbe_receipt_150.png",
    status: "pending",
    created_at: new Date(Date.now() - 40 * 60_000).toISOString(),
  },
];
const localAuditLogs: AdminAuditLogRecord[] = [];

const ROUND_DURATION_MS = 60_000;

interface LobbyPlayer {
  userId: number;
  username: string;
  cardIds: number[];
  betAmount: number;
  mode: "classic" | "mini";
  joinedAt: string;
}

interface ActiveRound {
  roundNumber: number;
  status: "playing" | "finished";
  startedAt: number;
  classicDrawOrder: number[];
  miniDrawOrder: number[];
  players: LobbyPlayer[];
  totalStakePool: number;
  winnerId: number | null;
  winner: string | null;
  winningCardIds: number[];
  finishedAt: number | null;
}

const shuffleNumbers = (max: number): number[] => {
  const arr = Array.from({ length: max }, (_, i) => i + 1);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
};

let currentLobbyRound = 1;
let lobbyCountdownEnd = Date.now() + ROUND_DURATION_MS;
const lobbyPlayers = new Map<number, LobbyPlayer>();
const activeRounds = new Map<number, ActiveRound>();

const clearLobbyStakes = async () => {
  localStakes = [];
  if (supabase) {
    try {
      await supabase.from("current_stakes").delete().neq("card_id", 999999);
    } catch (err) {
      console.error("Failed to clear Supabase current_stakes on round rollover:", err);
    }
  }
};

const advanceRounds = () => {
  const now = Date.now();
  let rolledOver = false;

  if (now >= lobbyCountdownEnd) {
    if (lobbyPlayers.size > 0) {
      const playersSnapshot = Array.from(lobbyPlayers.values()).map((p) => ({
        ...p,
        cardIds: [...p.cardIds],
      }));
      const totalStakePool = playersSnapshot.reduce(
        (sum, p) => sum + p.cardIds.length * p.betAmount,
        0
      );
      const startedAt =
        now - lobbyCountdownEnd > ROUND_DURATION_MS ? now : lobbyCountdownEnd;

      activeRounds.set(currentLobbyRound, {
        roundNumber: currentLobbyRound,
        status: "playing",
        startedAt,
        classicDrawOrder: shuffleNumbers(75),
        miniDrawOrder: shuffleNumbers(30),
        players: playersSnapshot,
        totalStakePool,
        winnerId: null,
        winner: null,
        winningCardIds: [],
        finishedAt: null,
      });

      currentLobbyRound += 1;
      lobbyPlayers.clear();
      localStakes = [];
      rolledOver = true;
      lobbyCountdownEnd =
        now - startedAt > ROUND_DURATION_MS
          ? now + ROUND_DURATION_MS
          : startedAt + ROUND_DURATION_MS;
    } else {
      localStakes = [];
      lobbyCountdownEnd = now + ROUND_DURATION_MS;
    }
  }

  // Prune old rounds older than 15 minutes
  for (const [rNum, rData] of activeRounds.entries()) {
    if (now - rData.startedAt > 15 * 60_000) {
      activeRounds.delete(rNum);
    }
  }

  if (rolledOver && supabase) {
    void clearLobbyStakes();
  }
};

const getLobbySecondsRemaining = (): number => {
  const diff = Math.floor((lobbyCountdownEnd - Date.now()) / 1000);
  return Math.max(0, Math.min(59, diff));
};

const findLocalProfile = (userId: unknown): LocalProfile | undefined => {
  const numericId = Number(userId);
  const strId = String(userId ?? "").trim();
  return localProfiles.find(
    (p) =>
      (!Number.isNaN(numericId) && p.telegram_id === numericId) ||
      p.id === strId ||
      (strId.length >= 9 && p.phone.endsWith(strId))
  );
};

const getPhoneVariants = (raw: string): string[] => {
  const cleaned = raw.replace(/[\s\-()]/g, "");
  const variants = new Set<string>();
  if (!cleaned) return [];

  if (/^\+251[79]\d{8}$/.test(cleaned)) {
    const local9 = cleaned.slice(4);
    variants.add(cleaned);
    variants.add(`0${local9}`);
    variants.add(local9);
    variants.add(`251${local9}`);
  } else if (/^251[79]\d{8}$/.test(cleaned)) {
    const local9 = cleaned.slice(3);
    variants.add(`+251${local9}`);
    variants.add(`0${local9}`);
    variants.add(local9);
    variants.add(cleaned);
  } else if (/^0[79]\d{8}$/.test(cleaned)) {
    const local9 = cleaned.slice(1);
    variants.add(`+251${local9}`);
    variants.add(cleaned);
    variants.add(local9);
    variants.add(`251${local9}`);
  } else if (/^[79]\d{8}$/.test(cleaned)) {
    variants.add(`+251${cleaned}`);
    variants.add(`0${cleaned}`);
    variants.add(cleaned);
    variants.add(`251${cleaned}`);
  }

  return Array.from(variants);
};

const maskPhone = (phone: string): string => {
  if (!phone) return "";
  if (phone.length <= 6) return phone;
  return `${phone.slice(0, 6)}****${phone.slice(-3)}`;
};

interface ResolvedRecipient {
  telegram_id: number;
  username: string;
  phone: string;
  balance: number;
  verified: boolean;
}

const resolveRecipient = async (rawIdentifier: string): Promise<ResolvedRecipient | null> => {
  const trimmed = rawIdentifier.trim();
  if (!trimmed) return null;

  const phoneVariants = getPhoneVariants(trimmed);
  const cleanUsername = trimmed.replace(/^@/, "");

  if (supabase) {
    if (phoneVariants.length > 0) {
      const { data: profileByPhone } = await supabase
        .from("profiles")
        .select("telegram_id, username, phone, balance")
        .in("phone", phoneVariants)
        .limit(1)
        .maybeSingle();

      if (profileByPhone) {
        return {
          telegram_id: Number(profileByPhone.telegram_id),
          username: profileByPhone.username || "Player",
          phone: profileByPhone.phone || phoneVariants[0],
          balance: Number(profileByPhone.balance) || 0,
          verified: true,
        };
      }

      const { data: contactRow } = await supabase
        .from("user_contacts")
        .select("user_id, phone_number")
        .in("phone_number", phoneVariants)
        .limit(1)
        .maybeSingle();

      if (contactRow) {
        const { data: linkedProfile } = await supabase
          .from("profiles")
          .select("telegram_id, username, phone, balance")
          .eq("telegram_id", contactRow.user_id)
          .maybeSingle();

        if (linkedProfile) {
          return {
            telegram_id: Number(linkedProfile.telegram_id),
            username: linkedProfile.username || "Player",
            phone: linkedProfile.phone || contactRow.phone_number,
            balance: Number(linkedProfile.balance) || 0,
            verified: true,
          };
        }
      }
      return null;
    }

    const { data: profileByUsername } = await supabase
      .from("profiles")
      .select("telegram_id, username, phone, balance")
      .ilike("username", cleanUsername)
      .limit(1)
      .maybeSingle();

    if (profileByUsername) {
      let verifiedPhone = profileByUsername.phone || "";
      if (!verifiedPhone) {
        const { data: contactRow } = await supabase
          .from("user_contacts")
          .select("phone_number")
          .eq("user_id", profileByUsername.telegram_id)
          .limit(1)
          .maybeSingle();
        verifiedPhone = contactRow?.phone_number || "";
      }
      if (!verifiedPhone) return null;
      return {
        telegram_id: Number(profileByUsername.telegram_id),
        username: profileByUsername.username,
        phone: verifiedPhone,
        balance: Number(profileByUsername.balance) || 0,
        verified: true,
      };
    }

    return null;
  }

  const localMatch = localProfiles.find((p) => {
    if (phoneVariants.length > 0) {
      return phoneVariants.includes(p.phone);
    }
    return p.username.toLowerCase() === cleanUsername.toLowerCase();
  });

  if (!localMatch || !localMatch.phone) return null;
  return {
    telegram_id: localMatch.telegram_id,
    username: localMatch.username,
    phone: localMatch.phone,
    balance: localMatch.balance,
    verified: true,
  };
};

const createApp = async () => {
  const app = express();
  app.use(cors());
  app.use(express.json());

  const roundTimer = setInterval(advanceRounds, 1000);
  if (typeof roundTimer.unref === "function") {
    roundTimer.unref();
  }

  // Health Check
  app.get("/api/health", (_req: Request, res: Response) => {
    res.status(200).json({
      status: "ok",
      service: "Ethiolottory-bingo-server",
      supabaseConfigured: isSupabaseReady,
    });
  });

  // Auth: Check if user exists
  app.post("/api/auth/check-user", async (req: Request, res: Response) => {
    try {
      const { phone, username, identifier } = req.body as {
        phone?: string;
        username?: string;
        identifier?: string;
      };

      if (supabase) {
        const filter = identifier
          ? `phone.eq.${identifier},username.eq.${identifier}`
          : `phone.eq.${phone},username.eq.${username}`;
        const { data } = await supabase
          .from("profiles")
          .select("id")
          .or(filter)
          .maybeSingle();
        return res.status(200).json({ exists: Boolean(data) });
      }

      const exists = localProfiles.some((p) => {
        if (identifier) {
          return p.phone === identifier || p.username === identifier;
        }
        return (phone && p.phone === phone) || (username && p.username === username);
      });
      return res.status(200).json({ exists });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(500).json({ error: msg });
    }
  });

  const logOtpEvent = async (event: {
    identifier: string;
    provider: "vonage" | "local_fallback";
    requestId?: string;
    status: "requested" | "verified" | "failed" | "expired";
    errorCode?: string;
    errorSummary?: string;
  }) => {
    const masked = maskRecipient(event.identifier);
    const hash = hashRecipient(event.identifier);
    const createdAt = new Date().toISOString();

    if (supabase) {
      try {
        await supabase.from("otp_events").insert([
          {
            masked_recipient: masked,
            recipient_hash: hash,
            provider: event.provider,
            request_id: event.requestId || null,
            status: event.status,
            error_code: event.errorCode || null,
            error_summary: event.errorSummary || null,
            created_at: createdAt,
          },
        ]);
        return;
      } catch (err) {
        console.error("Failed to insert otp_events row:", err);
      }
    }

    localOtpEvents.unshift({
      id: `otp-evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      masked_recipient: masked,
      provider: event.provider,
      request_id: event.requestId || null,
      status: event.status,
      error_code: event.errorCode || null,
      error_summary: event.errorSummary || null,
      created_at: createdAt,
    });
  };

  // Auth: Send OTP (Vonage Verify when configured, local fallback otherwise)
  app.post("/api/auth/send-otp", async (req: Request, res: Response) => {
    try {
      const { identifier } = req.body as { identifier?: string };
      if (!identifier || !identifier.trim()) {
        return res.status(400).json({ error: "Identifier is required" });
      }
      const cleanId = identifier.trim();
      const vonageCfg = getVonageConfig();

      if (vonageCfg.configured) {
        const startRes = await startVonageVerify(cleanId);
        if (startRes.ok && startRes.requestId) {
          localOtps.set(cleanId, {
            vonageRequestId: startRes.requestId,
            provider: "vonage",
            expiresAt: Date.now() + 5 * 60 * 1000,
          });
          await logOtpEvent({
            identifier: cleanId,
            provider: "vonage",
            requestId: startRes.requestId,
            status: "requested",
          });
          return res.status(200).json({ success: true, provider: "vonage" });
        }

        await logOtpEvent({
          identifier: cleanId,
          provider: "vonage",
          status: "failed",
          errorCode: startRes.errorCode,
          errorSummary: startRes.errorText,
        });
        return res.status(502).json({
          error: startRes.errorText || "Failed to dispatch verification SMS",
        });
      }

      const otp = Math.floor(100000 + Math.random() * 900000).toString();
      localOtps.set(cleanId, {
        otp,
        provider: "local_fallback",
        expiresAt: Date.now() + 5 * 60 * 1000,
      });

      if (supabase) {
        await supabase.from("otp_verifications").insert([{ identifier: cleanId, otp }]);
      }

      await logOtpEvent({
        identifier: cleanId,
        provider: "local_fallback",
        status: "requested",
      });

      return res.status(200).json({
        success: true,
        provider: "local_fallback",
        devOtp: !isSupabaseReady ? otp : undefined,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(500).json({ error: msg });
    }
  });

  // Auth: Verify OTP
  app.post("/api/auth/verify-otp", async (req: Request, res: Response) => {
    try {
      const { identifier, otp } = req.body as {
        identifier?: string;
        otp?: string;
      };
      if (!identifier || !otp) {
        return res.status(400).json({ error: "Identifier and OTP required" });
      }
      const cleanId = identifier.trim();
      const cleanOtp = otp.trim();
      const record = localOtps.get(cleanId);

      if (record && record.provider === "vonage" && record.vonageRequestId) {
        const checkRes = await checkVonageVerify(record.vonageRequestId, cleanOtp);
        if (checkRes.ok) {
          localOtps.delete(cleanId);
          await logOtpEvent({
            identifier: cleanId,
            provider: "vonage",
            requestId: record.vonageRequestId,
            status: "verified",
          });
          return res.status(200).json({ success: true });
        }

        await logOtpEvent({
          identifier: cleanId,
          provider: "vonage",
          requestId: record.vonageRequestId,
          status: "failed",
          errorCode: checkRes.errorCode,
          errorSummary: checkRes.errorText,
        });
        return res.status(400).json({ error: checkRes.errorText || "Invalid OTP code" });
      }

      if (record && record.otp === cleanOtp && record.expiresAt > Date.now()) {
        localOtps.delete(cleanId);
        await logOtpEvent({
          identifier: cleanId,
          provider: "local_fallback",
          status: "verified",
        });
        return res.status(200).json({ success: true });
      }

      if (supabase) {
        const { data } = await supabase
          .from("otp_verifications")
          .select("*")
          .eq("identifier", cleanId)
          .eq("otp", cleanOtp)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (data) {
          await logOtpEvent({
            identifier: cleanId,
            provider: "local_fallback",
            status: "verified",
          });
          return res.status(200).json({ success: true });
        }
      }

      await logOtpEvent({
        identifier: cleanId,
        provider: getVonageConfig().configured ? "vonage" : "local_fallback",
        status: "failed",
        errorCode: "INVALID_CODE",
        errorSummary: "OTP mismatch or expired",
      });

      return res.status(400).json({ error: "Invalid OTP code" });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(500).json({ error: msg });
    }
  });

  // Auth: Login
  app.post("/api/auth/login", async (req: Request, res: Response) => {
    try {
      const { identifier, password } = req.body as {
        identifier?: string;
        password?: string;
      };
      if (!identifier || !password) {
        return res.status(400).json({ error: "Credentials required" });
      }

      const profile = localProfiles.find(
        (p) => p.phone === identifier || p.username === identifier
      );
      if (!profile || profile.password !== password) {
        return res
          .status(401)
          .json({ error: "User not found or incorrect information" });
      }

      return res.status(200).json({ profile });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(500).json({ error: msg });
    }
  });

  // Auth: Register
  app.post("/api/auth/register", async (req: Request, res: Response) => {
    try {
      const { username, phone, password, referralCode } = req.body as {
        username?: string;
        phone?: string;
        password?: string;
        referralCode?: string;
      };
      if (!username || !phone || !password) {
        return res.status(400).json({ error: "All fields are required" });
      }

      const existing = localProfiles.find(
        (p) => p.phone === phone || p.username === username
      );
      if (existing) {
        return res
          .status(409)
          .json({ error: "Phone or Username already registered" });
      }

      const fiveDigitId = generateUniqueFiveDigitId();
      const cleanRef = (referralCode || "").trim();
      const referrer =
        cleanRef && /^\d{5}$/.test(cleanRef)
          ? localProfiles.find(
              (p) => p.referral_id === cleanRef || String(p.telegram_id) === cleanRef
            )
          : undefined;

      if (referrer) {
        referrer.bonus_balance = Number((referrer.bonus_balance + 15).toFixed(2));
        referrer.referrals_count += 1;
        localTransactions.unshift({
          id: `tx-ref-${Date.now()}`,
          user_id: referrer.telegram_id,
          amount: 15,
          type: "referral_bonus",
          status: "completed",
          metadata: { invitedUsername: username, invitedId: String(fiveDigitId) },
          created_at: new Date().toISOString(),
        });
      }

      const newProfile: LocalProfile = {
        id: `local-${Date.now()}`,
        telegram_id: fiveDigitId,
        referral_id: String(fiveDigitId),
        username,
        phone,
        password,
        balance: 25,
        bonus_balance: referrer ? 15 : 0,
        games_played: 0,
        games_won: 0,
        games_won_after_deposit: 0,
        has_deposited: false,
        referrals_count: 0,
        referrer_id: referrer?.telegram_id,
      };
      localProfiles.push(newProfile);
      return res.status(200).json({
        profile: newProfile,
        inviteApplied: Boolean(referrer),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(500).json({ error: msg });
    }
  });

  // Apply Invitation Code / 5-Digit Referral ID (15 ETB Invite Bonus)
  app.post("/api/referrals/apply", async (req: Request, res: Response) => {
    try {
      const { userId, referralCode } = req.body as {
        userId?: number | string;
        referralCode?: string;
      };
      const cleanCode = (referralCode || "").trim();
      if (!/^\d{5}$/.test(cleanCode)) {
        return res.status(400).json({ error: "Enter a valid 5-digit invitation code or ID" });
      }

      if (supabase) {
        const numericUserId = Number(userId);
        const { data: userProfile } = await supabase
          .from("profiles")
          .select("telegram_id, username, bonus_balance, referrer_id")
          .eq("telegram_id", numericUserId)
          .maybeSingle();

        if (!userProfile) {
          return res.status(404).json({ error: "User profile not found" });
        }
        if (userProfile.referrer_id) {
          return res.status(400).json({ error: "Invitation code already redeemed for this account" });
        }
        if (String(userProfile.telegram_id) === cleanCode) {
          return res.status(400).json({ error: "You cannot use your own invitation ID" });
        }

        const { data: refProfile } = await supabase
          .from("profiles")
          .select("telegram_id, username")
          .eq("telegram_id", Number(cleanCode))
          .maybeSingle();

        if (!refProfile) {
          return res.status(404).json({ error: "No player found with this invitation ID" });
        }

        const newBonus = Number((Number(userProfile.bonus_balance || 0) + 15).toFixed(2));
        await supabase
          .from("profiles")
          .update({ bonus_balance: newBonus, referrer_id: refProfile.telegram_id })
          .eq("telegram_id", numericUserId);

        await supabase.rpc("add_bonus_to_referrer", {
          r_id: refProfile.telegram_id,
          amount: 15,
        });

        return res.status(200).json({
          success: true,
          bonusAmount: 15,
          bonus_balance: newBonus,
          referrer_id: refProfile.telegram_id,
          referrerUsername: refProfile.username,
        });
      }

      const userProfile = findLocalProfile(userId);
      if (!userProfile) {
        return res.status(404).json({ error: "User account not found" });
      }
      if (userProfile.referrer_id) {
        return res.status(400).json({ error: "Invitation code already redeemed for this account" });
      }

      const referrer = localProfiles.find(
        (p) => p.referral_id === cleanCode || String(p.telegram_id) === cleanCode
      );
      if (!referrer) {
        return res.status(404).json({ error: "No player found with this invitation ID" });
      }
      if (referrer.telegram_id === userProfile.telegram_id) {
        return res.status(400).json({ error: "You cannot use your own invitation ID" });
      }

      userProfile.referrer_id = referrer.telegram_id;
      userProfile.bonus_balance = Number((userProfile.bonus_balance + 15).toFixed(2));
      referrer.bonus_balance = Number((referrer.bonus_balance + 15).toFixed(2));
      referrer.referrals_count += 1;

      localTransactions.unshift({
        id: `tx-ref-${Date.now()}`,
        user_id: referrer.telegram_id,
        amount: 15,
        type: "referral_bonus",
        status: "completed",
        metadata: {
          invitedUsername: userProfile.username,
          invitedId: userProfile.referral_id || String(userProfile.telegram_id),
        },
        created_at: new Date().toISOString(),
      });

      return res.status(200).json({
        success: true,
        bonusAmount: 15,
        bonus_balance: userProfile.bonus_balance,
        referrer_id: referrer.telegram_id,
        referrerUsername: referrer.username,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(500).json({ error: msg });
    }
  });

  // Auth: Reset Password
  app.post("/api/auth/reset-password", async (req: Request, res: Response) => {
    try {
      const { identifier, password } = req.body as {
        identifier?: string;
        password?: string;
      };
      const profile = localProfiles.find(
        (p) => p.phone === identifier || p.username === identifier
      );
      if (!profile) {
        return res.status(404).json({ error: "User not found" });
      }
      profile.password = password;
      return res.status(200).json({ success: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(500).json({ error: msg });
    }
  });

  // Game State (Shared 59s / 1-min synchronized lobby + overlapping active rounds)
  app.get("/api/game/state", (req: Request, res: Response) => {
    advanceRounds();

    const joinedRoundParam = Number(req.query.joinedRound);
    const userIdParam = Number(req.query.userId);

    const activeList = Array.from(activeRounds.values()).sort(
      (a, b) => b.roundNumber - a.roundNumber
    );
    const latestPlaying = activeList.find((r) => r.status === "playing") || null;

    let joinedRoundState: {
      roundNumber: number;
      status: "playing" | "finished";
      startedAt: number;
      playerCount: number;
      totalStakePool: number;
      winner: string | null;
      winningCardIds: number[];
    } | null = null;

    if (!Number.isNaN(joinedRoundParam) && joinedRoundParam > 0) {
      const target = activeRounds.get(joinedRoundParam);
      if (target) {
        joinedRoundState = {
          roundNumber: target.roundNumber,
          status: target.status,
          startedAt: target.startedAt,
          playerCount: target.players.length,
          totalStakePool: target.totalStakePool,
          winner: target.winner,
          winningCardIds: target.winningCardIds,
        };
      }
    }

    let userActiveRound: {
      roundNumber: number;
      startedAt: number;
      cardIds: number[];
      betAmount: number;
      mode: "classic" | "mini";
      playerCount: number;
    } | null = null;

    if (!Number.isNaN(userIdParam) && userIdParam > 0) {
      for (const round of activeList) {
        if (round.status !== "playing") continue;
        const playerEntry = round.players.find((p) => p.userId === userIdParam);
        if (playerEntry && playerEntry.cardIds.length > 0) {
          userActiveRound = {
            roundNumber: round.roundNumber,
            startedAt: round.startedAt,
            cardIds: playerEntry.cardIds,
            betAmount: playerEntry.betAmount,
            mode: playerEntry.mode,
            playerCount: round.players.length,
          };
          break;
        }
      }
    }

    const totalCardsStaked = Array.from(lobbyPlayers.values()).reduce(
      (sum, p) => sum + p.cardIds.length,
      0
    );

    return res.status(200).json({
      roundNumber: currentLobbyRound,
      status: "countdown",
      countdown_end: new Date(lobbyCountdownEnd).toISOString(),
      secondsRemaining: getLobbySecondsRemaining(),
      players: lobbyPlayers.size,
      totalCardsStaked,
      activeRound: latestPlaying
        ? {
            roundNumber: latestPlaying.roundNumber,
            playerCount: latestPlaying.players.length,
            startedAt: latestPlaying.startedAt,
          }
        : null,
      joinedRoundState,
      userActiveRound,
    });
  });

  // Explicit Join Confirmation for Current Lobby Round
  app.post("/api/game/join", (req: Request, res: Response) => {
    advanceRounds();
    const { userId, username, cardIds, betAmount, mode } = req.body as {
      userId?: number | string;
      username?: string;
      cardIds?: number[];
      betAmount?: number;
      mode?: "classic" | "mini";
    };

    const profile = findLocalProfile(userId);
    const numericUserId = profile?.telegram_id || Number(userId) || Math.floor(10000 + Math.random() * 90000);
    const existing = lobbyPlayers.get(numericUserId);
    const mergedCards = Array.from(
      new Set([...(existing?.cardIds || []), ...(Array.isArray(cardIds) ? cardIds : [])])
    );

    if (mergedCards.length > 0) {
      lobbyPlayers.set(numericUserId, {
        userId: numericUserId,
        username: username || profile?.username || existing?.username || `Player_${numericUserId}`,
        cardIds: mergedCards,
        betAmount: Number(betAmount) || existing?.betAmount || 50,
        mode: mode === "mini" ? "mini" : existing?.mode || "classic",
        joinedAt: existing?.joinedAt || new Date().toISOString(),
      });
    }

    return res.status(200).json({
      success: true,
      roundNumber: currentLobbyRound,
      countdown_end: new Date(lobbyCountdownEnd).toISOString(),
      secondsRemaining: getLobbySecondsRemaining(),
      players: lobbyPlayers.size,
    });
  });

  // Synchronized Round Feed (Called Numbers + Winner Status)
  app.get("/api/game/round/:roundNumber", (req: Request, res: Response) => {
    advanceRounds();
    const roundNumber = Number(req.params.roundNumber);
    const mode = req.query.mode === "mini" ? "mini" : "classic";

    const round = activeRounds.get(roundNumber);
    if (!round) {
      return res.status(404).json({ error: "Round not found or not yet started" });
    }

    const intervalMs = mode === "mini" ? 1500 : 2000;
    const drawOrder = mode === "mini" ? round.miniDrawOrder : round.classicDrawOrder;
    const elapsedMs = Math.max(0, Date.now() - round.startedAt);
    const count = Math.min(drawOrder.length, Math.floor(elapsedMs / intervalMs) + 1);

    if (count >= drawOrder.length && round.status === "playing" && !round.winner) {
      round.status = "finished";
      round.winner = "DRAW (NO WINNERS)";
      round.finishedAt = Date.now();
    }

    return res.status(200).json({
      roundNumber: round.roundNumber,
      status: round.status,
      startedAt: round.startedAt,
      drawnNumbers: drawOrder.slice(0, count),
      playerCount: round.players.length,
      totalStakePool: round.totalStakePool,
      winner: round.winner,
      winnerId: round.winnerId,
      winningCardIds: round.winningCardIds,
    });
  });

  // Get Stakes
  app.get("/api/stakes", async (_req: Request, res: Response) => {
    try {
      advanceRounds();
      if (supabase) {
        const { data, error } = await supabase.from("current_stakes").select("*");
        if (error) throw error;
        return res.status(200).json({
          stakes: data || [],
          roundNumber: currentLobbyRound,
          countdown_end: new Date(lobbyCountdownEnd).toISOString(),
          secondsRemaining: getLobbySecondsRemaining(),
        });
      }
      return res.status(200).json({
        stakes: localStakes,
        roundNumber: currentLobbyRound,
        countdown_end: new Date(lobbyCountdownEnd).toISOString(),
        secondsRemaining: getLobbySecondsRemaining(),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(500).json({ error: msg });
    }
  });

  // Stake Card
  app.post("/api/stake", async (req: Request, res: Response) => {
    try {
      advanceRounds();
      const {
        cardId,
        userId,
        username,
        betAmount,
        mode,
        newMain,
        newBonus,
        gamesPlayed,
      } = req.body as {
        cardId: number;
        userId: number | string;
        username?: string;
        betAmount?: number;
        mode?: "classic" | "mini";
        newMain: number;
        newBonus: number;
        gamesPlayed: number;
      };

      const prof = findLocalProfile(userId);
      let numericUserId = prof?.telegram_id ?? Number(userId);
      if (isNaN(numericUserId) || numericUserId <= 0) {
        numericUserId = Math.floor(Math.random() * 89999) + 10000;
      }

      if (supabase) {
        await supabase.from("profiles").upsert(
          {
            telegram_id: numericUserId,
            username: username || "WebPlayer_" + numericUserId,
            balance: newMain,
            bonus_balance: newBonus,
            games_played: gamesPlayed,
          },
          { onConflict: "telegram_id" }
        );

        const { error: stakeErr } = await supabase
          .from("current_stakes")
          .insert({ card_id: cardId, user_id: numericUserId });

        if (stakeErr) throw stakeErr;
      } else {
        if (localStakes.some((s) => s.card_id === cardId)) {
          return res.status(409).json({ error: "Card already staked" });
        }
        localStakes.push({
          card_id: cardId,
          user_id: numericUserId,
          staked_at: new Date().toISOString(),
        });
        if (prof) {
          prof.balance = newMain;
          prof.bonus_balance = newBonus;
          prof.games_played = gamesPlayed;
        }
      }

      const existingPlayer = lobbyPlayers.get(numericUserId);
      const updatedCards = existingPlayer
        ? Array.from(new Set([...existingPlayer.cardIds, Number(cardId)]))
        : [Number(cardId)];

      lobbyPlayers.set(numericUserId, {
        userId: numericUserId,
        username: username || prof?.username || existingPlayer?.username || `Player_${numericUserId}`,
        cardIds: updatedCards,
        betAmount: Number(betAmount) || existingPlayer?.betAmount || 50,
        mode: mode === "mini" ? "mini" : existingPlayer?.mode || "classic",
        joinedAt: existingPlayer?.joinedAt || new Date().toISOString(),
      });

      return res.status(200).json({
        success: true,
        userId: numericUserId,
        roundNumber: currentLobbyRound,
        countdown_end: new Date(lobbyCountdownEnd).toISOString(),
        secondsRemaining: getLobbySecondsRemaining(),
        players: lobbyPlayers.size,
      });
    } catch (error: unknown) {
      console.error("Stake logic error:", error);
      const msg = error instanceof Error ? error.message : String(error);
      return res.status(500).json({ error: msg });
    }
  });

  // Clear Stakes
  app.post("/api/clear-stakes", async (_req: Request, res: Response) => {
    try {
      await clearLobbyStakes();
      lobbyPlayers.clear();
      return res.status(200).json({ success: true });
    } catch (error: unknown) {
      console.error("Clear stakes error:", error);
      const msg = error instanceof Error ? error.message : String(error);
      return res.status(500).json({ error: msg });
    }
  });

  // Lookup & Verify Recipient by Username or Verified/Registered Phone Number
  app.post("/api/transactions/lookup-recipient", async (req: Request, res: Response) => {
    try {
      const { identifier, senderId } = req.body as {
        identifier?: string;
        senderId?: number;
      };

      if (!identifier || !identifier.trim()) {
        return res.status(400).json({ error: "Enter username or registered phone number" });
      }

      const recipient = await resolveRecipient(identifier);
      if (!recipient) {
        return res.status(404).json({
          error: "No registered user with a verified phone number matched this input",
        });
      }

      if (senderId && recipient.telegram_id === Number(senderId)) {
        return res.status(400).json({ error: "You cannot transfer funds to your own account" });
      }

      return res.status(200).json({
        recipient: {
          telegram_id: recipient.telegram_id,
          username: recipient.username,
          maskedPhone: maskPhone(recipient.phone),
          verified: recipient.verified,
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(500).json({ error: msg });
    }
  });

  // Process Transaction (Deposit / Withdraw / Transfer)
  app.post("/api/transactions/process", async (req: Request, res: Response) => {
    try {
      const {
        userId,
        amount,
        type,
        recipientUsername,
        recipientIdentifier,
        status,
      } = req.body as {
        userId: number;
        amount: number;
        type: string;
        recipientUsername?: string;
        recipientIdentifier?: string;
        status?: string;
      };

      const lookupInput = (recipientIdentifier || recipientUsername || "").trim();

      if (type === "transfer") {
        if (!lookupInput) {
          return res.status(400).json({
            error: "Recipient username or verified phone number is required",
          });
        }
        if (!amount || amount < 100) {
          return res.status(400).json({ error: "Minimum transfer is 100 ETB" });
        }

        const recipient = await resolveRecipient(lookupInput);
        if (!recipient) {
          return res.status(404).json({
            error: "Recipient not found or does not have a verified/registered phone number",
          });
        }

        if (recipient.telegram_id === Number(userId)) {
          return res.status(400).json({ error: "Cannot transfer balance to yourself" });
        }

        const fee = Number((amount * 0.05).toFixed(2));
        const totalDeduction = Number((amount + fee).toFixed(2));

        if (supabase) {
          const { data: senderProfile } = await supabase
            .from("profiles")
            .select("balance")
            .eq("telegram_id", userId)
            .maybeSingle();

          if (!senderProfile || Number(senderProfile.balance) < totalDeduction) {
            return res.status(400).json({ error: "Insufficient balance for transfer + 5% fee" });
          }

          const { error: debitErr } = await supabase
            .from("profiles")
            .update({ balance: Number(senderProfile.balance) - totalDeduction })
            .eq("telegram_id", userId);
          if (debitErr) throw debitErr;

          const { error: creditErr } = await supabase
            .from("profiles")
            .update({ balance: recipient.balance + amount })
            .eq("telegram_id", recipient.telegram_id);
          if (creditErr) throw creditErr;

          const { error: txErr } = await supabase.from("transactions").insert([
            {
              user_id: userId,
              amount,
              type: "transfer",
              status: "completed",
              metadata: {
                recipientUsername: recipient.username,
                recipientPhone: maskPhone(recipient.phone),
                fee,
              },
            },
          ]);
          if (txErr) throw txErr;
        } else {
          const sender = localProfiles.find((p) => p.telegram_id === Number(userId));
          if (sender) {
            if (sender.balance < totalDeduction) {
              return res.status(400).json({ error: "Insufficient balance for transfer + 5% fee" });
            }
            sender.balance = Number((sender.balance - totalDeduction).toFixed(2));
          }
          const localRecipient = localProfiles.find(
            (p) => p.telegram_id === recipient.telegram_id
          );
          if (localRecipient) {
            localRecipient.balance = Number((localRecipient.balance + amount).toFixed(2));
          }

          localTransactions.unshift({
            id: `tx-${Date.now()}`,
            user_id: userId,
            amount,
            type,
            status: "completed",
            recipient_username: recipient.username,
            metadata: {
              recipientPhone: maskPhone(recipient.phone),
              fee,
            },
            created_at: new Date().toISOString(),
          });
        }

        return res.status(200).json({
          success: true,
          recipientUsername: recipient.username,
          recipientPhone: maskPhone(recipient.phone),
        });
      }

      if (type === "withdraw") {
        if (!amount || amount < 100) {
          return res.status(400).json({ error: "Minimum withdrawal is 100 ETB" });
        }

        if (supabase) {
          const { data: userProfile } = await supabase
            .from("profiles")
            .select("balance, has_deposited, games_won_after_deposit")
            .eq("telegram_id", userId)
            .maybeSingle();

          if (!userProfile) {
            return res.status(404).json({ error: "User profile not found" });
          }
          if (!userProfile.has_deposited) {
            return res.status(403).json({
              error:
                "Withdrawal rule for bonus players: you must deposit first and win at least 2 games after your deposit.",
            });
          }
          const winsAfterDeposit = Number(userProfile.games_won_after_deposit || 0);
          if (winsAfterDeposit < 2) {
            return res.status(403).json({
              error: `Withdrawal locked: win at least 2 games after deposit to withdraw (${winsAfterDeposit}/2 won).`,
            });
          }
          if (Number(userProfile.balance) < amount) {
            return res.status(400).json({ error: "Insufficient balance" });
          }

          const { error: debitErr } = await supabase
            .from("profiles")
            .update({ balance: Number(userProfile.balance) - amount })
            .eq("telegram_id", userId);
          if (debitErr) throw debitErr;

          const { error } = await supabase.from("transactions").insert([
            {
              user_id: userId,
              amount,
              type: "withdrawal",
              status: status || "completed",
              metadata: lookupInput ? { recipientUsername: lookupInput } : {},
            },
          ]);
          if (error) throw error;
          return res.status(200).json({ success: true });
        }

        const prof = findLocalProfile(userId);
        if (!prof) {
          return res.status(404).json({ error: "User profile not found" });
        }
        if (!prof.has_deposited) {
          return res.status(403).json({
            error:
              "Withdrawal rule for bonus players: you must deposit first and win at least 2 games after your deposit.",
          });
        }
        if ((prof.games_won_after_deposit || 0) < 2) {
          return res.status(403).json({
            error: `Withdrawal locked: win at least 2 games after deposit to withdraw (${prof.games_won_after_deposit || 0}/2 won).`,
          });
        }
        if (prof.balance < amount) {
          return res.status(400).json({ error: "Insufficient balance" });
        }

        prof.balance = Number((prof.balance - amount).toFixed(2));
        localTransactions.unshift({
          id: `tx-${Date.now()}`,
          user_id: prof.telegram_id,
          amount,
          type: "withdraw",
          status: status || "completed",
          created_at: new Date().toISOString(),
        });
        return res.status(200).json({ success: true, balance: prof.balance });
      }

      if (type === "deposit") {
        if (!amount || amount < 30) {
          return res.status(400).json({ error: "Minimum deposit is 30 ETB" });
        }
        if (supabase) {
          const { error } = await supabase.from("transactions").insert([
            {
              user_id: userId,
              amount,
              type: "deposit",
              status: status || "pending",
              metadata: lookupInput ? { recipientUsername: lookupInput } : {},
            },
          ]);
          if (error) throw error;
          return res.status(200).json({ success: true, credited: false });
        }

        const prof = findLocalProfile(userId);
        if (prof) {
          prof.balance = Number((prof.balance + amount).toFixed(2));
          prof.has_deposited = true;
        }
        localTransactions.unshift({
          id: `tx-${Date.now()}`,
          user_id: prof?.telegram_id ?? userId,
          amount,
          type: "deposit",
          status: "completed",
          created_at: new Date().toISOString(),
        });
        return res.status(200).json({
          success: true,
          credited: true,
          has_deposited: true,
          balance: prof?.balance,
        });
      }

      if (supabase) {
        const { error } = await supabase.from("transactions").insert([
          {
            user_id: userId,
            amount,
            type,
            status: status || "completed",
            metadata: lookupInput ? { recipientUsername: lookupInput } : {},
          },
        ]);
        if (error) throw error;
      } else {
        localTransactions.unshift({
          id: `tx-${Date.now()}`,
          user_id: userId,
          amount,
          type,
          status: status || "completed",
          recipient_username: lookupInput || undefined,
          created_at: new Date().toISOString(),
        });
      }

      return res.status(200).json({ success: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(500).json({ error: msg });
    }
  });

  // Complete Game
  app.post("/api/game/complete", async (req: Request, res: Response) => {
    try {
      advanceRounds();
      const {
        roundNumber,
        winnerId,
        winnerUsername,
        prizeAmount,
        cardId,
        winningCardIds,
        mode,
        calledNumbers,
        winNumbers,
        itemCount,
      } = req.body as {
        roundNumber?: number;
        winnerId: number;
        winnerUsername?: string;
        prizeAmount: number;
        cardId: number;
        winningCardIds?: number[];
        mode: string;
        calledNumbers: number[];
        winNumbers: number[];
        itemCount?: number;
      };

      const targetRoundNum = Number(roundNumber);
      const activeRound =
        !Number.isNaN(targetRoundNum) && targetRoundNum > 0
          ? activeRounds.get(targetRoundNum)
          : undefined;

      if (activeRound) {
        if (activeRound.status === "finished" && activeRound.winner) {
          return res.status(409).json({
            error: "Round already won",
            winner: activeRound.winner,
            winningCardIds: activeRound.winningCardIds,
          });
        }
        const resolvedWinnerCards =
          Array.isArray(winningCardIds) && winningCardIds.length > 0
            ? winningCardIds
            : [Number(cardId) || 1];
        activeRound.status = "finished";
        activeRound.winnerId = Number(winnerId) || 0;
        activeRound.winner = winnerUsername || `Player_${winnerId}`;
        activeRound.winningCardIds = resolvedWinnerCards;
        activeRound.finishedAt = Date.now();
      }

      const winnerProfile = findLocalProfile(winnerId);
      if (!supabase && winnerProfile) {
        winnerProfile.balance = Number(
          (winnerProfile.balance + (Number(prizeAmount) || 0)).toFixed(2)
        );
        winnerProfile.games_won += 1;
        if (winnerProfile.has_deposited) {
          winnerProfile.games_won_after_deposit += 1;
        }
      }

      if (supabase) {
        const { error } = await supabase.from("game_history").insert([
          {
            winner_id: winnerId,
            prize_amount: prizeAmount,
            card_id: cardId,
            mode,
            called_numbers: calledNumbers,
            win_numbers: winNumbers,
            player_count: activeRound?.players.length || itemCount || 2,
          },
        ]);
        if (error) throw error;
      } else {
        localGames.unshift({
          id: `gm-${Math.random().toString(36).substring(2, 8)}`,
          winner_id: Number(winnerId) || 0,
          prize_amount: Number(prizeAmount) || 0,
          card_id: Number(cardId) || 1,
          mode: mode === "mini" ? "mini" : "classic",
          called_numbers: Array.isArray(calledNumbers) ? calledNumbers : [],
          win_numbers: Array.isArray(winNumbers) ? winNumbers : [],
          player_count: activeRound?.players.length || Number(itemCount) || 2,
          created_at: new Date().toISOString(),
        });
      }

      return res.status(200).json({ success: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(500).json({ error: msg });
    }
  });

  // Game History
  app.get("/api/history/:telegramId", async (req: Request, res: Response) => {
    try {
      const telegramId = Number(req.params.telegramId);

      if (supabase) {
        const { data, error } = await supabase
          .from("game_history")
          .select("*")
          .eq("winner_id", telegramId)
          .order("created_at", { ascending: false })
          .limit(30);
        if (error) throw error;
        return res.status(200).json({ games: data || [] });
      }

      const games = localGames.filter((g) => g.winner_id === telegramId);
      return res.status(200).json({ games });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(500).json({ error: msg });
    }
  });

  // Update Profile
  app.post("/api/profile/update", async (req: Request, res: Response) => {
    try {
      const { userId, username, phone } = req.body as {
        userId: number;
        username: string;
        phone: string;
      };

      if (supabase) {
        const { error } = await supabase
          .from("profiles")
          .update({ username, phone })
          .eq("telegram_id", userId);
        if (error) throw error;
      } else {
        const prof = localProfiles.find((p) => p.telegram_id === Number(userId));
        if (prof) {
          prof.username = username;
          prof.phone = phone;
        }
      }

      return res.status(200).json({ success: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(500).json({ error: msg });
    }
  });

  // Server-side AI Customer Support Assistant & Promo Generator (gemini-4-hydrogen)
  const getGeminiClient = () => {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) return null;
    return new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  };

  const callWithRetry = async <T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> => {
    let lastErr: unknown;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await fn();
      } catch (err) {
        lastErr = err;
        const msg = err instanceof Error ? err.message : String(err);
        const isTransient = /429|500|503|RESOURCE_EXHAUSTED|UNAVAILABLE|timeout/i.test(msg);
        if (!isTransient || attempt === maxRetries) {
          throw err;
        }
        const delayMs = 600 * Math.pow(2, attempt);
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }
    throw lastErr;
  };

  const extractGeminiError = (err: unknown): { status: number; message: string } => {
    const rawMsg = err instanceof Error ? err.message : String(err);
    let cleanMsg = rawMsg;
    let code = 500;
    try {
      const parsed = JSON.parse(rawMsg) as {
        error?: { code?: number; message?: string; status?: string };
        message?: string;
        code?: number;
      };
      if (parsed?.error?.message) {
        cleanMsg = parsed.error.message;
        if (typeof parsed.error.code === "number") code = parsed.error.code;
      } else if (parsed?.message) {
        cleanMsg = parsed.message;
        if (typeof parsed.code === "number") code = parsed.code;
      }
    } catch {
      // Keep raw message if not JSON
    }

    if (code === 401 || code === 403 || /PERMISSION_DENIED|API_KEY_INVALID|401|403/i.test(rawMsg)) {
      code = 403;
    } else if (code === 429 || /429|RESOURCE_EXHAUSTED/i.test(rawMsg)) {
      code = 429;
    } else if (code === 503 || /503|UNAVAILABLE/i.test(rawMsg)) {
      code = 503;
    } else if (code < 400 || code >= 600) {
      code = 500;
    }

    return { status: code, message: cleanMsg };
  };

  app.post("/api/assistant/chat", async (req: Request, res: Response) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        return res.status(503).json({
          error:
            "Gemini API key is not configured on the server. Please add GEMINI_API_KEY in Settings > Secrets.",
        });
      }

      const { message, history, lang, userContext } = req.body as {
        message?: string;
        history?: Array<{ role: "user" | "model"; text: string }>;
        lang?: "en" | "am" | "om";
        userContext?: {
          username?: string;
          referralId?: string;
          balance?: number;
          bonusBalance?: number;
          hasDeposited?: boolean;
          gamesWonAfterDeposit?: number;
          gamesPlayed?: number;
          gamesWon?: number;
        };
      };

      const trimmedMessage = (message || "").trim();
      if (!trimmedMessage) {
        return res.status(400).json({ error: "Message is required." });
      }

      const langDirective =
        lang === "am"
          ? "STRICT LANGUAGE RULE: Respond 100% exclusively in pure Amharic (አማርኛ). Do NOT mix English or Afaan Oromoo sentences. Only brand/channel names like ETHIOLOTTORY BINGO, Telebirr, CBE Birr, *127#, *847#, ETB, email, Telegram handle, and phone numbers may stay as proper nouns."
          : lang === "om"
            ? "STRICT LANGUAGE RULE: Respond 100% exclusively in pure Afaan Oromoo (Oromic). Do NOT mix English or Amharic sentences. Only brand/channel names like ETHIOLOTTORY BINGO, Telebirr, CBE Birr, *127#, *847#, ETB, email, Telegram handle, and phone numbers may stay as proper nouns."
            : "STRICT LANGUAGE RULE: Respond 100% exclusively in clear, natural English. Do NOT mix Amharic or Afaan Oromoo.";

      const accountSnapshot = userContext?.username
        ? `
Current Signed-In Customer Account Context:
- Username: ${userContext.username}
- 5-Digit Referral ID: ${userContext.referralId || "N/A"}
- Main Balance: ${userContext.balance ?? 0} ETB
- Bonus Balance: ${userContext.bonusBalance ?? 0} ETB
- Has Deposited: ${userContext.hasDeposited ? "Yes" : "No"}
- Games Won After Deposit: ${userContext.gamesWonAfterDeposit ?? 0} / 2 required for bonus withdrawal
- Total Games Played: ${userContext.gamesPlayed ?? 0}
- Total Games Won: ${userContext.gamesWon ?? 0}`
        : "\nCustomer is currently browsing before login (guest).";

      const systemInstruction = `You are the official Customer Support AI Assistant for ETHIOLOTTORY BINGO, an Ethiopian Bingo gaming web application.
${langDirective}

Authoritative Platform Knowledge (always give exact, truthful details):
1. Supported Payment Providers: ONLY Telebirr (USSD *127# or Telebirr Super App) and CBE Birr (USSD *847# or CBE Birr App). Kacha, E-Birr, and M-Pesa are NOT supported.
2. Official Deposit / Payout Phone Number: 0950842537.
3. Deposit Rules: Minimum deposit is 30 ETB. After sending via Telebirr or CBE Birr to 0950842537, submit the amount and Transaction Ref ID in Wallet -> Deposit. If delayed, upload receipt screenshot in Payment Proof.
4. Withdrawal Rules: Minimum withdrawal is 100 ETB. Daily withdrawal hours: 9:00 AM to 5:00 PM (9 AM – 5 PM). Withdrawals are sent to the player's registered verified phone number via Telebirr or CBE Birr.
5. Bonus & Withdrawal Unlock Rule:
   - New Users receive 25 ETB welcome bonus on registration.
   - Invite / Referral Bonus: Every registered user gets a unique 5-digit ID and invite link (?ref=ID). When an invited friend enters that 5-digit ID or joins via the invite link, BOTH receive 15 ETB invite bonus.
   - Withdrawal Rule for Bonus Players: To withdraw winnings, players MUST make a deposit (at least 30 ETB) AND win at least 2 games AFTER their deposit.
6. P2P Balance Transfer: Minimum 100 ETB, 5% service fee. Enter recipient's username OR their verified/registered Ethiopian phone number (+251... or 09...) and tap Verify before sending.
7. Synchronized 59-Second Bingo Rounds:
   - Every 59 seconds (1-minute cycle), a synchronized countdown runs for all players in the lobby.
   - Classic Mode: 5x5 grids (cards 1-400), balls 1-75, win with Row, Column, Diagonal, or Four Corners. Up to 4 cards per round.
   - Mini Mode: 3x3 grids, balls 1-30, fast rounds.
   - When the timer reaches 0s, numbers start calling for that round while the next 59-second round opens immediately with fresh cards so other players can join without waiting.
   - Auto-Play toggle marks called numbers automatically; Manual mode lets players tap numbers themselves.
8. Official Human Customer Support Contacts (24/7):
   - Email: oumerguye09@gmail.com
   - Telegram: @wizmadream
   - WhatsApp: +251950842537
${accountSnapshot}

Guidelines:
- Keep responses helpful, concise (typically 2-5 short sentences or clean bullet points), polite, and accurate.
- Never invent features or payment methods that do not exist.`;

      const recentHistory = Array.isArray(history) ? history.slice(-8) : [];
      const contents = [
        ...recentHistory.map((m) => ({
          role: m.role === "model" ? ("model" as const) : ("user" as const),
          parts: [{ text: String(m.text || "") }],
        })),
        {
          role: "user" as const,
          parts: [{ text: trimmedMessage }],
        },
      ];

      const response = await callWithRetry(() =>
        ai.models.generateContent({
          model: "gemini-4-hydrogen",
          contents,
          config: {
            systemInstruction,
          },
        }),
      );

      const reply = (response.text || "").trim();
      if (!reply) {
        return res.status(502).json({ error: "Assistant returned an empty response." });
      }

      return res.status(200).json({ reply });
    } catch (err) {
      console.error("AI Assistant error:", err);
      const { status, message: errMsg } = extractGeminiError(err);
      return res.status(status).json({ error: errMsg });
    }
  });

  app.post("/api/gemini/promo", async (req: Request, res: Response) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        return res.status(503).json({
          error:
            "Gemini API key is not configured on the server. Please add GEMINI_API_KEY in Settings > Secrets.",
        });
      }

      const { topic, lang } = req.body as { topic?: string; lang?: "en" | "am" | "om" };
      if (!topic || !topic.trim()) {
        return res.status(400).json({ error: "Topic is required." });
      }

      const langNote =
        lang === "am"
          ? "Write all fields strictly in pure Amharic (አማርኛ)."
          : lang === "om"
            ? "Write all fields strictly in pure Afaan Oromoo."
            : "Write all fields strictly in English.";

      const response = await callWithRetry(() =>
        ai.models.generateContent({
          model: "gemini-4-hydrogen",
          contents: `Create a viral social media promo post for ETHIOLOTTORY BINGO based on: "${topic.trim()}". Mention Telebirr/CBE Birr instant payouts, 25 ETB welcome bonus, and 15 ETB invite rewards. ${langNote}`,
          config: {
            systemInstruction:
              "You are a creative social media strategist for ETHIOLOTTORY BINGO in Ethiopia. Write energetic, accurate promotional posts.",
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING, description: "Catchy headline." },
                script: { type: Type.STRING, description: "Main body of the post." },
                hashtags: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description: "Relevant hashtags.",
                },
                viralFactor: {
                  type: Type.STRING,
                  description: "Short note on why this post will convert.",
                },
              },
              required: ["title", "script", "hashtags", "viralFactor"],
            },
          },
        }),
      );

      const raw = (response.text || "{}").trim();
      const promo = JSON.parse(raw);
      return res.status(200).json({ promo });
    } catch (err) {
      console.error("Promo generation error:", err);
      const { status, message: errMsg } = extractGeminiError(err);
      return res.status(status).json({ error: errMsg });
    }
  });

  // Player Payment Proof Submission (for Admin verification queue)
  app.post("/api/payment-proofs", async (req: Request, res: Response) => {
    try {
      const { userId, username, provider, refId, amount, notes, receiptFilename } =
        req.body as {
          userId?: number | string;
          username?: string;
          provider?: string;
          refId?: string;
          amount?: number;
          notes?: string;
          receiptFilename?: string;
        };

      if (!refId || !refId.trim()) {
        return res.status(400).json({ error: "Transaction reference ID is required" });
      }

      const numericUserId = Number(userId) || 0;
      const cleanProvider = (provider || "telebirr").trim();
      const createdAt = new Date().toISOString();

      if (supabase) {
        const { data, error } = await supabase
          .from("payment_proofs")
          .insert([
            {
              user_id: numericUserId || null,
              username: (username || "").trim() || `Player_${numericUserId}`,
              provider: cleanProvider,
              ref_id: refId.trim(),
              amount: Number(amount) || 0,
              notes: (notes || "").trim(),
              receipt_filename: (receiptFilename || "").trim(),
              status: "pending",
              created_at: createdAt,
            },
          ])
          .select("id")
          .single();
        if (error) throw error;
        return res.status(201).json({ success: true, id: data.id });
      }

      const newProof: AdminPaymentProofRecord = {
        id: `proof-${Date.now()}`,
        user_id: numericUserId,
        username: (username || "").trim() || `Player_${numericUserId}`,
        provider: cleanProvider,
        ref_id: refId.trim(),
        amount: Number(amount) || 0,
        notes: (notes || "").trim(),
        receipt_filename: (receiptFilename || "").trim(),
        status: "pending",
        created_at: createdAt,
      };
      localPaymentProofs.unshift(newProof);
      return res.status(201).json({ success: true, id: newProof.id });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(500).json({ error: msg });
    }
  });

  // Register Protected Admin Portal API Routes (RBAC + Rate Limiting + Audit Logs)
  registerAdminRoutes(app, {
    supabase,
    isSupabaseReady,
    supabaseUrl,
    supabaseAnonKey,
    localProfiles,
    localGames,
    localTransactions,
    localOtpEvents,
    localPaymentProofs,
    localAuditLogs,
    clearLobbyStakes,
    getLobbySnapshot: () => {
      advanceRounds();
      const activeRoundsList = Array.from(activeRounds.values())
        .sort((a, b) => b.roundNumber - a.roundNumber)
        .slice(0, 10)
        .map((r) => {
          const intervalMs = r.players.some((p) => p.mode === "mini") ? 1500 : 2000;
          const elapsedMs = Math.max(0, Date.now() - r.startedAt);
          const calledCount = Math.min(
            r.classicDrawOrder.length,
            Math.floor(elapsedMs / intervalMs) + 1,
          );
          const modes = Array.from(new Set(r.players.map((p) => p.mode)));
          return {
            roundNumber: r.roundNumber,
            status: r.status,
            startedAt: new Date(r.startedAt).toISOString(),
            playerCount: r.players.length,
            totalStakePool: r.totalStakePool,
            calledCount,
            modeSummary: modes.join("/") || "classic",
            winner: r.winner,
            winningCardIds: r.winningCardIds,
          };
        });

      const cardsStaked = Array.from(lobbyPlayers.values()).reduce(
        (sum, p) => sum + p.cardIds.length,
        0,
      );

      return {
        roundNumber: currentLobbyRound,
        secondsRemaining: getLobbySecondsRemaining(),
        playersQueued: lobbyPlayers.size,
        cardsStaked,
        countdownEnd: new Date(lobbyCountdownEnd).toISOString(),
        activeRounds: activeRoundsList,
      };
    },
  });

  app.use("/api", (_req: Request, res: Response) => {
    res.status(404).json({ error: "API route not found" });
  });

  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (req.path.startsWith("/api")) {
      const msg = err instanceof Error ? err.message : "Internal server error";
      return res.status(500).json({ error: msg });
    }
    return next(err);
  });

  if (!isProd && !process.env.VERCEL) {
    const { createServer: createViteServer } = await import("vite");
    const vite: ViteDevServer = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else if (isProd) {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("/{*splat}", (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  return app;
};

const appPromise = createApp();

// Start HTTP server when executed directly (not imported by serverless adapter)
const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectRun) {
  appPromise
    .then((app) => {
      app.listen(PORT, "0.0.0.0", () => {
        console.log(`Server running on http://0.0.0.0:${PORT}`);
      });
    })
    .catch((err) => {
      console.error("Failed to start server:", err);
      process.exit(1);
    });
}

export default appPromise;
