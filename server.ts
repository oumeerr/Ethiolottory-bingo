import express from "express";
import type { NextFunction, Request, Response } from "express";
import cors from "cors";
import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import { createClient } from "@supabase/supabase-js";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ViteDevServer } from "vite";
import { GoogleGenAI, Type } from "@google/genai";
import type {
  AdminAuditLogRecord,
  AdminPaymentProofRecord,
} from "./types/admin.ts";
import { registerAdminRoutes } from "./server/adminRoutes.ts";
import {
  APP_CONFIG,
  OWNER_EMAIL,
  getWithdrawalWindowInfo,
  isAuthorizedAdminOrOwner,
  isAuthorizedAdminPhone,
  setWithdrawalScheduleConfig,
} from "./config.ts";
import { buildManagedDrawOrder } from "./lib/bingoCards.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === "production";
const isVercel = Boolean(process.env.VERCEL || process.env.VERCEL_ENV);

const supabaseUrl = (
  process.env.SUPABASE_URL ||
  process.env.VITE_SUPABASE_URL ||
  ""
).trim();
const supabaseAnonKey = (
  process.env.SUPABASE_ANON_KEY ||
  process.env.VITE_SUPABASE_ANON_KEY ||
  ""
).trim();
const supabaseServiceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

const isSupabaseReady =
  supabaseUrl.startsWith("http") &&
  Boolean(supabaseServiceKey) &&
  supabaseServiceKey !== "your_supabase_service_role_key";

let supabase: SupabaseClient | null = null;
if (isSupabaseReady) {
  try {
    supabase = createClient(supabaseUrl, supabaseServiceKey);
  } catch (err) {
    console.error("Failed to initialize Supabase client:", err);
    supabase = null;
  }
}

interface LocalProfile {
  id: string;
  telegram_id: number;
  username: string;
  phone: string;
  email?: string;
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

const hashUserPassword = (password: string): string => {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
};

const verifyUserPassword = (stored: string | null | undefined, supplied: string): boolean => {
  if (!stored || !supplied) return false;
  if (stored.startsWith("scrypt$")) {
    const parts = stored.split("$");
    if (parts.length !== 3) return false;
    const [, salt, storedHex] = parts;
    try {
      const derivedBuf = crypto.scryptSync(supplied, salt, 64);
      const storedBuf = Buffer.from(storedHex, "hex");
      if (derivedBuf.length !== storedBuf.length) return false;
      return crypto.timingSafeEqual(derivedBuf, storedBuf);
    } catch {
      return false;
    }
  }
  const a = Buffer.from(stored, "utf8");
  const b = Buffer.from(supplied, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
};

const localProfiles: LocalProfile[] = [
  {
    id: "owner-0950842537",
    telegram_id: 10001,
    referral_id: "10001",
    username: "Oumer",
    phone: "+251950842537",
    email: OWNER_EMAIL,
    password: hashUserPassword(process.env.OWNER_DEFAULT_PASSWORD || "Oumer@12"),
    balance: 1000,
    bonus_balance: 0,
    games_played: 0,
    games_won: 0,
    games_won_after_deposit: 0,
    has_deposited: true,
    referrals_count: 0,
    is_admin: true,
    account_status: "active",
    phone_verified: true,
    created_at: new Date(Date.now() - 10 * 86_400_000).toISOString(),
  },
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
  isAdminWinner?: boolean;
}

interface ActiveRound {
  roundNumber: number;
  status: "playing" | "finished";
  startedAt: number;
  classicDrawOrder: number[];
  classicMaxDrawCount: number;
  miniDrawOrder: number[];
  miniMaxDrawCount: number;
  players: LobbyPlayer[];
  totalStakePool: number;
  winnerId: number | null;
  winner: string | null;
  winningCardIds: number[];
  finishedAt: number | null;
}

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

      const classicAdminCards = playersSnapshot
        .filter((p) => p.mode !== "mini" && p.isAdminWinner)
        .flatMap((p) => p.cardIds);
      const classicNonAdminCards = playersSnapshot
        .filter((p) => p.mode !== "mini" && !p.isAdminWinner)
        .flatMap((p) => p.cardIds);

      const miniAdminCards = playersSnapshot
        .filter((p) => p.mode === "mini" && p.isAdminWinner)
        .flatMap((p) => p.cardIds);
      const miniNonAdminCards = playersSnapshot
        .filter((p) => p.mode === "mini" && !p.isAdminWinner)
        .flatMap((p) => p.cardIds);

      const classicManaged = buildManagedDrawOrder(
        "classic",
        classicAdminCards,
        classicNonAdminCards
      );
      const miniManaged = buildManagedDrawOrder(
        "mini",
        miniAdminCards,
        miniNonAdminCards
      );

      activeRounds.set(currentLobbyRound, {
        roundNumber: currentLobbyRound,
        status: "playing",
        startedAt,
        classicDrawOrder: classicManaged.drawOrder,
        classicMaxDrawCount: classicManaged.maxDrawCount,
        miniDrawOrder: miniManaged.drawOrder,
        miniMaxDrawCount: miniManaged.maxDrawCount,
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

const isUserAuthorizedAdminWinner = async (
  userId: unknown,
): Promise<boolean> => {
  const rawStr = String(userId ?? "").trim();
  if (rawStr && isAuthorizedAdminPhone(rawStr)) {
    return true;
  }

  const localProf = findLocalProfile(userId);
  if (
    localProf &&
    (Boolean(localProf.is_admin) ||
      isAuthorizedAdminOrOwner(localProf.email, localProf.phone))
  ) {
    return true;
  }

  if (supabase && rawStr) {
    try {
      const numericId = Number(userId);
      if (!Number.isNaN(numericId) && numericId > 0) {
        const { data } = await supabase
          .from("profiles")
          .select("telegram_id, phone, email, is_admin")
          .eq("telegram_id", numericId)
          .maybeSingle();
        if (data) {
          return (
            Boolean(data.is_admin) ||
            isAuthorizedAdminOrOwner(
              typeof data.email === "string" ? data.email : "",
              typeof data.phone === "string" ? data.phone : "",
            )
          );
        }
      } else {
        const { data } = await supabase
          .from("profiles")
          .select("id, phone, email, is_admin")
          .eq("id", rawStr)
          .maybeSingle();
        if (data) {
          return (
            Boolean(data.is_admin) ||
            isAuthorizedAdminOrOwner(
              typeof data.email === "string" ? data.email : "",
              typeof data.phone === "string" ? data.phone : "",
            )
          );
        }
      }
    } catch {
      // Fallback to local result below
    }
  }

  return false;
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

const normalizeEthiopianPhone = (raw?: string): string => {
  const cleaned = (raw || "").trim().replace(/[\s\-()]/g, "");
  if (!cleaned) return "";
  if (/^\+251[79]\d{8}$/.test(cleaned)) return cleaned;
  if (/^251[79]\d{8}$/.test(cleaned)) return `+${cleaned}`;
  if (/^0[79]\d{8}$/.test(cleaned)) return `+251${cleaned.slice(1)}`;
  if (/^[79]\d{8}$/.test(cleaned)) return `+251${cleaned}`;
  return "";
};

const isValidEmail = (raw?: string): boolean => {
  const trimmed = (raw || "").trim();
  return trimmed.length <= 150 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
};

const findSupabaseProfileByIdentifier = async (
  rawIdentifier: string
): Promise<Record<string, unknown> | null> => {
  if (!supabase) return null;
  const cleanId = rawIdentifier.trim();
  if (!cleanId) return null;

  const phoneVariants = getPhoneVariants(cleanId);
  if (phoneVariants.length > 0) {
    const { data } = await supabase
      .from("profiles")
      .select("*")
      .in("phone", phoneVariants)
      .limit(1)
      .maybeSingle();
    if (data) return data as Record<string, unknown>;
  }

  if (isValidEmail(cleanId)) {
    const { data } = await supabase
      .from("profiles")
      .select("*")
      .eq("email", cleanId.toLowerCase())
      .limit(1)
      .maybeSingle();
    if (data) return data as Record<string, unknown>;
  }

  const { data: byUsername } = await supabase
    .from("profiles")
    .select("*")
    .eq("username", cleanId)
    .limit(1)
    .maybeSingle();
  return (byUsername as Record<string, unknown> | null) || null;
};

const syncUserContactPhone = async (userId: number, normalizedPhone: string): Promise<void> => {
  if (!supabase || !normalizedPhone) return;
  try {
    const { data: existing } = await supabase
      .from("user_contacts")
      .select("id")
      .eq("user_id", userId)
      .limit(1)
      .maybeSingle();

    if (existing?.id) {
      await supabase
        .from("user_contacts")
        .update({ phone_number: normalizedPhone })
        .eq("id", existing.id);
    } else {
      await supabase
        .from("user_contacts")
        .insert([{ user_id: userId, phone_number: normalizedPhone }]);
    }
  } catch (err) {
    console.error("Non-blocking user_contacts sync error:", err);
  }
};

const findLocalProfileByIdentifier = (rawIdentifier: string): LocalProfile | undefined => {
  const cleanId = rawIdentifier.trim();
  if (!cleanId) return undefined;
  const phoneVariants = getPhoneVariants(cleanId);
  const lowerEmail = cleanId.toLowerCase();
  return localProfiles.find((p) => {
    if (phoneVariants.length > 0 && phoneVariants.includes(p.phone)) return true;
    if (p.email && p.email.toLowerCase() === lowerEmail) return true;
    return p.username === cleanId;
  });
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

const createApp = () => {
  const app = express();
  app.set("trust proxy", 1);

  app.use((req: Request, _res: Response, next: NextFunction) => {
    const rawMatched =
      (req.headers["x-matched-path"] as string) ||
      (req.headers["x-vercel-matched-path"] as string) ||
      (req.headers["x-forwarded-uri"] as string) ||
      (req.headers["x-original-uri"] as string);

    if (
      rawMatched &&
      rawMatched.startsWith("/api") &&
      (!req.url || req.url === "/api" || req.url === "/api/")
    ) {
      const origUrl = req.url || "";
      const qIdx = origUrl.indexOf("?");
      const query = qIdx !== -1 ? origUrl.substring(qIdx) : "";
      const matchedPath = rawMatched.split("?")[0];
      req.url =
        matchedPath +
        (query ||
          (rawMatched.includes("?")
            ? rawMatched.substring(rawMatched.indexOf("?"))
            : ""));
    }
    next();
  });

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        try {
          const parsed = new URL(origin);
          if (
            parsed.hostname === "localhost" ||
            parsed.hostname === "127.0.0.1" ||
            parsed.hostname.endsWith(".run.app") ||
            parsed.hostname.endsWith(".vercel.app") ||
            parsed.hostname.endsWith(".netlify.app")
          ) {
            return callback(null, true);
          }
          const customAllowed = (process.env.ALLOWED_ORIGIN || "")
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);
          if (customAllowed.includes(origin)) {
            return callback(null, true);
          }
        } catch {
          // Invalid origin URL
        }
        return callback(null, false);
      },
      credentials: true,
    }),
  );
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

  // Auth: Check if user exists (Phone, Email, or Username)
  app.post("/api/auth/check-user", async (req: Request, res: Response) => {
    try {
      const { phone, email, username, identifier } = req.body as {
        phone?: string;
        email?: string;
        username?: string;
        identifier?: string;
      };

      const rawId = (identifier || "").trim();
      const normalizedPhone = normalizeEthiopianPhone(phone);
      const cleanEmail = email && isValidEmail(email) ? email.trim().toLowerCase() : "";
      const cleanUsername = (username || "").trim();

      if (supabase) {
        if (rawId) {
          const found = await findSupabaseProfileByIdentifier(rawId);
          return res.status(200).json({ exists: Boolean(found) });
        }

        if (normalizedPhone) {
          const variants = getPhoneVariants(normalizedPhone);
          const { data: byPhone } = await supabase
            .from("profiles")
            .select("id")
            .in("phone", variants)
            .limit(1)
            .maybeSingle();
          if (byPhone) return res.status(200).json({ exists: true });
        }

        if (cleanEmail) {
          const { data: byEmail } = await supabase
            .from("profiles")
            .select("id")
            .eq("email", cleanEmail)
            .limit(1)
            .maybeSingle();
          if (byEmail) return res.status(200).json({ exists: true });
        }

        if (cleanUsername) {
          const { data: byUsername } = await supabase
            .from("profiles")
            .select("id")
            .eq("username", cleanUsername)
            .limit(1)
            .maybeSingle();
          if (byUsername) return res.status(200).json({ exists: true });
        }

        return res.status(200).json({ exists: false });
      }

      if (rawId) {
        return res.status(200).json({ exists: Boolean(findLocalProfileByIdentifier(rawId)) });
      }

      const phoneVariants = normalizedPhone ? getPhoneVariants(normalizedPhone) : [];
      const exists = localProfiles.some(
        (p) =>
          (phoneVariants.length > 0 && phoneVariants.includes(p.phone)) ||
          (cleanEmail && p.email?.toLowerCase() === cleanEmail) ||
          (cleanUsername && p.username === cleanUsername)
      );
      return res.status(200).json({ exists });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(500).json({ error: msg });
    }
  });

  // Auth: Login (Phone, Email, or Username + Password)
  app.post("/api/auth/login", async (req: Request, res: Response) => {
    try {
      const { identifier, password } = req.body as {
        identifier?: string;
        password?: string;
      };
      const cleanId = (identifier || "").trim();
      if (!cleanId || !password) {
        return res.status(400).json({ error: "Credentials required" });
      }

      if (supabase) {
        let data = await findSupabaseProfileByIdentifier(cleanId);
        const ownerDefaultPw = process.env.OWNER_DEFAULT_PASSWORD || "Oumer@12";
        if (!data && isAuthorizedAdminPhone(cleanId) && password === ownerDefaultPw) {
          const fiveDigitId = generateUniqueFiveDigitId();
          const { data: insertedOwner } = await supabase
            .from("profiles")
            .insert([
              {
                username: "Oumer",
                phone: "+251950842537",
                email: OWNER_EMAIL,
                password: hashUserPassword(password),
                balance: 25,
                bonus_balance: 0,
                telegram_id: fiveDigitId,
                referral_id: String(fiveDigitId),
                phone_verified: true,
                account_status: "active",
                is_admin: true,
              },
            ])
            .select("*")
            .maybeSingle();
          if (insertedOwner) {
            data = insertedOwner as Record<string, unknown>;
          }
        }

        const storedPassword = typeof data?.password === "string" ? data.password : "";

        if (!data || !verifyUserPassword(storedPassword, password)) {
          return res
            .status(401)
            .json({ error: "User not found or incorrect information" });
        }

        if (data.account_status === "suspended") {
          return res
            .status(403)
            .json({ error: "Account suspended. Please contact support." });
        }

        const { password: _pw, ...safeProfile } = data;
        void _pw;
        return res.status(200).json({
          profile: {
            ...safeProfile,
            is_admin: isAuthorizedAdminOrOwner(
              typeof safeProfile.email === "string" ? safeProfile.email : "",
              typeof safeProfile.phone === "string" ? safeProfile.phone : "",
            ),
          },
        });
      }

      const profile = findLocalProfileByIdentifier(cleanId);
      if (!profile || !verifyUserPassword(profile.password, password)) {
        return res
          .status(401)
          .json({ error: "User not found or incorrect information" });
      }
      if (profile.account_status === "suspended") {
        return res
          .status(403)
          .json({ error: "Account suspended. Please contact support." });
      }

      const { password: _pw, ...safeProfile } = profile;
      void _pw;
      return res.status(200).json({
        profile: {
          ...safeProfile,
          is_admin: isAuthorizedAdminOrOwner(safeProfile.email, safeProfile.phone),
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(500).json({ error: msg });
    }
  });

  // Auth: Register WITHOUT OTP (Phone or Email + Password; saves phone number cleanly for UI & DB)
  app.post("/api/auth/register", async (req: Request, res: Response) => {
    try {
      const { username, phone, email, password, referralCode } = req.body as {
        username?: string;
        phone?: string;
        email?: string;
        password?: string;
        referralCode?: string;
      };

      const rawPhone = (phone || "").trim();
      const rawEmail = (email || "").trim();
      const rawUsername = (username || "").trim();
      const cleanRef = (referralCode || "").trim();

      if (!password || password.length < 6) {
        return res.status(400).json({ error: "Password must be at least 6 characters" });
      }

      if (!rawPhone && !rawEmail) {
        return res
          .status(400)
          .json({ error: "Please provide a phone number or email address" });
      }

      let cleanPhone = "";
      if (rawPhone) {
        cleanPhone = normalizeEthiopianPhone(rawPhone);
        if (!cleanPhone) {
          return res.status(400).json({
            error: "Enter a valid Ethiopian phone number (e.g. 0912345678 or +251912345678)",
          });
        }
      }

      let cleanEmail = "";
      if (rawEmail) {
        if (!isValidEmail(rawEmail)) {
          return res.status(400).json({ error: "Enter a valid email address" });
        }
        cleanEmail = rawEmail.toLowerCase();
      }

      const passwordHash = hashUserPassword(password);

      if (supabase) {
        if (cleanPhone) {
          const variants = getPhoneVariants(cleanPhone);
          const { data: existingPhone } = await supabase
            .from("profiles")
            .select("id")
            .in("phone", variants)
            .limit(1)
            .maybeSingle();
          if (existingPhone) {
            return res.status(409).json({ error: "Phone number is already registered" });
          }
        }

        if (cleanEmail) {
          const { data: existingEmail } = await supabase
            .from("profiles")
            .select("id")
            .eq("email", cleanEmail)
            .limit(1)
            .maybeSingle();
          if (existingEmail) {
            return res.status(409).json({ error: "Email address is already registered" });
          }
        }

        if (rawUsername) {
          const { data: existingUsername } = await supabase
            .from("profiles")
            .select("id")
            .eq("username", rawUsername)
            .limit(1)
            .maybeSingle();
          if (existingUsername) {
            return res.status(409).json({ error: "Username is already taken" });
          }
        }

        let fiveDigitId = generateUniqueFiveDigitId();
        for (let i = 0; i < 10; i++) {
          const { data: collision } = await supabase
            .from("profiles")
            .select("telegram_id")
            .eq("telegram_id", fiveDigitId)
            .maybeSingle();
          if (!collision) break;
          fiveDigitId = generateUniqueFiveDigitId();
        }

        let cleanUsername = rawUsername;
        if (!cleanUsername) {
          const emailPrefix = cleanEmail
            ? cleanEmail
                .split("@")[0]
                .replace(/[^a-zA-Z0-9_]/g, "")
                .slice(0, 14)
            : "";
          const baseCandidate =
            emailPrefix.length >= 3 ? emailPrefix : `Player_${fiveDigitId}`;
          cleanUsername = baseCandidate;

          const { data: nameCollision } = await supabase
            .from("profiles")
            .select("id")
            .eq("username", cleanUsername)
            .limit(1)
            .maybeSingle();

          if (nameCollision) {
            cleanUsername = `${baseCandidate}_${fiveDigitId}`;
          }
        }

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
              username: cleanUsername,
              phone: cleanPhone || null,
              email: cleanEmail || null,
              password: passwordHash,
              balance: 25,
              bonus_balance: validReferrerId ? 15 : 0,
              telegram_id: fiveDigitId,
              referral_id: String(fiveDigitId),
              referrer_id: validReferrerId,
              phone_verified: false,
              account_status: "active",
              is_admin: isAuthorizedAdminOrOwner(cleanEmail, cleanPhone),
            },
          ])
          .select("*")
          .single();

        if (insertError) throw insertError;

        if (cleanPhone) {
          await syncUserContactPhone(fiveDigitId, cleanPhone);
        }

        if (validReferrerId) {
          await supabase.rpc("add_bonus_to_referrer", {
            r_id: validReferrerId,
            amount: 15,
          });
        }

        const { password: _pw, ...safeProfile } = data as Record<string, unknown>;
        void _pw;
        return res.status(200).json({
          profile: {
            ...safeProfile,
            referral_id: String(fiveDigitId),
            is_admin: isAuthorizedAdminOrOwner(cleanEmail, cleanPhone),
          },
          inviteApplied: Boolean(validReferrerId),
        });
      }

      if (cleanPhone) {
        const variants = getPhoneVariants(cleanPhone);
        if (localProfiles.some((p) => variants.includes(p.phone))) {
          return res.status(409).json({ error: "Phone number is already registered" });
        }
      }
      if (cleanEmail) {
        if (localProfiles.some((p) => p.email?.toLowerCase() === cleanEmail)) {
          return res.status(409).json({ error: "Email address is already registered" });
        }
      }
      if (rawUsername && localProfiles.some((p) => p.username === rawUsername)) {
        return res.status(409).json({ error: "Username is already taken" });
      }

      const fiveDigitId = generateUniqueFiveDigitId();
      let cleanUsername = rawUsername;
      if (!cleanUsername) {
        const emailPrefix = cleanEmail
          ? cleanEmail
              .split("@")[0]
              .replace(/[^a-zA-Z0-9_]/g, "")
              .slice(0, 14)
          : "";
        const baseCandidate =
          emailPrefix.length >= 3 ? emailPrefix : `Player_${fiveDigitId}`;
        cleanUsername = localProfiles.some((p) => p.username === baseCandidate)
          ? `${baseCandidate}_${fiveDigitId}`
          : baseCandidate;
      }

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
          metadata: { invitedUsername: cleanUsername, invitedId: String(fiveDigitId) },
          created_at: new Date().toISOString(),
        });
      }

      const newProfile: LocalProfile = {
        id: `local-${Date.now()}`,
        telegram_id: fiveDigitId,
        referral_id: String(fiveDigitId),
        username: cleanUsername,
        phone: cleanPhone,
        email: cleanEmail || undefined,
        password: passwordHash,
        balance: 25,
        bonus_balance: referrer ? 15 : 0,
        games_played: 0,
        games_won: 0,
        games_won_after_deposit: 0,
        has_deposited: false,
        referrals_count: 0,
        referrer_id: referrer?.telegram_id,
        account_status: "active",
        phone_verified: false,
        is_admin: isAuthorizedAdminOrOwner(cleanEmail, cleanPhone),
        created_at: new Date().toISOString(),
      };
      localProfiles.push(newProfile);

      const { password: _pw, ...safeProfile } = newProfile;
      void _pw;
      return res.status(200).json({
        profile: {
          ...safeProfile,
          is_admin: isAuthorizedAdminOrOwner(safeProfile.email, safeProfile.phone),
        },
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
      const cleanId = (identifier || "").trim();
      if (!cleanId || !password || password.length < 6) {
        return res
          .status(400)
          .json({ error: "Identifier and password (6+ chars) are required" });
      }

      const passwordHash = hashUserPassword(password);

      if (supabase) {
        const existing = await findSupabaseProfileByIdentifier(cleanId);
        if (!existing?.id) {
          return res.status(404).json({ error: "User not found" });
        }

        const { error } = await supabase
          .from("profiles")
          .update({ password: passwordHash, updated_at: new Date().toISOString() })
          .eq("id", existing.id);

        if (error) throw error;
        return res.status(200).json({ success: true });
      }

      const profile = findLocalProfileByIdentifier(cleanId);
      if (!profile) {
        return res.status(404).json({ error: "User not found" });
      }
      profile.password = passwordHash;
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
  app.post("/api/game/join", async (req: Request, res: Response) => {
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
    const isAdminWinner = await isUserAuthorizedAdminWinner(numericUserId);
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
        isAdminWinner: Boolean(existing?.isAdminWinner || isAdminWinner),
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
    const maxDrawCount = mode === "mini" ? round.miniMaxDrawCount : round.classicMaxDrawCount;
    const effectiveLimit = Math.min(drawOrder.length, maxDrawCount);
    const elapsedMs = Math.max(0, Date.now() - round.startedAt);
    const count = Math.min(effectiveLimit, Math.floor(elapsedMs / intervalMs) + 1);

    if (count >= effectiveLimit && round.status === "playing" && !round.winner) {
      round.status = "finished";
      round.winnerId = 0;
      round.winner = "HOUSE (NO WINNER)";
      round.winningCardIds = [];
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
      const isAdminWinner = await isUserAuthorizedAdminWinner(numericUserId);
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
        isAdminWinner: Boolean(existingPlayer?.isAdminWinner || isAdminWinner),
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
        paymentProvider,
        method,
        externalRef,
        refId,
        accountNumber,
        accountHolder,
        status,
      } = req.body as {
        userId: number;
        amount: number;
        type: string;
        recipientUsername?: string;
        recipientIdentifier?: string;
        paymentProvider?: string;
        method?: string;
        externalRef?: string;
        refId?: string;
        accountNumber?: string;
        accountHolder?: string;
        status?: string;
      };

      const numericUserId = Number(userId);
      const numericAmount = Number(amount);
      if (!numericUserId || Number.isNaN(numericUserId)) {
        return res.status(400).json({ error: "Valid userId is required" });
      }

      const lookupInput = (recipientIdentifier || recipientUsername || "").trim();
      const rawProvider = (paymentProvider || method || "").trim().toLowerCase();
      const normalizedProvider =
        rawProvider === "cbe" || rawProvider === "cbe_birr" || rawProvider === "cbe birr"
          ? "CBE Birr"
          : rawProvider === "telebirr"
            ? "Telebirr"
            : (paymentProvider || method || "").trim() || null;
      const cleanRef = (externalRef || refId || "").trim() || null;
      const cleanAccountNumber = (accountNumber || "").trim() || null;
      const cleanAccountHolder = (accountHolder || "").trim() || null;

      if (type === "transfer") {
        if (!lookupInput) {
          return res.status(400).json({
            error: "Recipient username or verified phone number is required",
          });
        }
        if (!numericAmount || numericAmount < 100) {
          return res.status(400).json({ error: "Minimum transfer is 100 ETB" });
        }

        const recipient = await resolveRecipient(lookupInput);
        if (!recipient) {
          return res.status(404).json({
            error: "Recipient not found or does not have a verified/registered phone number",
          });
        }

        if (recipient.telegram_id === numericUserId) {
          return res.status(400).json({ error: "Cannot transfer balance to yourself" });
        }

        const fee = Number((numericAmount * 0.05).toFixed(2));
        const totalDeduction = Number((numericAmount + fee).toFixed(2));

        if (supabase) {
          const { data: senderProfile } = await supabase
            .from("profiles")
            .select("balance, phone")
            .eq("telegram_id", numericUserId)
            .maybeSingle();

          if (!senderProfile || Number(senderProfile.balance) < totalDeduction) {
            return res.status(400).json({ error: "Insufficient balance for transfer + 5% fee" });
          }

          const nowIso = new Date().toISOString();
          const newSenderBalance = Number((Number(senderProfile.balance) - totalDeduction).toFixed(2));

          // Hold funds from sender until admin approves transfer; do NOT credit recipient yet
          const { error: debitErr } = await supabase
            .from("profiles")
            .update({ balance: newSenderBalance, updated_at: nowIso })
            .eq("telegram_id", numericUserId);
          if (debitErr) throw debitErr;

          const { data: txRow, error: txErr } = await supabase
            .from("transactions")
            .insert([
              {
                user_id: numericUserId,
                phone: senderProfile.phone || null,
                amount: numericAmount,
                type: "transfer",
                status: "pending",
                payment_provider: "Platform Wallet",
                metadata: {
                  recipientId: recipient.telegram_id,
                  recipientUsername: recipient.username,
                  recipientPhone: maskPhone(recipient.phone),
                  fee,
                  totalDeduction,
                },
              },
            ])
            .select("*")
            .single();
          if (txErr) throw txErr;

          return res.status(200).json({
            success: true,
            status: "pending",
            balance: newSenderBalance,
            recipientUsername: recipient.username,
            recipientPhone: maskPhone(recipient.phone),
            transaction: txRow,
          });
        } else {
          const sender = localProfiles.find((p) => p.telegram_id === numericUserId);
          if (!sender) {
            return res.status(404).json({ error: "Sender profile not found" });
          }
          if (sender.balance < totalDeduction) {
            return res.status(400).json({ error: "Insufficient balance for transfer + 5% fee" });
          }
          // Hold funds from sender until admin approves transfer; do NOT credit recipient yet
          sender.balance = Number((sender.balance - totalDeduction).toFixed(2));

          const newTx: Record<string, unknown> = {
            id: `tx-${Date.now()}`,
            user_id: numericUserId,
            amount: numericAmount,
            type,
            status: "pending",
            payment_provider: "Platform Wallet",
            recipient_username: recipient.username,
            metadata: {
              recipientId: recipient.telegram_id,
              recipientUsername: recipient.username,
              recipientPhone: maskPhone(recipient.phone),
              fee,
              totalDeduction,
            },
            created_at: new Date().toISOString(),
          };
          localTransactions.unshift(newTx);

          return res.status(200).json({
            success: true,
            status: "pending",
            balance: sender.balance,
            recipientUsername: recipient.username,
            recipientPhone: maskPhone(recipient.phone),
            transaction: newTx,
          });
        }
      }

      if (type === "withdraw") {
        await hydrateWithdrawalSchedule();
        const withdrawWindow = getWithdrawalWindowInfo();
        if (!withdrawWindow.isOpen) {
          return res.status(403).json({
            error:
              withdrawWindow.mode === "closed"
                ? "Withdrawals are currently closed by administration."
                : `Withdrawal close ${withdrawWindow.closedStartLabel} to ${withdrawWindow.closedEndLabel} (EAT). Withdrawal Closed. (Open ${withdrawWindow.startLabel} to ${withdrawWindow.endLabel} EAT; current time: ${withdrawWindow.currentTimeLabel}).`,
          });
        }
        if (!numericAmount || numericAmount < APP_CONFIG.WALLET.MIN_WITHDRAWAL_ETB) {
          return res.status(400).json({
            error: `Minimum withdrawal is ${APP_CONFIG.WALLET.MIN_WITHDRAWAL_ETB} ETB`,
          });
        }

        const withdrawStatus = "pending";
        const withdrawMeta: Record<string, unknown> = {
          ...(lookupInput ? { recipientUsername: lookupInput } : {}),
          ...(normalizedProvider ? { bank: normalizedProvider, method: rawProvider || normalizedProvider } : {}),
          ...(cleanAccountNumber ? { accountNumber: cleanAccountNumber } : {}),
          ...(cleanAccountHolder ? { accountHolder: cleanAccountHolder } : {}),
        };

        if (supabase) {
          const { data: userProfile } = await supabase
            .from("profiles")
            .select("balance, phone, has_deposited, games_won_after_deposit")
            .eq("telegram_id", numericUserId)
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
          if (Number(userProfile.balance) < numericAmount) {
            return res.status(400).json({ error: "Insufficient balance" });
          }

          const newBalance = Number((Number(userProfile.balance) - numericAmount).toFixed(2));
          const { error: debitErr } = await supabase
            .from("profiles")
            .update({ balance: newBalance, updated_at: new Date().toISOString() })
            .eq("telegram_id", numericUserId);
          if (debitErr) throw debitErr;

          const { data: txRow, error } = await supabase
            .from("transactions")
            .insert([
              {
                user_id: numericUserId,
                phone: cleanAccountNumber || userProfile.phone || null,
                amount: numericAmount,
                type: "withdrawal",
                status: withdrawStatus,
                payment_provider: normalizedProvider || "Telebirr",
                external_ref: cleanRef,
                metadata: withdrawMeta,
              },
            ])
            .select("*")
            .single();
          if (error) throw error;
          return res.status(200).json({ success: true, balance: newBalance, transaction: txRow });
        }

        const prof = findLocalProfile(numericUserId);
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
        if (prof.balance < numericAmount) {
          return res.status(400).json({ error: "Insufficient balance" });
        }

        prof.balance = Number((prof.balance - numericAmount).toFixed(2));
        const newTx: Record<string, unknown> = {
          id: `tx-${Date.now()}`,
          user_id: prof.telegram_id,
          amount: numericAmount,
          type: "withdrawal",
          status: withdrawStatus,
          payment_provider: normalizedProvider || "Telebirr",
          external_ref: cleanRef || undefined,
          metadata: withdrawMeta,
          created_at: new Date().toISOString(),
        };
        localTransactions.unshift(newTx);
        return res.status(200).json({ success: true, balance: prof.balance, transaction: newTx });
      }

      if (type === "deposit") {
        if (!numericAmount || numericAmount < 30) {
          return res.status(400).json({ error: "Minimum deposit is 30 ETB" });
        }

        const depositStatus = "pending";
        const depositMeta: Record<string, unknown> = {
          ...(lookupInput ? { recipientUsername: lookupInput } : {}),
          ...(normalizedProvider ? { provider: normalizedProvider, method: rawProvider || normalizedProvider } : {}),
          ...(cleanRef ? { refId: cleanRef } : {}),
        };

        if (supabase) {
          const { data: userProfile } = await supabase
            .from("profiles")
            .select("phone")
            .eq("telegram_id", numericUserId)
            .maybeSingle();

          const { data: txRow, error } = await supabase
            .from("transactions")
            .insert([
              {
                user_id: numericUserId,
                phone: userProfile?.phone || null,
                amount: numericAmount,
                type: "deposit",
                status: depositStatus,
                payment_provider: normalizedProvider || "Telebirr",
                external_ref: cleanRef,
                metadata: depositMeta,
              },
            ])
            .select("*")
            .single();
          if (error) throw error;
          return res.status(200).json({
            success: true,
            status: "pending",
            credited: false,
            transaction: txRow,
          });
        }

        const prof = findLocalProfile(numericUserId);
        const newTx: Record<string, unknown> = {
          id: `tx-${Date.now()}`,
          user_id: prof?.telegram_id ?? numericUserId,
          amount: numericAmount,
          type: "deposit",
          status: depositStatus,
          payment_provider: normalizedProvider || "Telebirr",
          external_ref: cleanRef || undefined,
          metadata: depositMeta,
          created_at: new Date().toISOString(),
        };
        localTransactions.unshift(newTx);
        return res.status(200).json({
          success: true,
          status: "pending",
          credited: false,
          has_deposited: prof?.has_deposited ?? false,
          balance: prof?.balance,
          transaction: newTx,
        });
      }

      if (supabase) {
        const { data: txRow, error } = await supabase
          .from("transactions")
          .insert([
            {
              user_id: numericUserId,
              amount: numericAmount,
              type,
              status: status || "completed",
              payment_provider: normalizedProvider,
              external_ref: cleanRef,
              metadata: lookupInput ? { recipientUsername: lookupInput } : {},
            },
          ])
          .select("*")
          .single();
        if (error) throw error;
        return res.status(200).json({ success: true, transaction: txRow });
      } else {
        const newTx: Record<string, unknown> = {
          id: `tx-${Date.now()}`,
          user_id: numericUserId,
          amount: numericAmount,
          type,
          status: status || "completed",
          payment_provider: normalizedProvider || undefined,
          external_ref: cleanRef || undefined,
          recipient_username: lookupInput || undefined,
          created_at: new Date().toISOString(),
        };
        localTransactions.unshift(newTx);
        return res.status(200).json({ success: true, transaction: newTx });
      }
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

      const winnerIsAdmin = await isUserAuthorizedAdminWinner(winnerId);
      if (!winnerIsAdmin) {
        return res.status(403).json({
          error: "Only authorized admin card can win bingo",
          winner: "HOUSE (NO WINNER)",
          winningCardIds: [],
        });
      }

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
      const numericPrize = Number(prizeAmount) || 0;
      if (winnerProfile) {
        winnerProfile.balance = Number(
          (winnerProfile.balance + numericPrize).toFixed(2)
        );
        winnerProfile.games_won += 1;
        if (winnerProfile.has_deposited) {
          winnerProfile.games_won_after_deposit += 1;
        }
      }

      if (supabase) {
        const { data: existingProf } = await supabase
          .from("profiles")
          .select("balance, games_won, games_won_after_deposit, has_deposited, phone")
          .eq("telegram_id", Number(winnerId))
          .maybeSingle();

        if (existingProf) {
          const nextBal = Number((Number(existingProf.balance || 0) + numericPrize).toFixed(2));
          const nextWins = Number(existingProf.games_won || 0) + 1;
          const nextWinsAfterDep = existingProf.has_deposited
            ? Number(existingProf.games_won_after_deposit || 0) + 1
            : Number(existingProf.games_won_after_deposit || 0);

          await supabase
            .from("profiles")
            .update({
              balance: nextBal,
              games_won: nextWins,
              games_won_after_deposit: nextWinsAfterDep,
              updated_at: new Date().toISOString(),
            })
            .eq("telegram_id", Number(winnerId));

          await supabase.from("transactions").insert([
            {
              user_id: Number(winnerId),
              phone: existingProf.phone || null,
              amount: numericPrize,
              type: "game_reward",
              status: "completed",
              payment_provider: "Game Prize",
              metadata: { roundNumber: activeRound?.roundNumber || roundNumber, cardId, mode },
            },
          ]);
        }

        const { error } = await supabase.from("game_history").insert([
          {
            winner_id: winnerId,
            prize_amount: numericPrize,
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
          prize_amount: numericPrize,
          card_id: Number(cardId) || 1,
          mode: mode === "mini" ? "mini" : "classic",
          called_numbers: Array.isArray(calledNumbers) ? calledNumbers : [],
          win_numbers: Array.isArray(winNumbers) ? winNumbers : [],
          player_count: activeRound?.players.length || Number(itemCount) || 2,
          created_at: new Date().toISOString(),
        });
        localTransactions.unshift({
          id: `tx-win-${Date.now()}`,
          user_id: Number(winnerId),
          amount: numericPrize,
          type: "game_reward",
          status: "completed",
          payment_provider: "Game Prize",
          metadata: { cardId, mode },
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

  // Real-time Leaderboard & Recent Winner History
  app.get("/api/leaderboard", async (_req: Request, res: Response) => {
    try {
      const now = Date.now();
      const dayAgo = now - 24 * 60 * 60 * 1000;
      const weekAgo = now - 7 * 24 * 60 * 60 * 1000;

      if (supabase) {
        const [{ data: profilesData, error: profErr }, { data: gamesData, error: gamesErr }] =
          await Promise.all([
            supabase
              .from("profiles")
              .select("telegram_id, username, balance, bonus_balance, games_played, games_won")
              .order("balance", { ascending: false })
              .limit(50),
            supabase
              .from("game_history")
              .select("id, winner_id, prize_amount, card_id, mode, player_count, created_at")
              .order("created_at", { ascending: false })
              .limit(50),
          ]);

        if (profErr) throw profErr;
        if (gamesErr) throw gamesErr;

        const profileList = profilesData || [];
        const gameList = gamesData || [];
        const nameMap = new Map<number, string>();
        profileList.forEach((p) => {
          nameMap.set(Number(p.telegram_id), p.username || `Player_${p.telegram_id}`);
        });

        const winStats = new Map<
          number,
          { dailyWinnings: number; weeklyWinnings: number; dailyWins: number; weeklyWins: number }
        >();
        for (const g of gameList) {
          const wId = Number(g.winner_id);
          const createdMs = new Date(g.created_at).getTime();
          const prize = Number(g.prize_amount) || 0;
          const entry = winStats.get(wId) || {
            dailyWinnings: 0,
            weeklyWinnings: 0,
            dailyWins: 0,
            weeklyWins: 0,
          };
          if (createdMs >= weekAgo) {
            entry.weeklyWinnings += prize;
            entry.weeklyWins += 1;
          }
          if (createdMs >= dayAgo) {
            entry.dailyWinnings += prize;
            entry.dailyWins += 1;
          }
          winStats.set(wId, entry);
        }

        const players = profileList.map((p) => {
          const tid = Number(p.telegram_id);
          const stats = winStats.get(tid) || {
            dailyWinnings: 0,
            weeklyWinnings: 0,
            dailyWins: 0,
            weeklyWins: 0,
          };
          return {
            telegram_id: tid,
            username: p.username || `Player_${tid}`,
            balance: Number(p.balance) || 0,
            games_played: Number(p.games_played) || 0,
            games_won: Number(p.games_won) || 0,
            dailyWinnings: stats.dailyWinnings,
            weeklyWinnings: stats.weeklyWinnings,
            dailyWins: stats.dailyWins,
            weeklyWins: stats.weeklyWins,
          };
        });

        const recentHistory = gameList.slice(0, 15).map((g) => ({
          id: String(g.id),
          winner_id: Number(g.winner_id),
          winner_username: nameMap.get(Number(g.winner_id)) || `Player_${g.winner_id}`,
          prize_amount: Number(g.prize_amount) || 0,
          card_id: Number(g.card_id) || 0,
          mode: (g.mode === "mini" ? "mini" : "classic") as "classic" | "mini",
          player_count: Number(g.player_count) || 2,
          created_at: g.created_at,
        }));

        return res.status(200).json({
          players,
          recentHistory,
          syncedAt: new Date().toISOString(),
        });
      }

      const nameMap = new Map<number, string>();
      localProfiles.forEach((p) => {
        nameMap.set(Number(p.telegram_id), p.username || `Player_${p.telegram_id}`);
      });

      const winStats = new Map<
        number,
        { dailyWinnings: number; weeklyWinnings: number; dailyWins: number; weeklyWins: number }
      >();
      for (const g of localGames) {
        const wId = Number(g.winner_id);
        const createdMs = new Date(g.created_at).getTime();
        const prize = Number(g.prize_amount) || 0;
        const entry = winStats.get(wId) || {
          dailyWinnings: 0,
          weeklyWinnings: 0,
          dailyWins: 0,
          weeklyWins: 0,
        };
        if (createdMs >= weekAgo) {
          entry.weeklyWinnings += prize;
          entry.weeklyWins += 1;
        }
        if (createdMs >= dayAgo) {
          entry.dailyWinnings += prize;
          entry.dailyWins += 1;
        }
        winStats.set(wId, entry);
      }

      const players = localProfiles.map((p) => {
        const tid = Number(p.telegram_id);
        const stats = winStats.get(tid) || {
          dailyWinnings: 0,
          weeklyWinnings: 0,
          dailyWins: 0,
          weeklyWins: 0,
        };
        return {
          telegram_id: tid,
          username: p.username || `Player_${tid}`,
          balance: Number(p.balance) || 0,
          games_played: Number(p.games_played) || 0,
          games_won: Number(p.games_won) || 0,
          dailyWinnings: stats.dailyWinnings,
          weeklyWinnings: stats.weeklyWinnings,
          dailyWins: stats.dailyWins,
          weeklyWins: stats.weeklyWins,
        };
      });

      const recentHistory = localGames.slice(0, 15).map((g) => ({
        id: String(g.id),
        winner_id: Number(g.winner_id),
        winner_username: nameMap.get(Number(g.winner_id)) || `Player_${g.winner_id}`,
        prize_amount: Number(g.prize_amount) || 0,
        card_id: Number(g.card_id) || 0,
        mode: g.mode,
        player_count: Number(g.player_count) || 2,
        created_at: g.created_at,
      }));

      return res.status(200).json({
        players,
        recentHistory,
        syncedAt: new Date().toISOString(),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(500).json({ error: msg });
    }
  });

  // Update Profile (saves normalized phone to profiles, users & user_contacts)
  app.post("/api/profile/update", async (req: Request, res: Response) => {
    try {
      const { userId, username, phone } = req.body as {
        userId?: number | string;
        username?: string;
        phone?: string;
      };

      const numericUserId = Number(userId);
      const cleanUsername = (username || "").trim();
      const rawPhone = (phone || "").trim();

      if (!numericUserId || Number.isNaN(numericUserId)) {
        return res.status(400).json({ error: "Valid userId is required" });
      }
      if (!cleanUsername) {
        return res.status(400).json({ error: "Username is required" });
      }

      let normalizedPhone: string | null = null;
      if (rawPhone) {
        normalizedPhone = normalizeEthiopianPhone(rawPhone);
        if (!normalizedPhone) {
          return res.status(400).json({
            error: "Enter a valid Ethiopian phone number (e.g. 0912345678 or +251912345678)",
          });
        }
      }

      if (supabase) {
        const { data: usernameTaken } = await supabase
          .from("profiles")
          .select("id")
          .eq("username", cleanUsername)
          .neq("telegram_id", numericUserId)
          .limit(1)
          .maybeSingle();

        if (usernameTaken) {
          return res.status(409).json({ error: "Username is already taken" });
        }

        if (normalizedPhone) {
          const variants = getPhoneVariants(normalizedPhone);
          const { data: phoneTaken } = await supabase
            .from("profiles")
            .select("id")
            .in("phone", variants)
            .neq("telegram_id", numericUserId)
            .limit(1)
            .maybeSingle();

          if (phoneTaken) {
            return res
              .status(409)
              .json({ error: "Phone number is already linked to another account" });
          }
        }

        const { data: updatedProfile, error } = await supabase
          .from("profiles")
          .update({
            username: cleanUsername,
            phone: normalizedPhone,
            updated_at: new Date().toISOString(),
          })
          .eq("telegram_id", numericUserId)
          .select("*")
          .maybeSingle();

        if (error) throw error;
        if (!updatedProfile) {
          return res.status(404).json({ error: "User profile not found" });
        }

        await supabase
          .from("users")
          .update({ username: cleanUsername, phone: normalizedPhone })
          .eq("telegram_id", numericUserId);

        if (normalizedPhone) {
          await syncUserContactPhone(numericUserId, normalizedPhone);
        }

        const { password: _pw, ...safeProfile } = updatedProfile as Record<string, unknown>;
        void _pw;
        return res.status(200).json({ success: true, profile: safeProfile });
      }

      const prof = localProfiles.find((p) => p.telegram_id === numericUserId);
      if (!prof) {
        return res.status(404).json({ error: "User profile not found" });
      }

      if (
        localProfiles.some(
          (p) => p.telegram_id !== numericUserId && p.username === cleanUsername
        )
      ) {
        return res.status(409).json({ error: "Username is already taken" });
      }
      if (normalizedPhone) {
        const variants = getPhoneVariants(normalizedPhone);
        if (
          localProfiles.some(
            (p) => p.telegram_id !== numericUserId && variants.includes(p.phone)
          )
        ) {
          return res
            .status(409)
            .json({ error: "Phone number is already linked to another account" });
        }
      }

      prof.username = cleanUsername;
      prof.phone = normalizedPhone || "";
      const { password: _pw, ...safeProfile } = prof;
      void _pw;
      return res.status(200).json({ success: true, profile: safeProfile });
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

      await hydrateWithdrawalSchedule();
      const activeWindow = getWithdrawalWindowInfo();
      const withdrawalStatusNote =
        activeWindow.mode === "closed"
          ? `Withdrawals are currently CLOSED by administration (scheduled open: ${activeWindow.startLabel} to ${activeWindow.endLabel} EAT).`
          : `Daily withdrawal hours: Open ${activeWindow.startLabel} to ${activeWindow.endLabel} EAT, Closed ${activeWindow.closedStartLabel} to ${activeWindow.closedEndLabel} EAT.`;

      const systemInstruction = `You are the official Customer Support AI Assistant for ETHIOLOTTORY BINGO, an Ethiopian Bingo gaming web application.
${langDirective}

Authoritative Platform Knowledge (always give exact, truthful details):
1. Supported Payment Providers: ONLY Telebirr (USSD *127# or Telebirr Super App) and CBE Birr (USSD *847# or CBE Birr App). Kacha, E-Birr, and M-Pesa are NOT supported.
2. Official Deposit / Payout Phone Number: 0950842537.
3. Deposit Rules: Minimum deposit is 30 ETB. After sending via Telebirr or CBE Birr to 0950842537, submit the amount and Transaction Ref ID in Wallet -> Deposit. If delayed, upload receipt screenshot in Payment Proof.
4. Withdrawal Rules: Minimum withdrawal is 100 ETB. ${withdrawalStatusNote} Withdrawals are sent to the player's registered verified phone number via Telebirr or CBE Birr.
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
   - Telegram: @ethiolottorybingo (https://t.me/ethiolottorybingo)
   - Telegram Channel: @ethiolottory_bingo (https://t.me/ethiolottory_bingo)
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

  const SCHEDULE_FILE = path.join(os.tmpdir(), "ethiolottory-withdrawal-schedule.json");
  let lastScheduleHydrateMs = 0;

  const hydrateWithdrawalSchedule = async (force = false) => {
    const nowMs = Date.now();
    if (!force && nowMs - lastScheduleHydrateMs < 10_000) return;
    lastScheduleHydrateMs = nowMs;

    try {
      if (supabase) {
        const { data } = await supabase
          .from("admin_audit_logs")
          .select("details, created_at, actor_email")
          .eq("action", "settings.withdrawal_schedule")
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (data?.details && typeof data.details === "object") {
          const d = data.details as Record<string, unknown>;
          setWithdrawalScheduleConfig({
            mode: d.mode === "closed" ? "closed" : "scheduled",
            startHour: typeof d.startHour === "number" ? d.startHour : undefined,
            startMinute: typeof d.startMinute === "number" ? d.startMinute : undefined,
            endHour: typeof d.endHour === "number" ? d.endHour : undefined,
            endMinute: typeof d.endMinute === "number" ? d.endMinute : undefined,
            timezone: typeof d.timezone === "string" ? d.timezone : undefined,
            updatedAt: data.created_at || undefined,
            updatedBy: data.actor_email || undefined,
          });
          return;
        }
      } else if (fs.existsSync(SCHEDULE_FILE)) {
        const raw = fs.readFileSync(SCHEDULE_FILE, "utf8");
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        setWithdrawalScheduleConfig({
          mode: parsed.mode === "closed" ? "closed" : "scheduled",
          startHour: typeof parsed.startHour === "number" ? parsed.startHour : undefined,
          startMinute: typeof parsed.startMinute === "number" ? parsed.startMinute : undefined,
          endHour: typeof parsed.endHour === "number" ? parsed.endHour : undefined,
          endMinute: typeof parsed.endMinute === "number" ? parsed.endMinute : undefined,
          timezone: typeof parsed.timezone === "string" ? parsed.timezone : undefined,
          updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : undefined,
          updatedBy: typeof parsed.updatedBy === "string" ? parsed.updatedBy : undefined,
        });
      }
    } catch {
      // Non-fatal fallback to active memory/config defaults
    }
  };

  // Authoritative Withdrawal Window Status
  app.get("/api/wallet/withdrawal-window", async (_req: Request, res: Response) => {
    await hydrateWithdrawalSchedule();
    return res.status(200).json({
      withdrawalWindow: getWithdrawalWindowInfo(),
      serverTime: new Date().toISOString(),
    });
  });

  // Authoritative Player State, Transactions & Payment Proofs Sync (uses service-role Supabase or local fallback)
  app.get("/api/player/sync/:userId", async (req: Request, res: Response) => {
    try {
      await hydrateWithdrawalSchedule();
      const numericUserId = Number(req.params.userId);
      if (!numericUserId || Number.isNaN(numericUserId) || numericUserId <= 0) {
        return res.status(400).json({ error: "Valid userId is required" });
      }

      if (supabase) {
        const [profileRes, txRes, proofsRes] = await Promise.all([
          supabase
            .from("profiles")
            .select(
              "id, telegram_id, referral_id, username, profile_picture_url, phone, email, balance, bonus_balance, games_played, games_won, games_won_after_deposit, has_deposited, referrals_count, referrer_id, account_status, phone_verified, is_admin, created_at, updated_at",
            )
            .eq("telegram_id", numericUserId)
            .maybeSingle(),
          supabase
            .from("transactions")
            .select(
              "id, user_id, phone, amount, type, status, payment_provider, external_ref, reconciled_by, reconciled_at, reconciliation_note, metadata, created_at",
            )
            .eq("user_id", numericUserId)
            .order("created_at", { ascending: false })
            .limit(50),
          supabase
            .from("payment_proofs")
            .select(
              "id, user_id, username, provider, ref_id, amount, notes, receipt_filename, status, reviewed_by, reviewed_at, created_at",
            )
            .eq("user_id", numericUserId)
            .order("created_at", { ascending: false })
            .limit(30),
        ]);

        if (profileRes.error) throw profileRes.error;
        if (!profileRes.data) {
          return res.status(404).json({ error: "Player profile not found" });
        }
        if (txRes.error) throw txRes.error;
        if (proofsRes.error) throw proofsRes.error;

        const p = profileRes.data;
        const safeProfile = {
          id: String(p.id),
          telegram_id: Number(p.telegram_id),
          referral_id: String(p.referral_id || p.telegram_id),
          username: p.username || `Player_${p.telegram_id}`,
          profile_picture_url: p.profile_picture_url || undefined,
          phone: p.phone || "",
          email: p.email || undefined,
          balance: Number(p.balance) || 0,
          bonus_balance: Number(p.bonus_balance) || 0,
          games_played: Number(p.games_played) || 0,
          games_won: Number(p.games_won) || 0,
          games_won_after_deposit: Number(p.games_won_after_deposit) || 0,
          has_deposited: Boolean(p.has_deposited),
          referrals_count: Number(p.referrals_count) || 0,
          referrer_id: p.referrer_id ? Number(p.referrer_id) : undefined,
          account_status:
            (p.account_status as "active" | "suspended" | "flagged") || "active",
          phone_verified: Boolean(p.phone_verified),
          is_admin: isAuthorizedAdminOrOwner(p.email, p.phone),
          created_at: p.created_at,
          updated_at: p.updated_at,
        };

        const isPlayerFacingTx = (tx: Record<string, unknown>): boolean => {
          const meta = ((tx.metadata || {}) as Record<string, unknown>);
          if (meta.adminAdjusted || meta.internalOnly) return false;
          const prov = String(tx.payment_provider || meta.provider || meta.method || meta.bank || "").toLowerCase();
          if (prov.includes("admin")) return false;
          const tType = String(tx.type || "").toLowerCase();
          if (tType === "admin_adjustment" || tType.includes("admin")) return false;
          const reason = String(meta.reason || tx.reconciliation_note || "").toLowerCase();
          if (reason.includes("admin adjustment") || reason.includes("admin manual") || reason.includes("admin bonus")) {
            return false;
          }
          const allowed = new Set(["deposit", "withdraw", "withdrawal", "transfer", "bonus", "referral_bonus", "game_reward"]);
          return allowed.has(tType);
        };

        const transactions = (txRes.data || [])
          .filter(isPlayerFacingTx)
          .map((tx) => {
            const meta = (tx.metadata || {}) as Record<string, unknown>;
            return {
              id: String(tx.id),
              type: tx.type,
              amount: Number(tx.amount) || 0,
              status: tx.status || "completed",
              payment_provider:
                tx.payment_provider ||
                (meta.provider as string) ||
                (meta.method as string) ||
                (meta.bank as string) ||
                null,
              external_ref: tx.external_ref || (meta.refId as string) || null,
              reconciled_by: null,
              reconciled_at: null,
              reconciliation_note: null,
              recipient_username: (meta.recipientUsername as string) || undefined,
              metadata: meta,
              created_at: tx.created_at,
            };
          });

        const paymentProofs = (proofsRes.data || []).map((proof) => ({
          id: String(proof.id),
          user_id: Number(proof.user_id || numericUserId),
          username: proof.username || safeProfile.username,
          provider: proof.provider || "telebirr",
          ref_id: proof.ref_id,
          amount: Number(proof.amount) || 0,
          notes: proof.notes || "",
          receipt_filename: proof.receipt_filename || "",
          status: proof.status || "pending",
          reviewed_by: proof.reviewed_by || null,
          reviewed_at: proof.reviewed_at || null,
          created_at: proof.created_at,
        }));

        return res.status(200).json({
          profile: safeProfile,
          transactions,
          paymentProofs,
          withdrawalWindow: getWithdrawalWindowInfo(),
          serverTime: new Date().toISOString(),
        });
      }

      const localProf = findLocalProfile(numericUserId);
      if (!localProf) {
        return res.status(404).json({ error: "Player profile not found" });
      }

      const { password: _pw, ...safeLocalProfile } = localProf;
      void _pw;

      const isLocalPlayerFacingTx = (tx: Record<string, unknown>): boolean => {
        if (Number(tx.user_id) !== localProf.telegram_id) return false;
        const meta = ((tx.metadata || {}) as Record<string, unknown>);
        if (meta.adminAdjusted || meta.internalOnly) return false;
        const prov = String(tx.payment_provider || meta.provider || meta.method || meta.bank || "").toLowerCase();
        if (prov.includes("admin")) return false;
        const tType = String(tx.type || "").toLowerCase();
        if (tType === "admin_adjustment" || tType.includes("admin")) return false;
        const reason = String(meta.reason || tx.reconciliation_note || "").toLowerCase();
        if (reason.includes("admin adjustment") || reason.includes("admin manual") || reason.includes("admin bonus")) {
          return false;
        }
        const allowed = new Set(["deposit", "withdraw", "withdrawal", "transfer", "bonus", "referral_bonus", "game_reward"]);
        return allowed.has(tType);
      };

      const transactions = localTransactions
        .filter(isLocalPlayerFacingTx)
        .slice(0, 50)
        .map((tx) => {
          const meta = (tx.metadata || {}) as Record<string, unknown>;
          return {
            id: String(tx.id),
            type: String(tx.type),
            amount: Number(tx.amount) || 0,
            status: String(tx.status || "completed"),
            payment_provider:
              (tx.payment_provider as string) ||
              (meta.provider as string) ||
              (meta.method as string) ||
              (meta.bank as string) ||
              null,
            external_ref: (tx.external_ref as string) || (meta.refId as string) || null,
            reconciled_by: null,
            reconciled_at: null,
            reconciliation_note: null,
            recipient_username:
              (tx.recipient_username as string) ||
              (meta.recipientUsername as string) ||
              undefined,
            metadata: meta,
            created_at: String(tx.created_at || new Date().toISOString()),
          };
        });

      const paymentProofs = localPaymentProofs
        .filter((p) => Number(p.user_id) === localProf.telegram_id)
        .slice(0, 30);

      return res.status(200).json({
        profile: {
          ...safeLocalProfile,
          referral_id: safeLocalProfile.referral_id || String(safeLocalProfile.telegram_id),
          account_status: safeLocalProfile.account_status || "active",
          phone_verified: Boolean(safeLocalProfile.phone_verified),
          is_admin: isAuthorizedAdminOrOwner(safeLocalProfile.email, safeLocalProfile.phone),
        },
        transactions,
        paymentProofs,
        withdrawalWindow: getWithdrawalWindowInfo(),
        serverTime: new Date().toISOString(),
      });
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
    const isApi = req.originalUrl?.includes("/api") || req.path.startsWith("/api");
    if (isApi) {
      const msg = err instanceof Error ? err.message : "Internal server error";
      return res.status(500).json({ error: msg });
    }
    return next(err);
  });

  return app;
};

const app = createApp();

// Start HTTP server when executed directly (not imported by serverless adapter)
const isDirectRun =
  !isVercel &&
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectRun) {
  const start = async () => {
    if (!isProd && !isVercel) {
      const vitePkg = "vite";
      const { createServer: createViteServer } = (await import(
        /* @vite-ignore */ vitePkg
      )) as {
        createServer: (opts: Record<string, unknown>) => Promise<ViteDevServer>;
      };
      const vite: ViteDevServer = await createViteServer({
        server: { middlewareMode: true },
        appType: "spa",
      });
      app.use(vite.middlewares);
    } else if (isProd && !isVercel) {
      const distPath = path.resolve(__dirname, "dist");
      app.use(express.static(distPath));
      app.get(/.*/, (_req: Request, res: Response) => {
        res.sendFile(path.join(distPath, "index.html"));
      });
    }

    app.listen(PORT, "0.0.0.0", () => {
      console.log(`Server running on http://0.0.0.0:${PORT}`);
    });
  };

  start().catch((err) => {
    console.error("Failed to start server:", err);
    process.exit(1);
  });
}

export default app;
