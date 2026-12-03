
export interface TelegramUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  language_code?: string;
  is_premium?: boolean;
  photo_url?: string;
}

export interface TelegramWebApp {
  initData: string;
  initDataUnsafe: {
    query_id?: string;
    user?: TelegramUser;
    receiver?: TelegramUser;
    start_param?: string;
    auth_date: number;
    hash: string;
  };
  version: string;
  platform: string;
  colorScheme: "light" | "dark";
  themeParams: Record<string, string>;
  isExpanded: boolean;
  viewportHeight: number;
  viewportStableHeight: number;
  headerColor: string;
  backgroundColor: string;
  isClosingConfirmationEnabled: boolean;
  BackButton: {
    isVisible: boolean;
    onClick: (callback: () => void) => void;
    offClick: (callback: () => void) => void;
    show: () => void;
    hide: () => void;
  };
  MainButton: {
    text: string;
    color: string;
    textColor: string;
    isVisible: boolean;
    isActive: boolean;
    isProgressVisible: boolean;
    setText: (text: string) => void;
    onClick: (callback: () => void) => void;
    offClick: (callback: () => void) => void;
    show: () => void;
    hide: () => void;
    enable: () => void;
    disable: () => void;
    showProgress: (leaveActive: boolean) => void;
    hideProgress: () => void;
    setParams: (params: {
      text?: string;
      color?: string;
      text_color?: string;
      is_active?: boolean;
      is_visible?: boolean;
    }) => void;
  };
  HapticFeedback: {
    impactOccurred: (style: "light" | "medium" | "heavy" | "rigid" | "soft") => void;
    notificationOccurred: (type: "error" | "success" | "warning") => void;
    selectionChanged: () => void;
  };
  CloudStorage: {
    setItem: (key: string, value: string, callback?: (error: unknown, success: boolean) => void) => void;
    getItem: (key: string, callback: (error: unknown, value: string) => void) => void;
    getItems: (keys: string[], callback: (error: unknown, values: Record<string, string>) => void) => void;
    removeItem: (key: string, callback?: (error: unknown, success: boolean) => void) => void;
    removeItems: (keys: string[], callback?: (error: unknown, success: boolean) => void) => void;
    getKeys: (callback: (error: unknown, keys: string[]) => void) => void;
  };
  requestContact: (callback: (success: boolean) => void) => void;
  expand: () => void;
  close: () => void;
  ready: () => void;
  isVersionAtLeast: (version: string) => boolean;
}

declare global {
  interface Window {
    Telegram?: {
      WebApp: TelegramWebApp;
    };
  }
}

export interface SupabaseProfile {
  id: string;
  telegram_id: number;
  username: string;
  phone?: string;
  email?: string;
  phone_verified?: boolean;
  balance: number;
  bonus_balance: number;
  games_played: number;
  games_won: number;
  games_won_after_deposit: number;
  has_deposited: boolean;
  referrals_count: number;
  referrer_id?: number;
  referral_id?: string;
  profile_picture_url?: string;
  account_status?: "active" | "suspended" | "flagged";
  is_admin?: boolean;
}

export enum Language {
  ENGLISH = 'en',
  AMHARIC = 'am',
  OROMOO = 'om'
}

export type View = 'home' | 'wallet' | 'leaderboard' | 'history' | 'profile' | 'how-to-play' | 'betting-list' | 'card-selection' | 'game' | 'promo' | 'settings' | 'all-cards' | 'payment-proof' | 'sql-admin';

export interface BingoCard {
  id: number;
  grid: number[][]; // 5x5
}

export interface DBTable {
  name: string;
  columns: string[];
}

export interface ActiveRoundSummary {
  roundNumber: number;
  playerCount: number;
  startedAt: number;
}

export interface GameLobbyState {
  roundNumber: number;
  status: string;
  countdown_end: string | null;
  secondsRemaining: number;
  players: number;
  totalCardsStaked?: number;
  activeRound?: ActiveRoundSummary | null;
}

export interface User {
  id: string; // UUID from Supabase
  telegram_id: number;
  username: string;
  profile_picture_url?: string;
  mobile: string; // Alias for phone in some UI parts
  phone?: string;
  email?: string;
  balance: number;
  bonus_balance: number;
  games_played: number;
  games_won: number;
  games_won_after_deposit: number;
  has_deposited: boolean;
  referrer_id?: number;
  referral_id?: string;
  referrals: number; // Derived/Mocked in UI sometimes
  photo: string; // Alias for profile_picture_url
  phone_verified?: boolean;
  account_status?: "active" | "suspended" | "flagged";
  isAdmin?: boolean;
}

export interface Transaction {
  id: string;
  type: "deposit" | "withdraw" | "withdrawal" | "transfer" | "bonus" | "game_reward" | "referral_bonus";
  amount: number;
  status: "pending" | "completed" | "failed";
  created_at: string;
  recipient_username?: string;
  payment_provider?: string | null;
  external_ref?: string | null;
  reconciled_by?: string | null;
  reconciled_at?: string | null;
  reconciliation_note?: string | null;
  metadata?: {
    method?: string;
    provider?: string;
    bank?: string;
    accountNumber?: string;
    accountHolder?: string;
    refId?: string;
    reason?: string;
    recipientPhone?: string;
    recipientUsername?: string;
    delta?: number;
  };
}

export interface PaymentProofItem {
  id: string;
  user_id: number;
  username: string;
  provider: string;
  ref_id: string;
  amount: number;
  notes?: string;
  receipt_filename?: string;
  status: "pending" | "approved" | "rejected";
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  created_at: string;
}

export interface Bank {
  id: string;
  name: string;
}

export interface JournalEntry {
  id: string;
  title: string;
  content: string;
  date: string;
  timestamp: number;
  mood: 'lucky' | 'neutral' | 'tilted';
}
