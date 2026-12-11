import express from "express";
import type { NextFunction, Request, Response } from "express";
import cors from "cors";
import crypto from "crypto";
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
} from "./config.ts";
import {
  buildFairDrawOrder,
  findCompletedCardsFromDrawn,
  findFirstWinningDrawIndex,
  pickRandomItem,
} from "./lib/bingoCards.ts";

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
  bet_amount: number;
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
    bonus_balance: APP_CONFIG.BONUS.NEW_USER_ETB,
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
}

interface ModeRoundState {
  mode: "classic" | "mini";
  status: "playing" | "finished";
  drawOrder: number[];
  firstWinIndex: number;
  eligibleFirstWinners: number[];
  winningLinesByCard: Record<number, number[]>;
  playerCount: number;
  totalStakePool: number;
  winnerId: number | null;
  winner: string | null;
  winningCardIds: number[];
  prizeAmount: number;
  finishedAt: number | null;
  finishedBallCount: number | null;
  payoutRecorded: boolean;
}

interface ActiveRound {
  roundNumber: number;
  status: "playing" | "finished";
  startedAt: number;
  classic: ModeRoundState;
  mini: ModeRoundState;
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

const EXCLUDED_LEADERBOARD_IDS = new Set<number>([
  0,
  37719,
  91357,
  10001,
  48291,
]);

const isExcludedFromPublicLeaderboard = (profile: {
  telegram_id?: unknown;
  username?: unknown;
  email?: unknown;
  phone?: unknown;
  is_admin?: unknown;
}): boolean => {
  const tid = Number(profile.telegram_id);
  if (!Number.isFinite(tid) || EXCLUDED_LEADERBOARD_IDS.has(tid)) {
    return true;
  }
  if (Boolean(profile.is_admin)) {
    return true;
  }
  const email = typeof profile.email === "string" ? profile.email : "";
  const phone = typeof profile.phone === "string" ? profile.phone : "";
  if (isAuthorizedAdminOrOwner(email, phone)) {
    return true;
  }
  const uname = String(profile.username ?? "").trim().toLowerCase();
  if (
    !uname ||
    uname === "sarp" ||
    uname.includes("sarp") ||
    uname === "house" ||
    uname === "home" ||
    uname.includes("house (") ||
    uname === "admin" ||
    uname.startsWith("admin_") ||
    uname.endsWith("_admin") ||
    uname === "demoplayer" ||
    uname === "system"
  ) {
    return true;
  }
  return false;
};

const DISQUALIFIED_SARP_AND_HOUSE_IDS = new Set<number>([0, 91357]);

/**
 * Disqualifies only house/bot/sarp accounts (91357 / "sarp", "house", "home", "system")
 * from staking cards or winning rounds. Regular players AND Admin accounts are both
 * permitted and treated 100% identically in the CSPRNG winner pool.
 */
const isDisqualifiedSarpOrHouse = (account: {
  userId?: unknown;
  telegram_id?: unknown;
  username?: unknown;
}): boolean => {
  const uid = Number(account.userId ?? account.telegram_id);
  if (!Number.isFinite(uid) || uid <= 0 || DISQUALIFIED_SARP_AND_HOUSE_IDS.has(uid)) {
    return true;
  }
  const uname = String(account.username ?? "").trim().toLowerCase();
  return (
    uname === "sarp" ||
    uname.includes("sarp") ||
    uname === "house" ||
    uname === "home" ||
    uname.includes("house (") ||
    uname === "system"
  );
};

let pendingClearStakes: Promise<void> = Promise.resolve();
let lastClearedEmptyRound = 0;

const clearLobbyStakes = async () => {
  localStakes = [];
  if (!supabase) return;
  const run = pendingClearStakes.then(async () => {
    try {
      await supabase!.from("current_stakes").delete().neq("card_id", 999999);
    } catch (err) {
      console.error("Failed to clear Supabase current_stakes on round rollover:", err);
    }
  });
  pendingClearStakes = run.catch(() => {});
  await run;
};

const createModeRoundState = (
  mode: "classic" | "mini",
  modePlayers: LobbyPlayer[],
): ModeRoundState => {
  const eligiblePlayers = modePlayers.filter((p) => !isDisqualifiedSarpOrHouse(p));
  const stakedCards = eligiblePlayers.flatMap((p) => p.cardIds);
  const drawOrder = buildFairDrawOrder(mode);
  const totalStakePool = eligiblePlayers.reduce(
    (sum, p) => sum + p.cardIds.length * p.betAmount,
    0,
  );

  // Staked Cards Only (No Stakes = No Winner)
  if (stakedCards.length === 0) {
    return {
      mode,
      status: "finished",
      drawOrder,
      firstWinIndex: -1,
      eligibleFirstWinners: [],
      winningLinesByCard: {},
      playerCount: 0,
      totalStakePool: 0,
      winnerId: null,
      winner: null,
      winningCardIds: [],
      prizeAmount: 0,
      finishedAt: null,
      finishedBallCount: 0,
      payoutRecorded: true,
    };
  }

  const evaluation = findFirstWinningDrawIndex(stakedCards, mode, drawOrder);
  return {
    mode,
    status: "playing",
    drawOrder,
    firstWinIndex: evaluation.firstWinIndex,
    eligibleFirstWinners: evaluation.winningCardIds,
    winningLinesByCard: evaluation.winningLinesByCard,
    playerCount: eligiblePlayers.length,
    totalStakePool,
    winnerId: null,
    winner: null,
    winningCardIds: [],
    prizeAmount: 0,
    finishedAt: null,
    finishedBallCount: null,
    payoutRecorded: false,
  };
};

const syncActiveRoundSummary = (round: ActiveRound) => {
  const classicActive = round.classic.playerCount > 0;
  const miniActive = round.mini.playerCount > 0;
  const classicDone = !classicActive || round.classic.status === "finished";
  const miniDone = !miniActive || round.mini.status === "finished";

  round.status = classicDone && miniDone ? "finished" : "playing";

  const primaryFinished =
    round.classic.winner ? round.classic : round.mini.winner ? round.mini : null;
  if (primaryFinished) {
    round.winnerId = primaryFinished.winnerId;
    round.winner = primaryFinished.winner;
    round.winningCardIds = primaryFinished.winningCardIds;
    round.finishedAt = primaryFinished.finishedAt;
  }
};

const advanceRounds = () => {
  const now = Date.now();
  let rolledOver = false;

  if (now >= lobbyCountdownEnd) {
    const playersSnapshot = Array.from(lobbyPlayers.values())
      .filter(
        (p) =>
          Array.isArray(p.cardIds) &&
          p.cardIds.length > 0 &&
          !isDisqualifiedSarpOrHouse(p),
      )
      .map((p) => ({
        ...p,
        cardIds: Array.from(new Set(p.cardIds)),
      }));

    const distinctUserIds = new Set(playersSnapshot.map((p) => p.userId));

    if (playersSnapshot.length > 0 && distinctUserIds.size >= 2) {
      const totalStakePool = playersSnapshot.reduce(
        (sum, p) => sum + p.cardIds.length * p.betAmount,
        0,
      );
      const startedAt =
        now - lobbyCountdownEnd > ROUND_DURATION_MS ? now : lobbyCountdownEnd;

      const classicPlayers = playersSnapshot.filter((p) => p.mode !== "mini");
      const miniPlayers = playersSnapshot.filter((p) => p.mode === "mini");

      const classicState = createModeRoundState("classic", classicPlayers);
      const miniState = createModeRoundState("mini", miniPlayers);

      const newRound: ActiveRound = {
        roundNumber: currentLobbyRound,
        status: "playing",
        startedAt,
        classic: classicState,
        mini: miniState,
        players: playersSnapshot,
        totalStakePool,
        winnerId: null,
        winner: null,
        winningCardIds: [],
        finishedAt: null,
      };
      syncActiveRoundSummary(newRound);
      activeRounds.set(currentLobbyRound, newRound);

      currentLobbyRound += 1;
      lobbyPlayers.clear();
      localStakes = [];
      rolledOver = true;
      lobbyCountdownEnd =
        now - startedAt > ROUND_DURATION_MS
          ? now + ROUND_DURATION_MS
          : startedAt + ROUND_DURATION_MS;
    } else {
      // Less than 2 distinct users (0 or 1 player): do NOT start game round.
      // If 1 player is waiting, preserve their staked cards and extend countdown so they wait for player #2.
      if (playersSnapshot.length > 0) {
        lobbyCountdownEnd = now + ROUND_DURATION_MS;
      } else {
        lobbyPlayers.clear();
        localStakes = [];
        if (lastClearedEmptyRound !== currentLobbyRound) {
          lastClearedEmptyRound = currentLobbyRound;
          rolledOver = true;
        }
        lobbyCountdownEnd = now + ROUND_DURATION_MS;
      }
    }
  }

  // Ensure every active staked round advances and finalizes fairly even if clients disconnect
  for (const [rNum, rData] of activeRounds.entries()) {
    for (const modeState of [rData.classic, rData.mini]) {
      if (modeState.status === "playing" && modeState.playerCount > 0) {
        const intervalMs =
          modeState.mode === "mini"
            ? APP_CONFIG.GAME.CALL_INTERVAL_MINI_MS
            : APP_CONFIG.GAME.CALL_INTERVAL_CLASSIC_MS;
        const elapsedMs = Math.max(0, now - rData.startedAt);
        const rawCount = Math.min(
          modeState.drawOrder.length,
          Math.floor(elapsedMs / intervalMs) + 1,
        );
        autoFinalizeStakedRoundIfNeeded(rData, modeState, rawCount);
      }
    }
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
      (strId.length >= 9 && p.phone.endsWith(strId)),
  );
};

const recordRoundWinPayout = async (params: {
  roundNumber?: number;
  winnerId: number;
  winnerUsername: string;
  prizeAmount: number;
  totalStakePool: number;
  cardId: number;
  winningCardIds: number[];
  mode: "classic" | "mini";
  calledNumbers: number[];
  winNumbers: number[];
  playerCount: number;
}): Promise<void> => {
  const {
    roundNumber,
    winnerId,
    winnerUsername,
    prizeAmount,
    totalStakePool,
    cardId,
    winningCardIds,
    mode,
    calledNumbers,
    winNumbers,
    playerCount,
  } = params;

  if (isDisqualifiedSarpOrHouse({ userId: winnerId, username: winnerUsername })) {
    return;
  }

  const numericPrize = Math.max(0, Number(prizeAmount) || 0);
  const houseFee = Math.max(0, Math.round((totalStakePool - numericPrize) * 100) / 100);

  const winnerProfile = findLocalProfile(winnerId);
  if (winnerProfile) {
    if (isDisqualifiedSarpOrHouse(winnerProfile)) return;
    winnerProfile.balance = Number((winnerProfile.balance + numericPrize).toFixed(2));
    winnerProfile.games_won += 1;
    if (winnerProfile.has_deposited) {
      winnerProfile.games_won_after_deposit += 1;
    }
  }

  if (supabase) {
    // Prefer secure PostgreSQL/Supabase RPC function when migration is installed
    try {
      const { data: rpcData, error: rpcErr } = await supabase.rpc(
        "complete_bingo_round_fair",
        {
          p_round_number: roundNumber || null,
          p_winner_id: winnerId,
          p_prize_amount: numericPrize,
          p_total_stake_pool: totalStakePool,
          p_house_fee: houseFee,
          p_card_id: cardId,
          p_winning_card_ids: winningCardIds,
          p_mode: mode,
          p_called_numbers: calledNumbers,
          p_win_numbers: winNumbers,
          p_player_count: Math.max(1, playerCount),
        },
      );
      if (!rpcErr && rpcData) {
        return;
      }
      if (
        rpcErr &&
        rpcErr.code !== "42883" &&
        rpcErr.code !== "PGRST202" &&
        !String(rpcErr.message || "").includes("complete_bingo_round_fair")
      ) {
        console.warn("complete_bingo_round_fair RPC error, using fallback:", rpcErr.message);
      }
    } catch (rpcCatchErr) {
      console.warn("complete_bingo_round_fair RPC exception, using fallback:", rpcCatchErr);
    }

    const { data: existingProf } = await supabase
      .from("profiles")
      .select("balance, games_won, games_won_after_deposit, has_deposited, phone")
      .eq("telegram_id", winnerId)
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
        .eq("telegram_id", winnerId);

      await supabase.from("transactions").insert([
        {
          user_id: winnerId,
          phone: existingProf.phone || null,
          amount: numericPrize,
          type: "game_reward",
          status: "completed",
          payment_provider: "Game Prize",
          metadata: { roundNumber, cardId, winningCardIds, mode },
        },
      ]);
    }

    const { error } = await supabase.from("game_history").insert([
      {
        round_number: roundNumber || null,
        winner_id: winnerId,
        prize_amount: numericPrize,
        total_stake_pool: totalStakePool,
        house_fee: houseFee,
        card_id: cardId,
        winning_card_ids: winningCardIds,
        mode,
        called_numbers: calledNumbers,
        win_numbers: winNumbers,
        player_count: Math.max(1, playerCount),
        status: "completed",
      },
    ]);
    if (error) {
      console.error("Failed to insert game_history:", error);
    }
    return;
  }

  localGames.unshift({
    id: `gm-${crypto.randomBytes(4).toString("hex")}`,
    winner_id: winnerId,
    prize_amount: numericPrize,
    card_id: cardId,
    mode,
    called_numbers: calledNumbers,
    win_numbers: winNumbers,
    player_count: Math.max(1, playerCount),
    created_at: new Date().toISOString(),
  });
  localTransactions.unshift({
    id: `tx-win-${Date.now()}-${crypto.randomBytes(2).toString("hex")}`,
    user_id: winnerId,
    amount: numericPrize,
    type: "game_reward",
    status: "completed",
    payment_provider: "Game Prize",
    metadata: { roundNumber, cardId, winningCardIds, mode },
    created_at: new Date().toISOString(),
  });
};

/**
 * Automatically resolves a round to the genuine staked card that hit a winning
 * Bingo pattern earliest on the CSPRNG drawOrder (using CSPRNG tie-breaking
 * if multiple staked cards completed on the exact same ball) when no client
 * claimed during the live claim grace window. Never awards to House/Home.
 */
const autoFinalizeStakedRoundIfNeeded = (
  round: ActiveRound,
  modeState: ModeRoundState,
  currentBallCount: number,
) => {
  if (modeState.status !== "playing") return;
  if (modeState.playerCount === 0 || modeState.firstWinIndex < 0) return;

  const firstWinBalls = modeState.firstWinIndex + 1;
  const graceBalls = modeState.mode === "mini" ? 4 : 4;
  const autoResolveAt = Math.min(modeState.drawOrder.length, firstWinBalls + graceBalls);
  if (currentBallCount < autoResolveAt) return;

  const modePlayers = round.players.filter(
    (p) =>
      (modeState.mode === "mini" ? p.mode === "mini" : p.mode !== "mini") &&
      p.cardIds.length > 0 &&
      !isDisqualifiedSarpOrHouse(p),
  );
  if (modePlayers.length === 0) return;

  const eligibleStakedWinners = modeState.eligibleFirstWinners.filter((cid) =>
    modePlayers.some((p) => p.cardIds.includes(cid)),
  );
  const winningCardId = pickRandomItem(eligibleStakedWinners);
  if (!winningCardId) return;

  const ownerPlayer = modePlayers.find((p) => p.cardIds.includes(winningCardId));
  if (!ownerPlayer || isDisqualifiedSarpOrHouse(ownerPlayer)) return;

  const ownerWinningCards = eligibleStakedWinners.filter((cid) =>
    ownerPlayer.cardIds.includes(cid),
  );
  const finalWinningCards =
    ownerWinningCards.length > 0 ? ownerWinningCards : [winningCardId];
  const serverPrize = Math.floor(
    modeState.totalStakePool * (1 - APP_CONFIG.GAME.HOUSE_FEE_PERCENT),
  );
  const calledNumbers = modeState.drawOrder.slice(0, firstWinBalls);
  const winNumbers = modeState.winningLinesByCard[winningCardId] || [];

  modeState.status = "finished";
  modeState.winnerId = ownerPlayer.userId;
  modeState.winner =
    finalWinningCards.length > 1
      ? `${ownerPlayer.username} (${finalWinningCards.length})`
      : ownerPlayer.username;
  modeState.winningCardIds = finalWinningCards;
  modeState.prizeAmount = serverPrize;
  modeState.finishedAt = Date.now();
  modeState.finishedBallCount = Math.min(currentBallCount, autoResolveAt);
  modeState.payoutRecorded = true;
  syncActiveRoundSummary(round);

  void recordRoundWinPayout({
    roundNumber: round.roundNumber,
    winnerId: ownerPlayer.userId,
    winnerUsername: ownerPlayer.username,
    prizeAmount: serverPrize,
    totalStakePool: modeState.totalStakePool,
    cardId: winningCardId,
    winningCardIds: finalWinningCards,
    mode: modeState.mode,
    calledNumbers,
    winNumbers,
    playerCount: modePlayers.length,
  });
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
                balance: APP_CONFIG.BONUS.NEW_USER_ETB,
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

      if (!rawPhone) {
        return res
          .status(400)
          .json({ error: "Phone number is required for registration" });
      }

      const cleanPhone = normalizeEthiopianPhone(rawPhone);
      if (!cleanPhone) {
        return res.status(400).json({
          error: "Enter a valid Ethiopian phone number (e.g. 0912345678 or +251912345678)",
        });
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
              balance: APP_CONFIG.BONUS.NEW_USER_ETB,
              bonus_balance: validReferrerId ? APP_CONFIG.BONUS.INVITE_BONUS_ETB : 0,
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
            amount: APP_CONFIG.BONUS.INVITE_BONUS_ETB,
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
        referrer.bonus_balance = Number(
          (referrer.bonus_balance + APP_CONFIG.BONUS.INVITE_BONUS_ETB).toFixed(2),
        );
        referrer.referrals_count += 1;
        localTransactions.unshift({
          id: `tx-ref-${Date.now()}`,
          user_id: referrer.telegram_id,
          amount: APP_CONFIG.BONUS.INVITE_BONUS_ETB,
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
        balance: APP_CONFIG.BONUS.NEW_USER_ETB,
        bonus_balance: referrer ? APP_CONFIG.BONUS.INVITE_BONUS_ETB : 0,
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

  // Apply Invitation Code / 5-Digit Referral ID (Invite Bonus)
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

        const newBonus = Number(
          (Number(userProfile.bonus_balance || 0) + APP_CONFIG.BONUS.INVITE_BONUS_ETB).toFixed(2),
        );
        await supabase
          .from("profiles")
          .update({ bonus_balance: newBonus, referrer_id: refProfile.telegram_id })
          .eq("telegram_id", numericUserId);

        await supabase.rpc("add_bonus_to_referrer", {
          r_id: refProfile.telegram_id,
          amount: APP_CONFIG.BONUS.INVITE_BONUS_ETB,
        });

        return res.status(200).json({
          success: true,
          bonusAmount: APP_CONFIG.BONUS.INVITE_BONUS_ETB,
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
      userProfile.bonus_balance = Number(
        (userProfile.bonus_balance + APP_CONFIG.BONUS.INVITE_BONUS_ETB).toFixed(2),
      );
      referrer.bonus_balance = Number(
        (referrer.bonus_balance + APP_CONFIG.BONUS.INVITE_BONUS_ETB).toFixed(2),
      );
      referrer.referrals_count += 1;

      localTransactions.unshift({
        id: `tx-ref-${Date.now()}`,
        user_id: referrer.telegram_id,
        amount: APP_CONFIG.BONUS.INVITE_BONUS_ETB,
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
        bonusAmount: APP_CONFIG.BONUS.INVITE_BONUS_ETB,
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
    let userIdParam = Number(req.query.userId);
    if (Number.isNaN(userIdParam) || userIdParam <= 0) {
      const altProf =
        findLocalProfile(req.query.altUserId) || findLocalProfile(req.query.phone);
      if (altProf?.telegram_id) {
        userIdParam = altProf.telegram_id;
      }
    }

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
        const playerEntry = round.players.find((p) => p.userId === userIdParam);
        if (!playerEntry || playerEntry.cardIds.length === 0) continue;
        const modeState = playerEntry.mode === "mini" ? round.mini : round.classic;
        if (modeState.status !== "playing") continue;
        userActiveRound = {
          roundNumber: round.roundNumber,
          startedAt: round.startedAt,
          cardIds: playerEntry.cardIds,
          betAmount: playerEntry.betAmount,
          mode: playerEntry.mode,
          playerCount: modeState.playerCount,
        };
        break;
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

  // Explicit Join Confirmation for Current Lobby Round (enforces staked-only & no card swapping)
  app.post("/api/game/join", async (req: Request, res: Response) => {
    advanceRounds();
    await pendingClearStakes;
    const { userId, altUserId, phone, email, username, cardIds, betAmount, mode } = req.body as {
      userId?: number | string;
      altUserId?: string;
      phone?: string;
      email?: string;
      username?: string;
      cardIds?: number[];
      betAmount?: number;
      mode?: "classic" | "mini";
    };

    const profile =
      findLocalProfile(userId) || findLocalProfile(altUserId) || findLocalProfile(phone);
    let numericUserId = profile?.telegram_id || Number(userId);
    let resolvedDbUsername = profile?.username || "";

    if ((Number.isNaN(numericUserId) || numericUserId <= 0) && supabase) {
      const sbProf =
        (phone ? await findSupabaseProfileByIdentifier(phone) : null) ||
        (email ? await findSupabaseProfileByIdentifier(email) : null) ||
        (altUserId ? await findSupabaseProfileByIdentifier(altUserId) : null);
      if (sbProf?.telegram_id) {
        numericUserId = Number(sbProf.telegram_id);
        resolvedDbUsername = String(sbProf.username || "");
      }
    }

    if (!numericUserId || Number.isNaN(numericUserId) || numericUserId <= 0) {
      return res.status(400).json({ error: "Valid userId is required" });
    }

    if (
      isDisqualifiedSarpOrHouse({
        userId: numericUserId,
        username: username || resolvedDbUsername,
      })
    ) {
      return res.status(403).json({ error: "This account is not eligible to play or win rounds" });
    }

    const existing = lobbyPlayers.get(numericUserId);
    let verifiedCards = existing?.cardIds ? [...existing.cardIds] : [];

    // Reconcile verified staked cards from DB/localStakes without permitting arbitrary card swaps
    if (verifiedCards.length === 0) {
      if (supabase) {
        try {
          const { data: stakedRows } = await supabase
            .from("current_stakes")
            .select("card_id")
            .eq("user_id", numericUserId);
          if (Array.isArray(stakedRows)) {
            verifiedCards = stakedRows
              .map((r) => Number(r.card_id))
              .filter((id) => Number.isInteger(id) && id >= 1 && id <= 400);
          }
        } catch {
          // Ignore transient lookup error
        }
      } else {
        verifiedCards = localStakes
          .filter((s) => s.user_id === numericUserId)
          .map((s) => s.card_id);
      }
    }

    const requestedCards = Array.isArray(cardIds)
      ? cardIds.map(Number).filter((id) => Number.isInteger(id) && id >= 1 && id <= 400)
      : [];
    const allowedSet = new Set(verifiedCards);
    const mergedCards = verifiedCards.length > 0
      ? verifiedCards
      : requestedCards.filter((id) => allowedSet.has(id));

    if (mergedCards.length > 0) {
      lobbyPlayers.set(numericUserId, {
        userId: numericUserId,
        username: username || resolvedDbUsername || existing?.username || `Player_${numericUserId}`,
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
      cardIds: mergedCards,
    });
  });

  // Synchronized Round Feed (Called Numbers + Winner Status)
  app.get("/api/game/round/:roundNumber", (req: Request, res: Response) => {
    advanceRounds();
    const roundNumber = Number(req.params.roundNumber);
    const mode: "classic" | "mini" = req.query.mode === "mini" ? "mini" : "classic";

    const round = activeRounds.get(roundNumber);
    if (!round) {
      return res.status(404).json({ error: "Round not found or not yet started" });
    }

    const modeState = mode === "mini" ? round.mini : round.classic;
    const intervalMs =
      mode === "mini"
        ? APP_CONFIG.GAME.CALL_INTERVAL_MINI_MS
        : APP_CONFIG.GAME.CALL_INTERVAL_CLASSIC_MS;
    const elapsedMs = Math.max(0, Date.now() - round.startedAt);
    const rawCount = Math.min(
      modeState.drawOrder.length,
      Math.floor(elapsedMs / intervalMs) + 1,
    );

    if (modeState.status === "playing") {
      autoFinalizeStakedRoundIfNeeded(round, modeState, rawCount);
    }

    const displayCount =
      modeState.status === "finished" && modeState.finishedBallCount !== null
        ? modeState.finishedBallCount
        : modeState.playerCount === 0
          ? 0
          : rawCount;

    return res.status(200).json({
      roundNumber: round.roundNumber,
      status: modeState.status,
      startedAt: round.startedAt,
      drawnNumbers: modeState.drawOrder.slice(0, displayCount),
      playerCount: modeState.playerCount,
      totalStakePool: modeState.totalStakePool,
      prizeAmount: modeState.prizeAmount,
      winner: modeState.winner,
      winnerId: modeState.winnerId,
      winningCardIds: modeState.winningCardIds,
    });
  });

  // Get Stakes
  app.get("/api/stakes", async (_req: Request, res: Response) => {
    try {
      advanceRounds();
      await pendingClearStakes;
      if (supabase) {
        const { data, error } = await supabase.from("current_stakes").select("*");
        if (error) throw error;
        const cleanStakes = (data || []).filter(
          (row) => !DISQUALIFIED_SARP_AND_HOUSE_IDS.has(Number(row.user_id)),
        );
        return res.status(200).json({
          stakes: cleanStakes,
          roundNumber: currentLobbyRound,
          countdown_end: new Date(lobbyCountdownEnd).toISOString(),
          secondsRemaining: getLobbySecondsRemaining(),
        });
      }
      return res.status(200).json({
        stakes: localStakes.filter(
          (row) => !DISQUALIFIED_SARP_AND_HOUSE_IDS.has(Number(row.user_id)),
        ),
        roundNumber: currentLobbyRound,
        countdown_end: new Date(lobbyCountdownEnd).toISOString(),
        secondsRemaining: getLobbySecondsRemaining(),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(500).json({ error: msg });
    }
  });

  // Stake Card (Admin & Regular Players treated identically; sarp/house blocked)
  app.post("/api/stake", async (req: Request, res: Response) => {
    try {
      advanceRounds();
      await pendingClearStakes;
      const {
        cardId,
        userId,
        altUserId,
        phone,
        email,
        username,
        betAmount,
        mode,
        newMain,
        newBonus,
        gamesPlayed,
      } = req.body as {
        cardId: number;
        userId: number | string;
        altUserId?: string;
        phone?: string;
        email?: string;
        username?: string;
        betAmount?: number;
        mode?: "classic" | "mini";
        newMain: number;
        newBonus: number;
        gamesPlayed: number;
      };

      const numericCardId = Number(cardId);
      if (
        !Number.isInteger(numericCardId) ||
        numericCardId < 1 ||
        numericCardId > APP_CONFIG.GAME.TOTAL_CARDS_AVAILABLE
      ) {
        return res.status(400).json({ error: "Invalid card ID" });
      }

      const prof =
        findLocalProfile(userId) || findLocalProfile(altUserId) || findLocalProfile(phone);
      let numericUserId = prof?.telegram_id ?? Number(userId);
      let resolvedUsername = username || prof?.username || "";

      if ((Number.isNaN(numericUserId) || numericUserId <= 0) && supabase) {
        const sbProf =
          (phone ? await findSupabaseProfileByIdentifier(phone) : null) ||
          (email ? await findSupabaseProfileByIdentifier(email) : null) ||
          (altUserId ? await findSupabaseProfileByIdentifier(altUserId) : null);
        if (sbProf?.telegram_id) {
          numericUserId = Number(sbProf.telegram_id);
          if (!resolvedUsername && sbProf.username) {
            resolvedUsername = String(sbProf.username);
          }
        }
      }

      if (Number.isNaN(numericUserId) || numericUserId <= 0) {
        numericUserId = generateUniqueFiveDigitId();
      }

      if (supabase) {
        const { data: dbProfRow } = await supabase
          .from("profiles")
          .select("username")
          .eq("telegram_id", numericUserId)
          .maybeSingle();
        if (dbProfRow?.username && !resolvedUsername) {
          resolvedUsername = String(dbProfRow.username);
        }
        if (
          isDisqualifiedSarpOrHouse({
            userId: numericUserId,
            username: dbProfRow?.username || resolvedUsername,
          })
        ) {
          return res.status(403).json({
            error: "Sarp/house accounts cannot stake cards or win rounds",
          });
        }
      } else if (
        isDisqualifiedSarpOrHouse({
          userId: numericUserId,
          username: resolvedUsername,
        })
      ) {
        return res.status(403).json({
          error: "Sarp/house accounts cannot stake cards or win rounds",
        });
      }

      const numericBetAmount = Number(betAmount) || 50;

      for (const existingLobbyPlayer of lobbyPlayers.values()) {
        if (
          existingLobbyPlayer.betAmount === numericBetAmount &&
          existingLobbyPlayer.cardIds.includes(numericCardId) &&
          existingLobbyPlayer.userId !== numericUserId
        ) {
          return res.status(409).json({ error: "Card already staked" });
        }
      }

      if (supabase) {
        const { data: updatedProfRows } = await supabase
          .from("profiles")
          .update({
            balance: newMain,
            bonus_balance: newBonus,
            games_played: gamesPlayed,
            updated_at: new Date().toISOString(),
          })
          .eq("telegram_id", numericUserId)
          .select("telegram_id");

        if (!updatedProfRows || updatedProfRows.length === 0) {
          await supabase.from("profiles").upsert(
            {
              telegram_id: numericUserId,
              username: resolvedUsername || "WebPlayer_" + numericUserId,
              balance: newMain,
              bonus_balance: newBonus,
              games_played: gamesPlayed,
            },
            { onConflict: "telegram_id" }
          );
        }

        const { error: stakeErr } = await supabase
          .from("current_stakes")
          .insert({ card_id: numericCardId, bet_amount: numericBetAmount, user_id: numericUserId });

        if (stakeErr) {
          // Recover from orphaned DB stake left behind by an earlier server restart
          if (stakeErr.code === "23505") {
            const { error: retryErr } = await supabase
              .from("current_stakes")
              .upsert(
                {
                  card_id: numericCardId,
                  bet_amount: numericBetAmount,
                  user_id: numericUserId,
                  staked_at: new Date().toISOString(),
                },
                { onConflict: "card_id,bet_amount" }
              );
            if (retryErr) throw retryErr;
          } else {
            throw stakeErr;
          }
        }
      } else {
        if (localStakes.some((s) => s.card_id === numericCardId && s.bet_amount === numericBetAmount)) {
          return res.status(409).json({ error: "Card already staked" });
        }
        localStakes.push({
          card_id: numericCardId,
          user_id: numericUserId,
          bet_amount: numericBetAmount,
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
        ? Array.from(new Set([...existingPlayer.cardIds, numericCardId]))
        : [numericCardId];

      lobbyPlayers.set(numericUserId, {
        userId: numericUserId,
        username: resolvedUsername || existingPlayer?.username || `Player_${numericUserId}`,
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

      if (type === "withdraw" || type === "withdrawal") {
        const winInfo = getWithdrawalWindowInfo();
        if (!winInfo.isOpen) {
          return res.status(403).json({
            error:
              winInfo.mode === "closed"
                ? "Withdrawals are currently closed by administration."
                : `Withdrawals are closed from ${winInfo.closedStartLabel} to ${winInfo.closedEndLabel} (EAT).`,
          });
        }
        if (!numericAmount || numericAmount < APP_CONFIG.WALLET.MIN_WITHDRAWAL_ETB) {
          return res.status(400).json({
            error: `Minimum withdrawal is ${APP_CONFIG.WALLET.MIN_WITHDRAWAL_ETB} ETB`,
          });
        }
        if (numericAmount > APP_CONFIG.WALLET.MAX_WITHDRAWAL_ETB) {
          return res.status(400).json({
            error: `Maximum withdrawal is ${APP_CONFIG.WALLET.MAX_WITHDRAWAL_ETB.toLocaleString()} ETB`,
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
                `Withdrawal rule for bonus players: you must deposit first and win at least ${APP_CONFIG.BONUS.MIN_WINS_AFTER_DEPOSIT} games after your deposit.`,
            });
          }
          const winsAfterDeposit = Number(userProfile.games_won_after_deposit || 0);
          if (winsAfterDeposit < APP_CONFIG.BONUS.MIN_WINS_AFTER_DEPOSIT) {
            return res.status(403).json({
              error: `Withdrawal locked: win at least ${APP_CONFIG.BONUS.MIN_WINS_AFTER_DEPOSIT} games after deposit to withdraw (${winsAfterDeposit}/${APP_CONFIG.BONUS.MIN_WINS_AFTER_DEPOSIT} won).`,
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
              `Withdrawal rule for bonus players: you must deposit first and win at least ${APP_CONFIG.BONUS.MIN_WINS_AFTER_DEPOSIT} games after your deposit.`,
          });
        }
        if ((prof.games_won_after_deposit || 0) < APP_CONFIG.BONUS.MIN_WINS_AFTER_DEPOSIT) {
          return res.status(403).json({
            error: `Withdrawal locked: win at least ${APP_CONFIG.BONUS.MIN_WINS_AFTER_DEPOSIT} games after deposit to withdraw (${prof.games_won_after_deposit || 0}/${APP_CONFIG.BONUS.MIN_WINS_AFTER_DEPOSIT} won).`,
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
        if (!numericAmount || numericAmount < APP_CONFIG.WALLET.MIN_DEPOSIT_ETB) {
          return res.status(400).json({
            error: `Minimum deposit is ${APP_CONFIG.WALLET.MIN_DEPOSIT_ETB} ETB`,
          });
        }
        if (numericAmount > APP_CONFIG.WALLET.MAX_DEPOSIT_ETB) {
          return res.status(400).json({
            error: `Maximum deposit is ${APP_CONFIG.WALLET.MAX_DEPOSIT_ETB.toLocaleString()} ETB`,
          });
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
      const msg =
        err instanceof Error
          ? err.message
          : typeof err === "object" && err !== null && "message" in err
            ? String((err as { message: unknown }).message)
            : String(err);
      return res.status(500).json({ error: msg });
    }
  });

  // Complete Game (100% fair staked-only & server-verified pattern completion)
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

      const numericWinnerId = Number(winnerId);
      if (!Number.isFinite(numericWinnerId) || numericWinnerId <= 0) {
        return res.status(400).json({ error: "Valid winnerId is required" });
      }

      const localWinnerProfile = findLocalProfile(numericWinnerId);
      let dbWinnerUsername = localWinnerProfile?.username || "";
      if (supabase && !dbWinnerUsername) {
        const { data: dbWinnerProf } = await supabase
          .from("profiles")
          .select("username")
          .eq("telegram_id", numericWinnerId)
          .maybeSingle();
        if (dbWinnerProf?.username) {
          dbWinnerUsername = String(dbWinnerProf.username);
        }
      }

      if (
        isDisqualifiedSarpOrHouse({
          userId: numericWinnerId,
          username: dbWinnerUsername || winnerUsername,
        })
      ) {
        return res.status(403).json({
          error: "House/sarp accounts are never permitted to win from staked cards",
        });
      }

      const normalizedMode: "classic" | "mini" = mode === "mini" ? "mini" : "classic";
      const maxCardId = APP_CONFIG.GAME.TOTAL_CARDS_AVAILABLE;
      const requestedCards = Array.from(
        new Set(
          (Array.isArray(winningCardIds) && winningCardIds.length > 0
            ? winningCardIds
            : [Number(cardId)]
          )
            .map(Number)
            .filter((id) => Number.isInteger(id) && id >= 1 && id <= maxCardId),
        ),
      );

      // Staked Cards Only (No Stakes = No Winner)
      if (requestedCards.length === 0) {
        return res.status(400).json({
          error: "No staked cards provided; a round without stakes cannot declare a winner",
          winningCardIds: [],
        });
      }

      const targetRoundNum = Number(roundNumber);
      const activeRound =
        !Number.isNaN(targetRoundNum) && targetRoundNum > 0
          ? activeRounds.get(targetRoundNum)
          : undefined;

      if (activeRound) {
        const modeState =
          normalizedMode === "mini" ? activeRound.mini : activeRound.classic;
        const modePlayers = activeRound.players.filter(
          (p) =>
            (normalizedMode === "mini" ? p.mode === "mini" : p.mode !== "mini") &&
            p.cardIds.length > 0,
        );

        if (modePlayers.length === 0) {
          return res.status(400).json({
            error: "No cards were staked in this round",
            winningCardIds: [],
          });
        }

        const playerEntry = modePlayers.find((p) => p.userId === numericWinnerId);
        if (!playerEntry) {
          return res.status(403).json({
            error: "Only players with actively staked cards in this round can win",
          });
        }

        // Reject any card-swapping attempt: every claimed card must match the player's locked staked cards
        const ownedStakedCards = requestedCards.filter((id) =>
          playerEntry.cardIds.includes(id),
        );
        if (ownedStakedCards.length === 0 || ownedStakedCards.length !== requestedCards.length) {
          return res.status(403).json({
            error: "Unstaked or swapped card claim rejected",
          });
        }

        if (modeState.status === "finished" && modeState.winner) {
          if (modeState.winnerId === numericWinnerId) {
            return res.status(200).json({
              success: true,
              alreadyRecorded: true,
              winner: modeState.winner,
              winningCardIds: modeState.winningCardIds,
              prizeAmount: modeState.prizeAmount,
            });
          }
          return res.status(409).json({
            error: "Round already won",
            winner: modeState.winner,
            winningCardIds: modeState.winningCardIds,
          });
        }

        const intervalMs =
          normalizedMode === "mini"
            ? APP_CONFIG.GAME.CALL_INTERVAL_MINI_MS
            : APP_CONFIG.GAME.CALL_INTERVAL_CLASSIC_MS;
        const elapsedMs = Math.max(0, Date.now() - activeRound.startedAt);
        const count = Math.min(
          modeState.drawOrder.length,
          Math.floor(elapsedMs / intervalMs) + 1,
        );
        const serverCalled = modeState.drawOrder.slice(0, count);
        const verifiedMatches = findCompletedCardsFromDrawn(
          ownedStakedCards,
          normalizedMode,
          serverCalled,
        );

        if (verifiedMatches.length === 0) {
          return res.status(400).json({
            error: "Card has not completed a valid Bingo pattern on called numbers",
            falseBingo: true,
          });
        }

        const verifiedCardIds = verifiedMatches.map((m) => m.cardId);
        const resolvedWinnerName =
          winnerUsername || playerEntry.username || `Player_${numericWinnerId}`;
        const formattedWinner =
          verifiedCardIds.length > 1
            ? `${resolvedWinnerName} (${verifiedCardIds.length})`
            : resolvedWinnerName;
        const serverPrize = Math.floor(
          modeState.totalStakePool * (1 - APP_CONFIG.GAME.HOUSE_FEE_PERCENT),
        );

        modeState.status = "finished";
        modeState.winnerId = numericWinnerId;
        modeState.winner = formattedWinner;
        modeState.winningCardIds = verifiedCardIds;
        modeState.prizeAmount = serverPrize;
        modeState.finishedAt = Date.now();
        modeState.finishedBallCount = count;
        modeState.payoutRecorded = true;
        syncActiveRoundSummary(activeRound);

        await recordRoundWinPayout({
          roundNumber: activeRound.roundNumber,
          winnerId: numericWinnerId,
          winnerUsername: resolvedWinnerName,
          prizeAmount: serverPrize,
          totalStakePool: modeState.totalStakePool,
          cardId: verifiedCardIds[0],
          winningCardIds: verifiedCardIds,
          mode: normalizedMode,
          calledNumbers: serverCalled,
          winNumbers: verifiedMatches[0].winningLine,
          playerCount: modePlayers.length,
        });

        return res.status(200).json({
          success: true,
          winner: formattedWinner,
          winningCardIds: verifiedCardIds,
          prizeAmount: serverPrize,
          totalStakePool: modeState.totalStakePool,
        });
      }

      // Fallback validation when roundNumber is absent or server restarted mid-round
      const maxPool = normalizedMode === "mini" ? 30 : 75;
      const sanitizedCalled = Array.isArray(calledNumbers)
        ? Array.from(
            new Set(
              calledNumbers
                .map(Number)
                .filter((n) => Number.isInteger(n) && n >= 1 && n <= maxPool),
            ),
          )
        : [];
      const verifiedMatches = findCompletedCardsFromDrawn(
        requestedCards,
        normalizedMode,
        sanitizedCalled,
      );

      if (verifiedMatches.length === 0) {
        return res.status(400).json({
          error: "Card has not completed a valid Bingo pattern on called numbers",
          falseBingo: true,
        });
      }

      const verifiedCardIds = verifiedMatches.map((m) => m.cardId);
      const winnerProfile = findLocalProfile(numericWinnerId);
      const resolvedWinnerName =
        winnerUsername || winnerProfile?.username || `Player_${numericWinnerId}`;
      const formattedWinner =
        verifiedCardIds.length > 1
          ? `${resolvedWinnerName} (${verifiedCardIds.length})`
          : resolvedWinnerName;
      const numericPrize = Math.max(0, Math.floor(Number(prizeAmount) || 0));
      const estimatedStakePool = Math.round(
        numericPrize / (1 - APP_CONFIG.GAME.HOUSE_FEE_PERCENT),
      );

      await recordRoundWinPayout({
        roundNumber: !Number.isNaN(targetRoundNum) && targetRoundNum > 0 ? targetRoundNum : undefined,
        winnerId: numericWinnerId,
        winnerUsername: resolvedWinnerName,
        prizeAmount: numericPrize,
        totalStakePool: estimatedStakePool,
        cardId: verifiedCardIds[0],
        winningCardIds: verifiedCardIds,
        mode: normalizedMode,
        calledNumbers: sanitizedCalled,
        winNumbers:
          Array.isArray(winNumbers) && winNumbers.length > 0
            ? winNumbers
            : verifiedMatches[0].winningLine,
        playerCount: Math.max(1, Number(itemCount) || 1),
      });

      return res.status(200).json({
        success: true,
        winner: formattedWinner,
        winningCardIds: verifiedCardIds,
        prizeAmount: numericPrize,
      });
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

  // Real-time Leaderboard & Recent Winner History (excludes admins, house/test accounts, 37719, and 91357/sarp)
  app.get("/api/leaderboard", async (_req: Request, res: Response) => {
    try {
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
      const now = Date.now();
      const dayAgo = now - 24 * 60 * 60 * 1000;
      const weekAgo = now - 7 * 24 * 60 * 60 * 1000;

      if (supabase) {
        const [
          { data: profilesData, error: profErr },
          { data: adminProfilesData },
          { data: adminTeamData },
          { data: gamesData, error: gamesErr },
          rpcRes,
        ] = await Promise.all([
          supabase
            .from("profiles")
            .select("telegram_id, username, email, phone, is_admin, balance, bonus_balance, games_played, games_won")
            .order("balance", { ascending: false })
            .limit(200),
          supabase
            .from("profiles")
            .select("telegram_id, username, email, phone, is_admin")
            .eq("is_admin", true),
          supabase
            .from("admin_users")
            .select("email")
            .eq("is_active", true),
          supabase
            .from("game_history")
            .select("id, winner_id, prize_amount, card_id, mode, player_count, created_at")
            .order("created_at", { ascending: false })
            .limit(100),
          supabase.rpc("get_public_leaderboard", { p_limit: 50 }),
        ]);

        if (profErr) throw profErr;
        if (gamesErr) throw gamesErr;

        const adminTeamEmails = new Set<string>(
          (adminTeamData || [])
            .map((a) => String(a.email || "").trim().toLowerCase())
            .filter(Boolean),
        );
        const isProfileExcluded = (p: {
          telegram_id?: unknown;
          username?: unknown;
          email?: unknown;
          phone?: unknown;
          is_admin?: unknown;
        }): boolean => {
          const email = String(p.email || "").trim().toLowerCase();
          if (email && adminTeamEmails.has(email)) return true;
          return isExcludedFromPublicLeaderboard(p);
        };

        const allProfiles = profilesData || [];
        const excludedWinnerIds = new Set<number>(EXCLUDED_LEADERBOARD_IDS);
        const nameMap = new Map<number, string>();

        for (const p of [...allProfiles, ...(adminProfilesData || [])]) {
          const tid = Number(p.telegram_id);
          if (!Number.isFinite(tid)) continue;
          if (!nameMap.has(tid)) {
            nameMap.set(tid, p.username || `Player_${tid}`);
          }
          if (isProfileExcluded(p)) {
            excludedWinnerIds.add(tid);
          }
        }

        // Resolve any recent game winners not in top-200 profiles so admin/sarp/real names are accurate
        const rawGames = gamesData || [];
        const missingWinnerIds = Array.from(
          new Set(
            rawGames
              .map((g) => Number(g.winner_id))
              .filter((id) => Number.isFinite(id) && id > 0 && !nameMap.has(id)),
          ),
        );
        if (missingWinnerIds.length > 0) {
          const { data: extraWinners } = await supabase
            .from("profiles")
            .select("telegram_id, username, email, phone, is_admin")
            .in("telegram_id", missingWinnerIds);
          for (const ew of extraWinners || []) {
            const tid = Number(ew.telegram_id);
            nameMap.set(tid, ew.username || `Player_${tid}`);
            if (isProfileExcluded(ew)) {
              excludedWinnerIds.add(tid);
            }
          }
        }

        const eligibleProfiles = allProfiles.filter((p) => !isProfileExcluded(p));
        const gameList = rawGames.filter((g) => {
          const wId = Number(g.winner_id);
          if (!Number.isFinite(wId) || excludedWinnerIds.has(wId)) return false;
          const winnerName = nameMap.get(wId);
          return !isProfileExcluded({
            telegram_id: wId,
            username: winnerName || `Player_${wId}`,
          });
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

        let players: Array<{
          telegram_id: number;
          username: string;
          balance: number;
          games_played: number;
          games_won: number;
          dailyWinnings: number;
          weeklyWinnings: number;
          dailyWins: number;
          weeklyWins: number;
        }> = [];

        if (!rpcRes.error && Array.isArray(rpcRes.data)) {
          players = rpcRes.data
            .filter(
              (row: Record<string, unknown>) =>
                !excludedWinnerIds.has(Number(row.telegram_id)) &&
                !isProfileExcluded({
                  telegram_id: row.telegram_id,
                  username: row.username,
                }),
            )
            .slice(0, 50)
            .map((row: Record<string, unknown>) => {
              const tid = Number(row.telegram_id);
              return {
                telegram_id: tid,
                username: String(row.username || `Player_${tid}`),
                balance: Number(row.balance) || 0,
                games_played: Number(row.games_played) || 0,
                games_won: Number(row.games_won) || 0,
                dailyWinnings: Number(row.daily_winnings) || 0,
                weeklyWinnings: Number(row.weekly_winnings) || 0,
                dailyWins: Number(row.daily_wins) || 0,
                weeklyWins: Number(row.weekly_wins) || 0,
              };
            });
        } else {
          players = eligibleProfiles.slice(0, 50).map((p) => {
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
        }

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

      const excludedWinnerIds = new Set<number>(EXCLUDED_LEADERBOARD_IDS);
      const nameMap = new Map<number, string>();
      localProfiles.forEach((p) => {
        nameMap.set(Number(p.telegram_id), p.username || `Player_${p.telegram_id}`);
        if (isExcludedFromPublicLeaderboard(p)) {
          excludedWinnerIds.add(Number(p.telegram_id));
        }
      });

      const eligibleLocalProfiles = localProfiles.filter(
        (p) => !isExcludedFromPublicLeaderboard(p),
      );
      const filteredLocalGames = localGames.filter((g) => {
        const wId = Number(g.winner_id);
        if (!Number.isFinite(wId) || excludedWinnerIds.has(wId)) return false;
        const winnerName = nameMap.get(wId);
        return !isExcludedFromPublicLeaderboard({
          telegram_id: wId,
          username: winnerName || `Player_${wId}`,
        });
      });

      const winStats = new Map<
        number,
        { dailyWinnings: number; weeklyWinnings: number; dailyWins: number; weeklyWins: number }
      >();
      for (const g of filteredLocalGames) {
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

      const players = eligibleLocalProfiles.map((p) => {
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

      const recentHistory = filteredLocalGames.slice(0, 15).map((g) => ({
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

      const systemInstruction = `You are the official Customer Support AI Assistant for ETHIOLOTTORY BINGO, an Ethiopian Bingo gaming web application.
${langDirective}

Authoritative Platform Knowledge (always give exact, truthful details):
1. Supported Payment Providers: ONLY Telebirr (USSD *127# or Telebirr Super App) and CBE Birr (USSD *847# or CBE Birr App). Kacha, E-Birr, and M-Pesa are NOT supported.
2. Official Deposit / Payout Phone Number: 0950842537.
3. Deposit Rules: Minimum deposit is ${APP_CONFIG.WALLET.MIN_DEPOSIT_ETB} ETB and maximum deposit is ${APP_CONFIG.WALLET.MAX_DEPOSIT_ETB.toLocaleString()} ETB. After sending via Telebirr or CBE Birr to 0950842537, submit the amount and Transaction Ref ID in Wallet -> Deposit. If delayed, upload receipt screenshot in Payment Proof.
4. Withdrawal Rules: Minimum withdrawal is ${APP_CONFIG.WALLET.MIN_WITHDRAWAL_ETB} ETB and maximum withdrawal is ${APP_CONFIG.WALLET.MAX_WITHDRAWAL_ETB.toLocaleString()} ETB. Daily withdrawal hours: ${getWithdrawalWindowInfo().windowLabel}. Withdrawals are sent to the player's registered verified phone number via Telebirr or CBE Birr.
5. Bonus & Withdrawal Unlock Rule:
   - New Users receive ${APP_CONFIG.BONUS.NEW_USER_ETB} ETB welcome bonus on registration.
   - Invite / Referral Bonus: Every registered user gets a unique 5-digit ID and invite link (?ref=ID). When an invited friend enters that 5-digit ID or joins via the invite link, BOTH receive ${APP_CONFIG.BONUS.INVITE_BONUS_ETB} ETB invite bonus.
   - Withdrawal Rule for Bonus Players: To withdraw winnings, players MUST make a deposit (at least ${APP_CONFIG.WALLET.MIN_DEPOSIT_ETB} ETB) AND win at least 2 games AFTER their deposit.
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
          contents: `Create a viral social media promo post for ETHIOLOTTORY BINGO based on: "${topic.trim()}". Mention Telebirr/CBE Birr instant payouts, ${APP_CONFIG.BONUS.NEW_USER_ETB} ETB welcome bonus, and ${APP_CONFIG.BONUS.INVITE_BONUS_ETB} ETB invite rewards. ${langNote}`,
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
      const numericProofAmount = Number(amount) || 0;
      if (
        numericProofAmount > 0 &&
        (numericProofAmount < APP_CONFIG.WALLET.MIN_DEPOSIT_ETB ||
          numericProofAmount > APP_CONFIG.WALLET.MAX_DEPOSIT_ETB)
      ) {
        return res.status(400).json({
          error: `Deposit amount must be between ${APP_CONFIG.WALLET.MIN_DEPOSIT_ETB} and ${APP_CONFIG.WALLET.MAX_DEPOSIT_ETB.toLocaleString()} ETB`,
        });
      }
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

  // Public Withdrawal Window Status (synced to configured EAT schedule: closed 8 PM - 8 AM default)
  app.get("/api/wallet/withdrawal-window", (_req: Request, res: Response) => {
    return res.status(200).json({
      withdrawalWindow: getWithdrawalWindowInfo(),
    });
  });

  // Authoritative Player State, Transactions & Payment Proofs Sync (uses service-role Supabase or local fallback)
  app.get("/api/player/sync/:userId", async (req: Request, res: Response) => {
    try {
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
          const primaryMode = r.classic.playerCount > 0 ? r.classic : r.mini;
          const intervalMs = primaryMode.mode === "mini" ? 1500 : 2000;
          const elapsedMs = Math.max(0, Date.now() - r.startedAt);
          const calledCount = Math.min(
            primaryMode.drawOrder.length,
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
    if (!isVercel && supabase) {
      await clearLobbyStakes();
    }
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
