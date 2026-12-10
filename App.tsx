import React, { useState, useEffect, useRef, useCallback } from "react";
import { RefreshCw } from "lucide-react";
import {
  View,
  Language,
  User,
  SupabaseProfile,
  GameLobbyState,
  Transaction,
  PaymentProofItem,
} from "./types";
import { createTranslator, LANGUAGE_META } from "./services/i18n";
import { isAuthorizedAdminOrOwner, type WithdrawalWindowInfo } from "./config";
import { supabase } from "./services/supabaseClient";
import { getUserReferralId } from "./lib/utils";
import { safeReadJson } from "./lib/safeJson";
import { soundEngine } from "./services/soundEngine";
import Sidebar from "./components/Sidebar";
import WalletView from "./components/WalletView";
import HomeView from "./components/HomeView";
import LeaderboardView from "./components/LeaderboardView";
import HistoryView from "./components/HistoryView";
import ProfileView from "./components/ProfileView";
import HowToPlayView from "./components/HowToPlayView";
import BettingListView from "./components/BettingListView";
import CardSelectionView from "./components/CardSelectionView";
import GameView from "./components/GameView";
import PromoGenerator from "./components/PromoGenerator";
import SettingsView from "./components/SettingsView";
import AllCardsView from "./components/AllCardsView";
import PaymentProofView from "./components/PaymentProofView";
import LoginView from "./components/LoginView";
import SqlAdminView from "./components/SqlAdminView";
import CustomerAssistant from "./components/CustomerAssistant";
import AdminPortal from "./components/admin/AdminPortal";

const LOCAL_STORAGE_KEYS = {
  USER: "hb_user",
  AUTH: "hb_authenticated",
  SOUND: "hb_sound_enabled",
  LANG: "hb_language",
};

const VALID_LANGS: Language[] = [
  Language.ENGLISH,
  Language.AMHARIC,
  Language.OROMOO,
];

const INITIAL_GAME_STATE: GameLobbyState = {
  roundNumber: 1,
  status: "countdown",
  countdown_end: null,
  secondsRemaining: 59,
  players: 0,
  activeRound: null,
};

const PlayerApp: React.FC = () => {
  const [isLoading, setIsLoading] = useState(true);
  const [isAuthenticated, setIsAuthenticated] = useState(() => {
    return localStorage.getItem(LOCAL_STORAGE_KEYS.AUTH) === "true";
  });
  const [soundEnabled, setSoundEnabled] = useState(() => {
    const saved = localStorage.getItem(LOCAL_STORAGE_KEYS.SOUND);
    return saved === null ? true : saved === "true";
  });
  const [lang, setLang] = useState<Language>(() => {
    const saved = localStorage.getItem(LOCAL_STORAGE_KEYS.LANG) as Language | null;
    if (saved && VALID_LANGS.includes(saved)) {
      return saved;
    }
    return Language.ENGLISH;
  });
  const [isAssistantOpen, setIsAssistantOpen] = useState(false);

  const [user, setUser] = useState<User>(() => {
    const saved = localStorage.getItem(LOCAL_STORAGE_KEYS.USER);
    if (saved) {
      const parsed = JSON.parse(saved) as User;
      return {
        ...parsed,
        referral_id: getUserReferralId(parsed),
        isAdmin: isAuthorizedAdminOrOwner(parsed.email, parsed.phone || parsed.mobile),
      };
    }
    return {
      id: "guest",
      telegram_id: 0,
      referral_id: "10000",
      username: "Guest_Player",
      mobile: "",
      phone: "",
      balance: 25,
      bonus_balance: 0,
      games_played: 0,
      games_won: 0,
      games_won_after_deposit: 0,
      has_deposited: false,
      referrals: 0,
      photo: "https://api.dicebear.com/7.x/avataaars/svg?seed=Guest",
    };
  });

  // Handle Referral from URL (?ref=12345 or ?start=12345)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const ref = params.get("ref") || params.get("start");
    if (ref && /^\d{5}$/.test(ref.trim())) {
      localStorage.setItem("hb_referral_code", ref.trim());
    }
  }, []);

  const [syncedTransactions, setSyncedTransactions] = useState<Transaction[]>([]);
  const [syncedPaymentProofs, setSyncedPaymentProofs] = useState<PaymentProofItem[]>([]);
  const [syncedWithdrawalWindow, setSyncedWithdrawalWindow] = useState<WithdrawalWindowInfo | null>(null);
  const [liveNotif, setLiveNotif] = useState<{
    id: string;
    type: "success" | "warning" | "error";
    text: string;
  } | null>(null);

  const [isRefreshing, setIsRefreshing] = useState(false);
  const [pullDistance, setPullDistance] = useState(0);
  const mainScrollRef = useRef<HTMLElement | null>(null);
  const touchStartYRef = useRef<number | null>(null);
  const notifFiredInSyncRef = useRef(false);

  const syncBaselineReadyRef = useRef(false);
  const prevTxStatusMapRef = useRef<Map<string, string>>(new Map());
  const prevProofStatusMapRef = useRef<Map<string, string>>(new Map());
  const prevProfileSnapshotRef = useRef<{
    userId: number;
    balance: number;
    bonus_balance: number;
    phone_verified: boolean;
    account_status: "active" | "suspended" | "flagged";
  } | null>(null);

  const showLiveNotification = useCallback(
    (type: "success" | "warning" | "error", text: string) => {
      notifFiredInSyncRef.current = true;
      setLiveNotif({ id: `${Date.now()}`, type, text });
    },
    [],
  );

  useEffect(() => {
    if (!liveNotif) return;
    const timer = setTimeout(() => setLiveNotif(null), 6500);
    return () => clearTimeout(timer);
  }, [liveNotif]);

  const syncPlayerData = useCallback(async () => {
    const effectiveUserId = Number(user.telegram_id || user.id);
    if (!isAuthenticated || user.id === "guest" || !effectiveUserId || Number.isNaN(effectiveUserId)) {
      return;
    }

    try {
      const res = await fetch(`/api/player/sync/${effectiveUserId}`);
      if (res.status === 404) {
        setIsAuthenticated(false);
        setSyncedTransactions([]);
        setSyncedPaymentProofs([]);
        setUser({
          id: "guest",
          telegram_id: 0,
          username: "Guest_Player",
          mobile: "",
          phone: "",
          email: undefined,
          balance: 25,
          bonus_balance: 0,
          games_played: 0,
          games_won: 0,
          games_won_after_deposit: 0,
          has_deposited: false,
          referrals: 0,
          phone_verified: false,
          account_status: "active",
          photo: "https://api.dicebear.com/7.x/avataaars/svg?seed=Guest",
        });
        showLiveNotification("error", "Your account has been deleted or is no longer registered.");
        return;
      }
      const contentType = res.headers.get("content-type") || "";
      if (!res.ok || !contentType.includes("application/json")) return;
      const data = await safeReadJson<{
        profile?: SupabaseProfile & {
          phone_verified?: boolean;
          account_status?: "active" | "suspended" | "flagged";
        };
        transactions?: Transaction[];
        paymentProofs?: PaymentProofItem[];
        withdrawalWindow?: WithdrawalWindowInfo;
      }>(res);

      if (data.withdrawalWindow) {
        setSyncedWithdrawalWindow(data.withdrawalWindow);
      }

      const incomingProfile = data.profile;
      const incomingTxs = Array.isArray(data.transactions) ? data.transactions : [];
      const incomingProofs = Array.isArray(data.paymentProofs) ? data.paymentProofs : [];
      const tr = createTranslator(lang);

      if (incomingProfile) {
        const nextBal = Number(incomingProfile.balance ?? 0);
        const nextBon = Number(incomingProfile.bonus_balance ?? 0);
        const nextVerified = Boolean(incomingProfile.phone_verified);
        const nextStatus = incomingProfile.account_status || "active";

        const isSameUserBaseline =
          syncBaselineReadyRef.current &&
          prevProfileSnapshotRef.current?.userId === effectiveUserId;

        if (isSameUserBaseline && prevProfileSnapshotRef.current) {
          const prevSnap = prevProfileSnapshotRef.current;

          // Detect transaction status transitions (e.g., pending deposit -> completed/failed)
          let txNotifiedBalance = false;
          for (const tx of incomingTxs) {
            const oldStatus = prevTxStatusMapRef.current.get(tx.id);
            if (oldStatus && oldStatus !== tx.status) {
              if (tx.type === "deposit" && tx.status === "completed") {
                showLiveNotification(
                  "success",
                  tr("depositConfirmedNotif", { amount: tx.amount.toLocaleString() }),
                );
                txNotifiedBalance = true;
              } else if (tx.type === "deposit" && tx.status === "failed") {
                showLiveNotification(
                  "error",
                  tr("depositRejectedNotif", { amount: tx.amount.toLocaleString() }),
                );
              } else if (
                (tx.type === "withdrawal" || tx.type === "withdraw") &&
                tx.status === "completed"
              ) {
                showLiveNotification(
                  "success",
                  tr("withdrawalCompletedNotif", { amount: tx.amount.toLocaleString() }),
                );
              } else if (
                (tx.type === "withdrawal" || tx.type === "withdraw") &&
                tx.status === "failed"
              ) {
                showLiveNotification(
                  "warning",
                  tr("withdrawalRefundedNotif", { amount: tx.amount.toLocaleString() }),
                );
                txNotifiedBalance = true;
              } else if (tx.type === "transfer" && tx.status === "completed") {
                showLiveNotification(
                  "success",
                  tr("transferCompletedNotif", { amount: tx.amount.toLocaleString() }),
                );
              } else if (tx.type === "transfer" && tx.status === "failed") {
                showLiveNotification(
                  "warning",
                  tr("transferRefundedNotif", { amount: tx.amount.toLocaleString() }),
                );
                txNotifiedBalance = true;
              }
            }
          }

          // Detect payment proof review transitions
          for (const proof of incomingProofs) {
            const oldProofStatus = prevProofStatusMapRef.current.get(proof.id);
            if (oldProofStatus && oldProofStatus !== proof.status) {
              if (proof.status === "approved") {
                showLiveNotification(
                  "success",
                  tr("proofApprovedNotif", { ref: proof.ref_id }),
                );
                txNotifiedBalance = true;
              } else if (proof.status === "rejected") {
                showLiveNotification(
                  "error",
                  tr("proofRejectedNotif", { ref: proof.ref_id }),
                );
              }
            }
          }

          // Direct balance sync notification (from admin edit or game winnings)
          if (!txNotifiedBalance && Math.abs(nextBal - prevSnap.balance) >= 0.01) {
            showLiveNotification(
              nextBal > prevSnap.balance ? "success" : "warning",
              tr("balanceUpdatedNotif", { balance: nextBal.toLocaleString() }),
            );
          }

          if (Math.abs(nextBon - prevSnap.bonus_balance) >= 0.01) {
            showLiveNotification(
              "success",
              tr("bonusUpdatedNotif", { bonus: nextBon.toLocaleString() }),
            );
          }

          if (!prevSnap.phone_verified && nextVerified) {
            showLiveNotification("success", tr("phoneVerifiedNotif"));
          }

          if (prevSnap.account_status !== nextStatus) {
            if (nextStatus === "flagged") {
              showLiveNotification("warning", tr("accountFlaggedNotice"));
            } else if (nextStatus === "suspended") {
              showLiveNotification("error", tr("accountSuspendedNotice"));
            }
          }
        }

        prevProfileSnapshotRef.current = {
          userId: effectiveUserId,
          balance: nextBal,
          bonus_balance: nextBon,
          phone_verified: nextVerified,
          account_status: nextStatus,
        };
        prevTxStatusMapRef.current = new Map(incomingTxs.map((tx) => [tx.id, tx.status]));
        prevProofStatusMapRef.current = new Map(
          incomingProofs.map((p) => [p.id, p.status]),
        );
        syncBaselineReadyRef.current = true;

        setUser((prev) => {
          const cleanPhone =
            incomingProfile.phone && incomingProfile.phone !== "N/A"
              ? incomingProfile.phone
              : prev.phone || "";
          return {
            ...prev,
            id: incomingProfile.id || prev.id,
            telegram_id: incomingProfile.telegram_id || prev.telegram_id,
            referral_id:
              incomingProfile.referral_id ||
              String(incomingProfile.telegram_id || prev.telegram_id),
            username: incomingProfile.username ?? prev.username,
            balance: nextBal,
            bonus_balance: nextBon,
            games_played: incomingProfile.games_played ?? prev.games_played,
            has_deposited: incomingProfile.has_deposited ?? prev.has_deposited,
            games_won: incomingProfile.games_won ?? prev.games_won,
            mobile: cleanPhone,
            phone: cleanPhone,
            email: incomingProfile.email ?? prev.email,
            referrals: incomingProfile.referrals_count ?? prev.referrals,
            referrer_id: incomingProfile.referrer_id ?? prev.referrer_id,
            games_won_after_deposit:
              incomingProfile.games_won_after_deposit ?? prev.games_won_after_deposit,
            phone_verified: nextVerified,
            account_status: nextStatus,
            isAdmin: isAuthorizedAdminOrOwner(
              incomingProfile.email ?? prev.email,
              incomingProfile.phone ?? prev.phone ?? prev.mobile,
            ),
          };
        });
      }

      const playerOnlyTxs = incomingTxs.filter((tx) => {
        const meta = (tx.metadata || {}) as Record<string, unknown>;
        if (meta.adminAdjusted || meta.internalOnly) return false;
        const prov = String(
          tx.payment_provider || meta.provider || meta.method || meta.bank || "",
        ).toLowerCase();
        if (prov.includes("admin")) return false;
        const tType = String(tx.type || "").toLowerCase();
        if (tType === "admin_adjustment" || tType.includes("admin")) return false;
        const reason = String(meta.reason || tx.reconciliation_note || "").toLowerCase();
        if (
          reason.includes("admin adjustment") ||
          reason.includes("admin manual") ||
          reason.includes("admin bonus")
        ) {
          return false;
        }
        const allowed = new Set([
          "deposit",
          "withdraw",
          "withdrawal",
          "transfer",
          "bonus",
          "referral_bonus",
          "game_reward",
        ]);
        return allowed.has(tType);
      });

      setSyncedTransactions(playerOnlyTxs);
      setSyncedPaymentProofs(incomingProofs);
    } catch {
      // Silent retry on next poll tick
    }
  }, [isAuthenticated, user.id, user.telegram_id, lang, showLiveNotification]);

  // Authoritative Server Sync Polling (receives Admin & Supabase updates regardless of RLS)
  useEffect(() => {
    if (!isAuthenticated || user.id === "guest") {
      syncBaselineReadyRef.current = false;
      prevProfileSnapshotRef.current = null;
      prevTxStatusMapRef.current.clear();
      prevProofStatusMapRef.current.clear();
      return;
    }

    void syncPlayerData();
    const interval = setInterval(() => {
      void syncPlayerData();
    }, 4000);

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void syncPlayerData();
      }
    };
    window.addEventListener("focus", handleVisibility);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", handleVisibility);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [isAuthenticated, user.id, syncPlayerData]);

  // Optional Supabase Realtime listener (triggers instant sync if anon Realtime is enabled)
  useEffect(() => {
    if (isAuthenticated && user.id !== "guest" && supabase) {
      const client = supabase;
      const channel = client
        .channel("schema-db-changes")
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "profiles",
            filter: `telegram_id=eq.${user.telegram_id || user.id}`,
          },
          () => {
            void syncPlayerData();
          },
        )
        .subscribe();

      return () => {
        client.removeChannel(channel);
      };
    }
  }, [isAuthenticated, user.id, user.telegram_id, syncPlayerData]);

  const [viewStack, setViewStack] = useState<View[]>(["home"]);
  const [isSidebarOpen, setSidebarOpen] = useState(false);
  const [currentBet, setCurrentBet] = useState<number>(50);
  const [selectedCardIds, setSelectedCardIds] = useState<number[]>([]);
  const [gameMode, setGameMode] = useState<"classic" | "mini">("classic");
  const [isGameActive, setIsGameActive] = useState(false);
  const [matchStartTime, setMatchStartTime] = useState<number | null>(null);
  const [gameState, setGameState] = useState<GameLobbyState>(INITIAL_GAME_STATE);
  const [joinedMatch, setJoinedMatch] = useState<{
    roundNumber: number;
    cardIds: number[];
    betAmount: number;
    mode: "classic" | "mini";
  } | null>(null);
  const [activeMatch, setActiveMatch] = useState<{
    roundNumber: number;
    cardIds: number[];
    betAmount: number;
    mode: "classic" | "mini";
    startedAt: number;
    playerCount: number;
  } | null>(null);
  const dismissedRoundsRef = useRef<Set<number>>(new Set());

  // Persistence & Sound Engine + Language Sync
  useEffect(() => {
    localStorage.setItem(LOCAL_STORAGE_KEYS.USER, JSON.stringify(user));
    localStorage.setItem(LOCAL_STORAGE_KEYS.AUTH, isAuthenticated.toString());
    localStorage.setItem(LOCAL_STORAGE_KEYS.SOUND, soundEnabled.toString());
    localStorage.setItem(LOCAL_STORAGE_KEYS.LANG, lang);
    document.documentElement.lang = lang;
    document.title = createTranslator(lang)("brandFullName");
    soundEngine.setEnabled(soundEnabled);
  }, [user, isAuthenticated, soundEnabled, lang]);

  // Splash Delay
  useEffect(() => {
    const timer = setTimeout(() => {
      setIsLoading(false);
    }, 1500);
    return () => clearTimeout(timer);
  }, []);

  // Synchronized Multi-Round Lobby Polling (59s / 1-min shared timer across all players)
  useEffect(() => {
    if (!isAuthenticated) return;

    let cancelled = false;
    let inFlight = false;
    let activeController: AbortController | null = null;

    const syncGameState = async () => {
      if (cancelled || inFlight) return;
      if (typeof navigator !== "undefined" && navigator.onLine === false) return;

      inFlight = true;
      const controller = new AbortController();
      activeController = controller;

      try {
        const params = new URLSearchParams();
        if (joinedMatch?.roundNumber) {
          params.set("joinedRound", String(joinedMatch.roundNumber));
        }
        const effectiveUserId = user.telegram_id || user.id;
        if (effectiveUserId) {
          params.set("userId", String(effectiveUserId));
        }
        const res = await fetch(`/api/game/state?${params.toString()}`, {
          signal: controller.signal,
        });
        const contentType = res.headers.get("content-type") || "";
        if (!res.ok || !contentType.includes("application/json") || cancelled) return;
        const data = await safeReadJson<{
          roundNumber?: number;
          status?: GameLobbyState["status"];
          countdown_end?: string | null;
          secondsRemaining?: number;
          players?: number;
          totalCardsStaked?: number;
          activeRound?: GameLobbyState["activeRound"];
          joinedRoundState?: {
            roundNumber: number;
            status: string;
            startedAt: number;
            playerCount?: number;
          };
          userActiveRound?: {
            roundNumber: number;
            cardIds: number[];
            betAmount: number;
            mode: "classic" | "mini";
            startedAt: number;
            playerCount?: number;
          } | null;
        }>(res);
        if (cancelled) return;

        setGameState({
          roundNumber: data.roundNumber ?? 1,
          status: data.status || "countdown",
          countdown_end: data.countdown_end || null,
          secondsRemaining: typeof data.secondsRemaining === "number" ? data.secondsRemaining : 59,
          players: data.players ?? 0,
          totalCardsStaked: data.totalCardsStaked ?? 0,
          activeRound: data.activeRound || null,
        });

        if (
          joinedMatch &&
          data.joinedRoundState &&
          data.joinedRoundState.roundNumber === joinedMatch.roundNumber &&
          data.joinedRoundState.status === "playing" &&
          !isGameActive &&
          !dismissedRoundsRef.current.has(joinedMatch.roundNumber)
        ) {
          setActiveMatch({
            roundNumber: joinedMatch.roundNumber,
            cardIds: joinedMatch.cardIds,
            betAmount: joinedMatch.betAmount,
            mode: joinedMatch.mode,
            startedAt: data.joinedRoundState.startedAt,
            playerCount: data.joinedRoundState.playerCount || 1,
          });
          setSelectedCardIds(joinedMatch.cardIds);
          setCurrentBet(joinedMatch.betAmount);
          setGameMode(joinedMatch.mode);
          setMatchStartTime(data.joinedRoundState.startedAt);
          setIsGameActive(true);
          setJoinedMatch(null);
          setViewStack(["home", "game"]);
          setSidebarOpen(false);
          return;
        }

        if (
          !joinedMatch &&
          !isGameActive &&
          data.userActiveRound &&
          !dismissedRoundsRef.current.has(data.userActiveRound.roundNumber)
        ) {
          const uRound = data.userActiveRound;
          setActiveMatch({
            roundNumber: uRound.roundNumber,
            cardIds: uRound.cardIds,
            betAmount: uRound.betAmount,
            mode: uRound.mode,
            startedAt: uRound.startedAt,
            playerCount: uRound.playerCount || 1,
          });
          setSelectedCardIds(uRound.cardIds);
          setCurrentBet(uRound.betAmount);
          setGameMode(uRound.mode);
          setMatchStartTime(uRound.startedAt);
          setIsGameActive(true);
          setViewStack(["home", "game"]);
          setSidebarOpen(false);
        }
      } catch {
        // Silent retry on next poll tick during transient network errors or server restarts
      } finally {
        inFlight = false;
        if (activeController === controller) {
          activeController = null;
        }
      }
    };

    void syncGameState();
    const interval = setInterval(() => {
      void syncGameState();
    }, 1000);
    return () => {
      cancelled = true;
      clearInterval(interval);
      activeController?.abort();
    };
  }, [isAuthenticated, joinedMatch, isGameActive, user.telegram_id, user.id]);

  const t = createTranslator(lang);

  const cycleLanguage = () => {
    const idx = VALID_LANGS.indexOf(lang);
    const next = VALID_LANGS[(idx + 1) % VALID_LANGS.length];
    setLang(next);
  };

  const handleManualRefresh = useCallback(async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    notifFiredInSyncRef.current = false;
    try {
      const params = new URLSearchParams();
      if (joinedMatch?.roundNumber) {
        params.set("joinedRound", String(joinedMatch.roundNumber));
      }
      const effectiveUserId = user.telegram_id || user.id;
      if (effectiveUserId) {
        params.set("userId", String(effectiveUserId));
      }

      const [, gameRes] = await Promise.all([
        syncPlayerData(),
        fetch(`/api/game/state?${params.toString()}`).catch(() => null),
      ]);

      if (gameRes && gameRes.ok) {
        const gData = await safeReadJson<{
          roundNumber?: number;
          status?: GameLobbyState["status"];
          countdown_end?: string | null;
          secondsRemaining?: number;
          players?: number;
          totalCardsStaked?: number;
          activeRound?: GameLobbyState["activeRound"];
        }>(gameRes).catch(() => null);
        if (gData) {
          setGameState((prev) => ({
            ...prev,
            roundNumber: gData.roundNumber ?? prev.roundNumber,
            status: gData.status || prev.status,
            countdown_end: gData.countdown_end || prev.countdown_end,
            secondsRemaining:
              typeof gData.secondsRemaining === "number"
                ? gData.secondsRemaining
                : prev.secondsRemaining,
            players: gData.players ?? prev.players,
            totalCardsStaked: gData.totalCardsStaked ?? prev.totalCardsStaked,
            activeRound: gData.activeRound || prev.activeRound,
          }));
        }
      }

      if (!notifFiredInSyncRef.current) {
        showLiveNotification("success", createTranslator(lang)("refreshedSuccess"));
      }
    } finally {
      setIsRefreshing(false);
      setPullDistance(0);
    }
  }, [
    isRefreshing,
    joinedMatch?.roundNumber,
    user.telegram_id,
    user.id,
    syncPlayerData,
    lang,
    showLiveNotification,
  ]);

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center h-screen w-full bg-hb-bg overflow-hidden relative">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,_var(--tw-gradient-stops))] from-sky-500/10 via-transparent to-transparent opacity-60"></div>

        <div className="relative z-10 flex flex-col items-center">
          <div className="w-32 h-32 bg-sky-500/10 rounded-[2.5rem] p-4 shadow-2xl border border-sky-400/25 animate-bounce-slow flex items-center justify-center relative group">
            <div className="absolute inset-0 bg-sky-400/10 rounded-[2.5rem] blur-xl group-hover:blur-2xl transition-all"></div>
            <img
              src="/assets/ethiolottory-logo.png"
              alt={t("brandFullName")}
              className="w-full h-full object-contain relative z-10 drop-shadow-[0_8px_20px_rgba(56,189,248,0.3)]"
            />
          </div>
          <div className="mt-8 flex flex-col items-center gap-3">
            <h1 className="font-black italic tracking-tighter uppercase animate-pulse flex flex-col items-center leading-tight drop-shadow-[0_2px_12px_rgba(56,189,248,0.4)]">
              <span className="text-2xl text-sky-400">{t("brandPrimary")}</span>
              <span className="text-sky-300 text-3xl">{t("brandSecondary")}</span>
            </h1>
            <div className="flex gap-1.5 item-center">
              <div
                className="w-1.5 h-1.5 rounded-full bg-hb-gold animate-bounce"
                style={{ animationDelay: "0ms" }}
              ></div>
              <div
                className="w-1.5 h-1.5 rounded-full bg-hb-gold animate-bounce"
                style={{ animationDelay: "150ms" }}
              ></div>
              <div
                className="w-1.5 h-1.5 rounded-full bg-hb-gold animate-bounce"
                style={{ animationDelay: "300ms" }}
              ></div>
            </div>
          </div>
          <p className="mt-6 text-[10px] font-black text-hb-muted uppercase tracking-[0.4em] opacity-40">
            {t("loading")}
          </p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <>
        <LoginView
          lang={lang}
          onLangChange={setLang}
          onOpenAssistant={() => setIsAssistantOpen(true)}
          onLogin={(data) => {
            setIsAuthenticated(true);
            setUser((prev) => {
              const rawPhone =
                data?.phone ||
                (data && "phoneNumber" in data
                  ? (data as Record<string, string>).phoneNumber
                  : "") ||
                "";
              const cleanPhone = rawPhone && rawPhone !== "N/A" ? rawPhone : "";
              const mobile9Digit =
                cleanPhone && cleanPhone.includes("+251")
                  ? cleanPhone.replace("+251", "")
                  : cleanPhone;

              const referralId = getUserReferralId({
                referral_id: data?.referral_id,
                telegram_id: data?.telegram_id,
                id: mobile9Digit || data?.id,
              });

              return {
                ...prev,
                id: mobile9Digit || data?.id || data?.telegram_id?.toString() || "guest",
                telegram_id: data?.telegram_id || Number(referralId),
                referral_id: referralId,
                referrer_id: data?.referrer_id,
                username: data?.username || "BingoUser",
                mobile: cleanPhone,
                phone: cleanPhone,
                email: data?.email || undefined,
                balance: data?.balance ?? 25,
                bonus_balance: data?.bonus_balance ?? 0,
                games_played: data?.games_played ?? 0,
                has_deposited: data?.has_deposited ?? false,
                games_won: data?.games_won ?? 0,
                referrals: data?.referrals_count ?? prev.referrals ?? 0,
                photo: data?.profile_picture_url || prev.photo,
                games_won_after_deposit: data?.games_won_after_deposit ?? 0,
                phone_verified: Boolean(data?.phone_verified),
                account_status:
                  (data as { account_status?: "active" | "suspended" | "flagged" })
                    ?.account_status || "active",
                isAdmin: isAuthorizedAdminOrOwner(data?.email, cleanPhone || data?.phone),
              };
            });

            localStorage.removeItem("hb_referral_code");
          }}
        />
        <CustomerAssistant
          isOpen={isAssistantOpen}
          onClose={() => setIsAssistantOpen(false)}
          lang={lang}
          isAuthenticated={false}
        />
      </>
    );
  }

  const currentView = viewStack[viewStack.length - 1];

  const navigateTo = (view: View, reset = false) => {
    const canAccessAdmin = isAuthorizedAdminOrOwner(user.email, user.phone || user.mobile);
    const targetView: View =
      (view === "promo" || view === "sql-admin") && !canAccessAdmin ? "home" : view;
    if (reset) {
      if (targetView === "home") {
        setViewStack(["home"]);
      } else {
        setViewStack(["home", targetView]);
      }
    } else {
      setViewStack((prev) => [...prev, targetView]);
    }
    setSidebarOpen(false);
  };

  const goBack = () => {
    if (viewStack.length > 1) {
      setViewStack((prev) => prev.slice(0, -1));
    }
  };

  const handleStartGame = async (cardIds: number[], stakedRoundNumber?: number) => {
    const targetRound = stakedRoundNumber || gameState.roundNumber;
    setSelectedCardIds(cardIds);
    setJoinedMatch({
      roundNumber: targetRound,
      cardIds,
      betAmount: currentBet,
      mode: gameMode,
    });

    try {
      const res = await fetch("/api/game/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: user.telegram_id || user.id,
          username: user.username,
          cardIds,
          betAmount: currentBet,
          mode: gameMode,
        }),
      });
      if (res.ok) {
        const data = await safeReadJson<{
          roundNumber?: number;
          countdown_end?: string | null;
          secondsRemaining?: number;
          players?: number;
        }>(res);
        setGameState((prev) => ({
          ...prev,
          roundNumber: data.roundNumber ?? prev.roundNumber,
          countdown_end: data.countdown_end ?? prev.countdown_end,
          secondsRemaining: data.secondsRemaining ?? prev.secondsRemaining,
          players: data.players ?? prev.players,
        }));
      }
    } catch (err) {
      console.error("Failed to confirm lobby join:", err);
    }

    navigateTo("home", true);
  };

  const handleQuickPlayFromGallery = (
    cardId: number,
    mode: "classic" | "mini",
  ) => {
    setGameMode(mode);
    setCurrentBet(50);
    setSelectedCardIds([cardId]);
    navigateTo("betting-list");
  };

  return (
    <div className="flex flex-col h-screen w-full bg-hb-bg text-white shadow-2xl overflow-hidden relative font-sans">
      {/* Header Container */}
      <div className="z-30 shadow-md sticky top-0 w-full bg-hb-blueblack border-b border-hb-border/50">
        <div className="max-w-md mx-auto">
          <header className="px-4 py-3 flex items-center justify-between h-[72px] gap-2">
            <div className="flex items-center gap-1 shrink-0">
              {viewStack.length > 1 ? (
                <button
                  onClick={goBack}
                  className="touch-target -ml-1 text-xl text-hb-muted active:scale-90 transition-transform hover:text-hb-gold"
                >
                  <i className="fas fa-arrow-left"></i>
                </button>
              ) : (
                <button
                  onClick={() => setSidebarOpen(true)}
                  className="touch-target -ml-1 text-xl text-hb-muted active:scale-90 transition-transform hover:text-white"
                >
                  <i className="fas fa-bars"></i>
                </button>
              )}
              <button
                type="button"
                onClick={cycleLanguage}
                title={t("languageLabel")}
                className="px-2 py-1 rounded-lg bg-hb-surface border border-hb-border text-[10px] font-black text-hb-gold hover:border-hb-gold transition-colors"
              >
                {LANGUAGE_META[lang].shortLabel}
              </button>
            </div>

            <div className="flex flex-col items-center gap-1 flex-1 min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-9 h-9 bg-sky-500/10 border border-sky-400/25 rounded-xl p-1 flex items-center justify-center shadow-lg shrink-0">
                  <img
                    src="/assets/ethiolottory-logo.png"
                    alt={t("brandFullName")}
                    className="w-full h-full object-contain drop-shadow-[0_2px_8px_rgba(56,189,248,0.28)]"
                  />
                </div>
                <div className="flex flex-col items-center leading-tight font-black italic tracking-tighter uppercase min-w-0 drop-shadow-[0_2px_8px_rgba(56,189,248,0.3)]">
                  <span className="text-[13px] sm:text-[15px] text-sky-400 truncate max-w-[155px]">
                    {t("brandPrimary")}
                  </span>
                  <span className="text-sky-300 text-sm sm:text-base leading-none">
                    {t("brandSecondary")}
                  </span>
                </div>
              </div>
              <div className="bg-hb-gold text-hb-blueblack px-3 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-tighter shadow-sm truncate max-w-full">
                {t("appTitlePool")}
              </div>
            </div>

            <div className="flex flex-col items-end shrink-0 min-w-[82px]">
              <span className="text-[9px] text-hb-muted uppercase font-bold tracking-wider mb-1">
                {t("balanceLabel")}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleManualRefresh()}
                  disabled={isRefreshing}
                  aria-label={t("refreshBtn")}
                  title={t("refreshBtn")}
                  className="w-7 h-7 rounded-xl bg-hb-surface border border-hb-border hover:border-sky-400/60 text-sky-400 flex items-center justify-center active:scale-90 transition-all disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
                </button>
                <div className="flex items-center gap-1 bg-hb-surface px-2.5 py-1 rounded-xl border border-hb-border">
                  <span className="font-bold text-hb-gold text-[13px] drop-shadow-sm tabular-nums">
                    {user.balance.toLocaleString()}
                  </span>
                </div>
              </div>
            </div>
          </header>
        </div>

        {/* Live Admin & Supabase Sync Notification Toast */}
        {liveNotif && (
          <div className="max-w-md mx-auto px-4 pb-2">
            <div
              className={`rounded-xl border px-3.5 py-2.5 text-xs font-bold flex items-center justify-between gap-2 shadow-lg animate-in fade-in slide-in-from-top-2 ${
                liveNotif.type === "success"
                  ? "bg-emerald-950/90 border-emerald-500/40 text-emerald-300"
                  : liveNotif.type === "warning"
                    ? "bg-amber-950/90 border-amber-500/40 text-amber-300"
                    : "bg-red-950/90 border-red-500/40 text-red-300"
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <i
                  className={`fas ${
                    liveNotif.type === "success"
                      ? "fa-circle-check text-emerald-400"
                      : liveNotif.type === "warning"
                        ? "fa-triangle-exclamation text-amber-400"
                        : "fa-circle-xmark text-red-400"
                  } shrink-0`}
                ></i>
                <span className="truncate">{liveNotif.text}</span>
              </div>
              <button
                type="button"
                onClick={() => setLiveNotif(null)}
                className="opacity-70 hover:opacity-100 shrink-0 px-1"
              >
                <i className="fas fa-times"></i>
              </button>
            </div>
          </div>
        )}

        {/* Flagged Account Notice */}
        {user.account_status === "flagged" && (
          <div className="max-w-md mx-auto px-4 pb-2">
            <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 px-3.5 py-2 text-[11px] font-bold text-amber-300 flex items-center gap-2">
              <i className="fas fa-triangle-exclamation shrink-0"></i>
              <span>{t("accountFlaggedNotice")}</span>
            </div>
          </div>
        )}

        {/* Persistent Active Match Banner */}
        {isGameActive && currentView !== "game" && (
          <button
            onClick={() => navigateTo("game", true)}
            className="w-full bg-hb-surface border-y border-hb-gold/30 text-hb-gold py-2.5 px-5 flex items-center justify-between animate-pulse"
          >
            <div className="flex items-center gap-3">
              <div className="w-2 h-2 rounded-full bg-hb-gold animate-ping"></div>
              <span className="text-[11px] font-black uppercase tracking-widest">
                {t("liveGameActive")}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold uppercase opacity-80">
                {t("reEnter")}
              </span>
              <i className="fas fa-external-link-alt text-[10px]"></i>
            </div>
          </button>
        )}
      </div>

      {/* Main Content Area (with Pull-to-Refresh support) */}
      <main
        ref={mainScrollRef}
        onTouchStart={(e) => {
          if (mainScrollRef.current && mainScrollRef.current.scrollTop <= 0 && !isRefreshing) {
            touchStartYRef.current = e.touches[0].clientY;
          } else {
            touchStartYRef.current = null;
          }
        }}
        onTouchMove={(e) => {
          if (touchStartYRef.current === null || isRefreshing) return;
          const delta = e.touches[0].clientY - touchStartYRef.current;
          if (delta > 0 && (!mainScrollRef.current || mainScrollRef.current.scrollTop <= 0)) {
            setPullDistance(Math.min(84, delta * 0.55));
          } else if (delta < 0) {
            setPullDistance(0);
          }
        }}
        onTouchEnd={() => {
          if (pullDistance >= 52 && !isRefreshing) {
            void handleManualRefresh();
          } else {
            setPullDistance(0);
          }
          touchStartYRef.current = null;
        }}
        className="flex-1 overflow-y-auto pb-28 w-full bg-transparent"
      >
        {(pullDistance > 8 || isRefreshing) && (
          <div
            className="max-w-md mx-auto flex items-center justify-center gap-2 text-[11px] font-bold text-sky-400 transition-all overflow-hidden"
            style={{ height: isRefreshing ? 36 : Math.round(pullDistance * 0.55) }}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
            <span>
              {isRefreshing
                ? t("refreshingText")
                : pullDistance >= 52
                  ? t("releaseToRefreshText")
                  : t("pullToRefreshText")}
            </span>
          </div>
        )}
        <div className="max-w-md mx-auto min-h-full">
          {user.account_status === "suspended" ? (
            <div className="p-6 mt-8">
              <div className="bg-red-950/60 border border-red-500/40 rounded-3xl p-7 text-center space-y-4">
                <div className="w-14 h-14 mx-auto rounded-2xl bg-red-500/15 border border-red-500/30 flex items-center justify-center text-red-400 text-2xl">
                  <i className="fas fa-ban"></i>
                </div>
                <h2 className="text-lg font-black text-white uppercase">
                  {t("suspendedBadge")}
                </h2>
                <p className="text-xs font-semibold text-red-200 leading-relaxed">
                  {t("accountSuspendedNotice")}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setIsAuthenticated(false);
                    setSyncedTransactions([]);
                    setSyncedPaymentProofs([]);
                    setUser({
                      id: "guest",
                      telegram_id: 0,
                      username: "Guest_Player",
                      mobile: "",
                      phone: "",
                      email: undefined,
                      balance: 25,
                      bonus_balance: 0,
                      games_played: 0,
                      games_won: 0,
                      games_won_after_deposit: 0,
                      has_deposited: false,
                      referrals: 0,
                      phone_verified: false,
                      account_status: "active",
                      photo: "https://api.dicebear.com/7.x/avataaars/svg?seed=Guest",
                    });
                  }}
                  className="w-full py-3 rounded-xl bg-white text-slate-900 font-black text-xs uppercase tracking-wider"
                >
                  {t("logoutGame")}
                </button>
              </div>
            </div>
          ) : (
            <>
              {currentView === "home" && (
                <HomeView
                  onQuickPlay={() => navigateTo("betting-list")}
                  onOpenAssistant={() => setIsAssistantOpen(true)}
                  lang={lang}
                  gameState={gameState}
                  joinedMatch={joinedMatch}
                />
              )}
              {currentView === "wallet" && (
                <WalletView
                  user={user}
                  setUser={setUser}
                  lang={lang}
                  syncedTransactions={syncedTransactions}
                  syncedWithdrawalWindow={syncedWithdrawalWindow}
                  onSyncNow={syncPlayerData}
                />
              )}
              {currentView === "leaderboard" && (
                <LeaderboardView lang={lang} onPlay={() => navigateTo("betting-list")} />
              )}
              {currentView === "history" && <HistoryView user={user} lang={lang} />}
              {currentView === "profile" && (
                <ProfileView user={user} setUser={setUser} lang={lang} />
              )}
              {currentView === "how-to-play" && <HowToPlayView lang={lang} />}
              {currentView === "all-cards" && (
                <AllCardsView lang={lang} onQuickPlay={handleQuickPlayFromGallery} />
              )}
              {currentView === "payment-proof" && (
                <PaymentProofView
                  user={user}
                  lang={lang}
                  syncedProofs={syncedPaymentProofs}
                  onSyncNow={syncPlayerData}
                />
              )}
          {currentView === "betting-list" && (
            <BettingListView
              mode={gameMode}
              lang={lang}
              onModeChange={setGameMode}
              onSelectBet={(amt) => {
                setCurrentBet(amt);
                navigateTo("card-selection");
              }}
            />
          )}
          {currentView === "card-selection" && (
            <CardSelectionView
              betAmount={currentBet}
              mode={gameMode}
              lang={lang}
              user={user}
              setUser={setUser}
              roundNumber={gameState.roundNumber}
              countdownEnd={gameState.countdown_end}
              playersCount={gameState.players}
              onSelectCard={handleStartGame}
            />
          )}
          {currentView === "game" &&
            (activeMatch || (selectedCardIds.length > 0 && matchStartTime !== null)) && (
              <GameView
                cardIds={activeMatch?.cardIds || selectedCardIds}
                betAmount={activeMatch?.betAmount || currentBet}
                mode={activeMatch?.mode || gameMode}
                lang={lang}
                user={user}
                setUser={setUser}
                matchStartTime={activeMatch?.startedAt || matchStartTime || Date.now()}
                roundNumber={activeMatch?.roundNumber}
                playerCount={activeMatch?.playerCount}
                soundEnabled={soundEnabled}
                onClose={() => {
                  if (activeMatch?.roundNumber) {
                    dismissedRoundsRef.current.add(activeMatch.roundNumber);
                  }
                  setActiveMatch(null);
                  setIsGameActive(false);
                  setMatchStartTime(null);
                  navigateTo("home", true);
                }}
              />
            )}
          {currentView === "promo" &&
            isAuthorizedAdminOrOwner(user.email, user.phone || user.mobile) && (
            <PromoGenerator lang={lang} />
          )}
          {currentView === "promo" &&
            !isAuthorizedAdminOrOwner(user.email, user.phone || user.mobile) && (
            <HomeView
              onQuickPlay={() => navigateTo("betting-list")}
              onOpenAssistant={() => setIsAssistantOpen(true)}
              lang={lang}
              gameState={gameState}
              joinedMatch={joinedMatch}
            />
          )}
          {currentView === "sql-admin" &&
            isAuthorizedAdminOrOwner(user.email, user.phone || user.mobile) && (
            <SqlAdminView user={user} />
          )}
          {currentView === "sql-admin" &&
            !isAuthorizedAdminOrOwner(user.email, user.phone || user.mobile) && (
            <HomeView
              onQuickPlay={() => navigateTo("betting-list")}
              onOpenAssistant={() => setIsAssistantOpen(true)}
              lang={lang}
              gameState={gameState}
              joinedMatch={joinedMatch}
            />
          )}
          {currentView === "settings" && (
            <SettingsView
              lang={lang}
              onLangChange={setLang}
              onOpenAssistant={() => setIsAssistantOpen(true)}
              soundEnabled={soundEnabled}
              onToggleSound={() => {
                const next = !soundEnabled;
                setSoundEnabled(next);
                soundEngine.setEnabled(next);
                if (next) {
                  soundEngine.unlockAudio();
                  soundEngine.playNumberCalled();
                }
              }}
            />
          )}
            </>
          )}
        </div>
      </main>

      {/* Floating AI Assistant Trigger */}
      {currentView !== "game" && !isAssistantOpen && (
        <button
          type="button"
          onClick={() => setIsAssistantOpen(true)}
          aria-label={t("aiAssistantTitle")}
          className="fixed bottom-24 right-4 z-40 w-13 h-13 px-3.5 py-3 rounded-2xl bg-hb-gold text-hb-blueblack font-black shadow-[0_8px_25px_rgba(255,215,0,0.35)] border-2 border-hb-bg flex items-center gap-2 active:scale-95 hover:brightness-110 transition-all"
        >
          <i className="fas fa-robot text-base"></i>
          <span className="text-[10px] font-black uppercase tracking-wider hidden sm:inline">
            {t("openAiAssistant")}
          </span>
        </button>
      )}

      {/* Footer Navigation */}
      <nav className="fixed bottom-0 left-0 right-0 w-full bg-hb-blueblack/95 backdrop-blur-xl border-t border-hb-border z-40 pb-safe shadow-2xl">
        <div className="max-w-md mx-auto flex items-center justify-around px-2 py-4">
          <FooterItem
            icon="fa-wallet"
            label={t("wallet")}
            active={currentView === "wallet"}
            onClick={() => navigateTo("wallet", true)}
          />
          <FooterItem
            icon="fa-trophy"
            label={t("leaderboard")}
            active={currentView === "leaderboard"}
            onClick={() => navigateTo("leaderboard", true)}
          />

          <div className="relative -mt-14">
            <button
              onClick={() => {
                if (isGameActive) {
                  navigateTo("game", true);
                } else {
                  navigateTo("betting-list", true);
                }
              }}
              className={`w-[56px] h-[56px] bg-hb-gold rounded-full border-[4px] border-hb-bg shadow-[0_0_20px_rgba(255,215,0,0.3)] flex items-center justify-center text-hb-blueblack text-2xl transition-all active:scale-90 hover:brightness-110 ${currentView === "betting-list" || isGameActive ? "ring-4 ring-hb-gold/20" : ""}`}
            >
              <i
                className={`fas ${isGameActive ? "fa-external-link-alt" : "fa-play"} ${!isGameActive && "ml-1"}`}
              ></i>
            </button>
          </div>

          <FooterItem
            icon="fa-history"
            label={t("history")}
            active={currentView === "history"}
            onClick={() => navigateTo("history", true)}
          />
          <FooterItem
            icon="fa-question-circle"
            label={t("howToPlay")}
            active={currentView === "how-to-play"}
            onClick={() => navigateTo("how-to-play", true)}
          />
        </div>
      </nav>

      {isSidebarOpen && (
        <Sidebar
          currentLang={lang}
          onLangChange={setLang}
          onOpenAssistant={() => setIsAssistantOpen(true)}
          onClose={() => setSidebarOpen(false)}
          onNavigate={(v) => navigateTo(v, true)}
          soundEnabled={soundEnabled}
          onToggleSound={() => {
            const next = !soundEnabled;
            setSoundEnabled(next);
            soundEngine.setEnabled(next);
            if (next) {
              soundEngine.unlockAudio();
              soundEngine.playNumberCalled();
            }
          }}
          onLogout={() => {
            setIsAuthenticated(false);
            setSyncedTransactions([]);
            setSyncedPaymentProofs([]);
            setUser({
              id: "guest",
              telegram_id: 0,
              username: "Guest_Player",
              mobile: "",
              phone: "",
              email: undefined,
              balance: 25,
              bonus_balance: 0,
              games_played: 0,
              games_won: 0,
              games_won_after_deposit: 0,
              has_deposited: false,
              referrals: 0,
              phone_verified: false,
              account_status: "active",
              photo: "https://api.dicebear.com/7.x/avataaars/svg?seed=Guest",
            });
            setSidebarOpen(false);
          }}
          user={user}
        />
      )}

      <CustomerAssistant
        isOpen={isAssistantOpen}
        onClose={() => setIsAssistantOpen(false)}
        lang={lang}
        user={user}
        isAuthenticated={isAuthenticated}
      />

      <style>{`
        .pb-safe {
          padding-bottom: env(safe-area-inset-bottom, 0);
        }
      `}</style>
    </div>
  );
};

const FooterItem: React.FC<{
  icon: string;
  label: string;
  active: boolean;
  onClick: () => void;
}> = ({ icon, label, active, onClick }) => (
  <button
    onClick={onClick}
    className={`flex flex-col items-center justify-center flex-1 transition-all ${active ? `text-hb-gold scale-105` : "text-hb-muted hover:text-white"}`}
  >
    <div
      className={`w-10 h-10 rounded-full flex items-center justify-center mb-0.5 transition-all ${active ? "bg-hb-gold/10" : "bg-transparent"}`}
    >
      <i className={`fas ${icon} text-[20px]`}></i>
    </div>
    <span className="text-[9px] font-bold uppercase tracking-tight">
      {label}
    </span>
  </button>
);

const App: React.FC = () => {
  if (typeof window !== "undefined" && window.location.pathname.startsWith("/admin")) {
    return <AdminPortal />;
  }
  return <PlayerApp />;
};

export default App;
