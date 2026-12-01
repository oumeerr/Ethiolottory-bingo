import React, { useState, useEffect, useRef } from "react";
import { View, Language, User, SupabaseProfile, GameLobbyState } from "./types";
import { createTranslator, LANGUAGE_META } from "./services/i18n";
import { supabase } from "./services/supabaseClient";
import { getUserReferralId } from "./lib/utils";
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
      };
    }
    return {
      id: "guest",
      telegram_id: 0,
      referral_id: "10000",
      username: "Guest_Player",
      mobile: "N/A",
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

  // Realtime Data Subscription
  useEffect(() => {
    if (isAuthenticated && user.id !== "guest" && supabase) {
      const client = supabase;
      const channel = client
        .channel("schema-db-changes")
        .on(
          "postgres_changes",
          {
            event: "UPDATE",
            schema: "public",
            table: "profiles",
            filter: `telegram_id=eq.${user.telegram_id || user.id}`,
          },
          (payload) => {
            const data = payload.new as SupabaseProfile;
            setUser((prev) => {
              const newBalance = data.balance ?? prev.balance;
              return {
                ...prev,
                username: data.username ?? prev.username,
                balance: newBalance,
                bonus_balance: data.bonus_balance ?? prev.bonus_balance,
                games_played: data.games_played ?? prev.games_played,
                has_deposited: data.has_deposited ?? prev.has_deposited,
                games_won: data.games_won ?? prev.games_won,
                mobile: data.phone ?? prev.mobile,
                referrals: data.referrals_count ?? prev.referrals,
                referrer_id: data.referrer_id ?? prev.referrer_id,
                games_won_after_deposit:
                  data.games_won_after_deposit ?? prev.games_won_after_deposit,
              };
            });
          },
        )
        .subscribe();

      return () => {
        client.removeChannel(channel);
      };
    }
  }, [isAuthenticated, user.id, user.telegram_id]);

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
    const syncGameState = async () => {
      try {
        const params = new URLSearchParams();
        if (joinedMatch?.roundNumber) {
          params.set("joinedRound", String(joinedMatch.roundNumber));
        }
        const effectiveUserId = user.telegram_id || user.id;
        if (effectiveUserId) {
          params.set("userId", String(effectiveUserId));
        }
        const res = await fetch(`/api/game/state?${params.toString()}`);
        const contentType = res.headers.get("content-type") || "";
        if (!res.ok || !contentType.includes("application/json") || cancelled) return;
        const data = await res.json();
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
      } catch (err) {
        console.error("Failed to sync shared game state:", err);
      }
    };

    syncGameState();
    const interval = setInterval(syncGameState, 1000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [isAuthenticated, joinedMatch, isGameActive, user.telegram_id, user.id]);

  const t = createTranslator(lang);

  const cycleLanguage = () => {
    const idx = VALID_LANGS.indexOf(lang);
    const next = VALID_LANGS[(idx + 1) % VALID_LANGS.length];
    setLang(next);
  };

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center h-screen w-full bg-hb-bg overflow-hidden relative">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,_var(--tw-gradient-stops))] from-green-900/10 via-transparent to-transparent opacity-50"></div>

        <div className="relative z-10 flex flex-col items-center">
          <div className="w-32 h-32 bg-orange-600/20 rounded-[2.5rem] p-4 shadow-2xl border border-orange-500/30 animate-bounce-slow flex items-center justify-center relative group">
            <div className="absolute inset-0 bg-orange-500/10 rounded-[2.5rem] blur-xl group-hover:blur-2xl transition-all"></div>
            <div className="flex font-black text-6xl italic tracking-tighter">
              <span className="text-green-500">E</span>
              <span className="text-yellow-400">L</span>
              <span className="text-red-500">B</span>
            </div>
          </div>
          <div className="mt-8 flex flex-col items-center gap-3">
            <h1 className="font-black italic tracking-tighter uppercase animate-pulse flex flex-col items-center leading-none">
              <div className="text-2xl">
                <span className="text-green-500">ETHIO</span>
                <span className="text-yellow-400">LOTTORY</span>
              </div>
              <span className="text-red-500 text-3xl">BINGO</span>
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
              const phone =
                data?.phone ||
                (data && "phoneNumber" in data
                  ? (data as Record<string, string>).phoneNumber
                  : null) ||
                prev.mobile;
              const mobile9Digit =
                phone && phone.includes("+251") ? phone.replace("+251", "") : phone;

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
                mobile: phone,
                phone: data?.phone || phone,
                balance: data?.balance ?? 25,
                bonus_balance: data?.bonus_balance ?? 0,
                games_played: data?.games_played ?? 0,
                has_deposited: data?.has_deposited ?? false,
                games_won: data?.games_won ?? 0,
                referrals: data?.referrals_count ?? prev.referrals ?? 0,
                photo: data?.profile_picture_url || prev.photo,
                games_won_after_deposit: data?.games_won_after_deposit ?? 0,
                isAdmin: data?.is_admin || false,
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
    if (reset) {
      if (view === "home") {
        setViewStack(["home"]);
      } else {
        setViewStack(["home", view]);
      }
    } else {
      setViewStack((prev) => [...prev, view]);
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
        const data = await res.json();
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
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 bg-hb-surface border border-hb-border rounded-xl flex items-center justify-center shadow-lg shrink-0">
                  <div className="flex font-black text-xs italic tracking-tighter">
                    <span className="text-green-500">E</span>
                    <span className="text-yellow-400">L</span>
                    <span className="text-red-500">B</span>
                  </div>
                </div>
                <div className="flex flex-col items-center leading-none font-black italic tracking-tighter uppercase">
                  <div className="text-base">
                    <span className="text-green-500">ETHIO</span>
                    <span className="text-yellow-400">LOTTORY</span>
                  </div>
                  <span className="text-red-500 text-lg">BINGO</span>
                </div>
              </div>
              <div className="bg-hb-gold text-hb-blueblack px-3 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-tighter shadow-sm truncate max-w-full">
                {t("appTitlePool")}
              </div>
            </div>

            <div className="flex flex-col items-end shrink-0 min-w-[78px]">
              <span className="text-[9px] text-hb-muted uppercase font-bold tracking-wider mb-1">
                {t("balanceLabel")}
              </span>
              <div className="flex items-center gap-1 bg-hb-surface px-3 py-1 rounded-xl border border-hb-border">
                <span className="font-bold text-hb-gold text-[13px] drop-shadow-sm tabular-nums">
                  {user.balance.toLocaleString()}
                </span>
              </div>
            </div>
          </header>
        </div>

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

      {/* Main Content Area */}
      <main className="flex-1 overflow-y-auto pb-28 w-full bg-transparent">
        <div className="max-w-md mx-auto min-h-full">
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
            <WalletView user={user} setUser={setUser} lang={lang} />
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
            <PaymentProofView user={user} lang={lang} />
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
          {currentView === "promo" && user.isAdmin && <PromoGenerator lang={lang} />}
          {currentView === "promo" && !user.isAdmin && (
            <HomeView
              onQuickPlay={() => navigateTo("betting-list")}
              onOpenAssistant={() => setIsAssistantOpen(true)}
              lang={lang}
              gameState={gameState}
              joinedMatch={joinedMatch}
            />
          )}
          {currentView === "sql-admin" && <SqlAdminView user={user} />}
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
            setUser({
              id: "guest",
              telegram_id: 0,
              username: "Guest_Player",
              mobile: "N/A",
              balance: 25,
              bonus_balance: 0,
              games_played: 0,
              games_won: 0,
              games_won_after_deposit: 0,
              has_deposited: false,
              referrals: 0,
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
