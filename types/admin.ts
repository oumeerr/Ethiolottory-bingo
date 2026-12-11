export type AdminRole =
  | "super_admin"
  | "admin"
  | "finance_ops"
  | "support_agent"
  | "auditor";

export type AdminPermission =
  | "overview:read"
  | "users:read"
  | "users:write"
  | "games:read"
  | "games:write"
  | "otp:read"
  | "transactions:read"
  | "transactions:reconcile"
  | "reports:export"
  | "settings:read"
  | "settings:write"
  | "audit:read";

export type AdminPageId =
  | "overview"
  | "users"
  | "games"
  | "otp"
  | "transactions"
  | "reports"
  | "settings"
  | "audit";

export type AdminDataMode = "supabase_live" | "local_demo";

export interface AdminSessionUser {
  id: string;
  email: string;
  phone?: string;
  fullName: string;
  role: AdminRole;
  permissions: AdminPermission[];
  authMode: "supabase" | "local_demo";
  expiresAt: string;
}

export interface ServiceHealthItem {
  id: string;
  name: string;
  status: "operational" | "degraded" | "unconfigured";
  detail: string;
  mode: "live" | "fallback" | "missing";
}

export interface DailySeriesPoint {
  label: string;
  value: number;
  secondaryValue?: number;
}

export interface AdminActivityItem {
  id: string;
  category: "user" | "game" | "transaction" | "otp" | "audit";
  title: string;
  detail: string;
  timestamp: string;
  status: "success" | "warning" | "danger" | "neutral";
}

export interface AdminOverviewResponse {
  dataMode: AdminDataMode;
  kpis: {
    totalUsers: number;
    newSignups24h: number;
    newSignups7d: number;
    activeLobbyPlayers: number;
    activePlayingRounds: number;
    totalCompletedGames: number;
    totalDepositVolume: number;
    pendingTransactionsCount: number;
    pendingWithdrawalsAmount: number;
    houseRevenueTotal: number;
    bonusLiabilityTotal: number;
    otpRequests24h: number;
    otpFailureRate24h: number;
  };
  signupSeries: DailySeriesPoint[];
  revenueSeries: DailySeriesPoint[];
  serviceHealth: ServiceHealthItem[];
  recentActivity: AdminActivityItem[];
  pendingApprovals?: AdminTransactionRecord[];
}

export interface AdminUserRecord {
  id: string;
  telegram_id: number;
  referral_id: string;
  username: string;
  phone: string;
  balance: number;
  bonus_balance: number;
  games_played: number;
  games_won: number;
  games_won_after_deposit: number;
  has_deposited: boolean;
  referrals_count: number;
  referrer_id?: number | null;
  phone_verified: boolean;
  total_deposit: number;
  account_status: "active" | "suspended" | "flagged";
  created_at: string;
}

export interface PaginatedResponse<T> {
  dataMode: AdminDataMode;
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface AdminActiveRoundItem {
  roundNumber: number;
  status: "playing" | "finished";
  startedAt: string;
  playerCount: number;
  totalStakePool: number;
  calledCount: number;
  modeSummary: string;
  winner: string | null;
  winningCardIds: number[];
}

export interface AdminCompletedGameItem {
  id: string;
  round_number?: number | null;
  winner_id: number;
  winner_username?: string;
  prize_amount: number;
  total_stake_pool: number;
  house_fee: number;
  card_id: number;
  winning_card_ids?: number[];
  mode: "classic" | "mini";
  called_numbers: number[];
  win_numbers: number[];
  player_count: number;
  status: "playing" | "completed" | "voided";
  created_at: string;
}

export interface AdminGamesResponse {
  dataMode: AdminDataMode;
  lobby: {
    roundNumber: number;
    secondsRemaining: number;
    playersQueued: number;
    cardsStaked: number;
    countdownEnd: string;
  };
  activeRounds: AdminActiveRoundItem[];
  completedGames: PaginatedResponse<AdminCompletedGameItem>;
  totalHouseFee: number;
  totalUserBalance: number;
  allUsersBalances: Array<{ telegram_id: number; username: string; balance: number; bonus_balance: number }>;
  stakeBreakdown: Array<{ stakeAmount: number; gamesCount: number; totalHouseFee: number; totalPool: number }>;
}

export interface AdminOtpEventItem {
  id: string;
  masked_recipient: string;
  provider: "vonage" | "local_fallback";
  request_id?: string | null;
  status: "requested" | "verified" | "failed" | "expired";
  error_code?: string | null;
  error_summary?: string | null;
  created_at: string;
}

export interface AdminOtpMonitoringResponse {
  dataMode: AdminDataMode;
  providerStatus: {
    vonageConfigured: boolean;
    activeProvider: "vonage" | "local_fallback";
    brandName: string;
  };
  metrics: {
    totalRequests: number;
    requests24h: number;
    verifiedCount: number;
    failedCount: number;
    failureRatePercent: number;
  };
  hourlySeries: DailySeriesPoint[];
  events: PaginatedResponse<AdminOtpEventItem>;
}

export interface AdminTransactionRecord {
  id: string;
  user_id: number;
  username?: string;
  phone?: string;
  user_phone_verified?: boolean;
  user_has_deposited?: boolean;
  user_balance?: number;
  user_bonus_balance?: number;
  amount: number;
  type: "deposit" | "withdrawal" | "withdraw" | "transfer" | "game_reward" | "referral_bonus";
  status: "pending" | "completed" | "failed";
  payment_provider?: string | null;
  external_ref?: string | null;
  reconciled_by?: string | null;
  reconciled_at?: string | null;
  reconciliation_note?: string | null;
  metadata?: Record<string, unknown>;
  created_at: string;
}

export interface AdminPaymentProofRecord {
  id: string;
  user_id: number;
  username: string;
  user_phone_verified?: boolean;
  user_has_deposited?: boolean;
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

export interface AdminTransactionsResponse {
  dataMode: AdminDataMode;
  summary: {
    totalVolume: number;
    pendingCount: number;
    pendingAmount: number;
    pendingDepositsCount?: number;
    pendingWithdrawalsCount?: number;
    confirmedCount: number;
    failedCount: number;
  };
  transactions: PaginatedResponse<AdminTransactionRecord>;
  pendingApprovals?: AdminTransactionRecord[];
  paymentProofs: AdminPaymentProofRecord[];
}

export interface AdminReportResponse {
  dataMode: AdminDataMode;
  reportType: "financial" | "users" | "games" | "otp";
  dateFrom: string;
  dateTo: string;
  summary: Record<string, string | number>;
  columns: string[];
  rows: Array<Record<string, string | number>>;
  csvContent: string;
}

export interface AdminTeamMember {
  id: string;
  email: string;
  full_name: string;
  role: AdminRole;
  permissions: AdminPermission[];
  is_active: boolean;
  last_login_at?: string | null;
  created_at: string;
}

export interface AdminSettingsResponse {
  dataMode: AdminDataMode;
  currentAdmin: AdminSessionUser;
  teamMembers: AdminTeamMember[];
  roleMatrix: Record<AdminRole, AdminPermission[]>;
  services: {
    supabaseUrlConfigured: boolean;
    supabaseAnonConfigured: boolean;
    supabaseServiceRoleConfigured: boolean;
    vonageVerifyConfigured: boolean;
    geminiServerConfigured: boolean;
    adminSessionSecretConfigured: boolean;
  };
  platformRules: {
    depositProviders: string[];
    payoutPhone: string;
    minDepositEtb: number;
    maxDepositEtb?: number;
    minWithdrawalEtb: number;
    maxWithdrawalEtb?: number;
    withdrawalHours: string;
    newUserBonusEtb: number;
    inviteBonusEtb: number;
    bonusMinWinsAfterDeposit: number;
    houseFeePercent: number;
    roundSeconds: number;
    transferFeePercent: number;
  };
  withdrawalSchedule?: {
    mode: "scheduled" | "closed";
    isOpen: boolean;
    startTime: string;
    endTime: string;
    startLabel: string;
    endLabel: string;
    closedStartLabel?: string;
    closedEndLabel?: string;
    timezone: string;
    windowLabel: string;
    currentTimeLabel: string;
    updatedAt?: string;
    updatedBy?: string;
  };
}

export interface AdminAuditLogRecord {
  id: string;
  actor_id: string;
  actor_email: string;
  actor_role: string;
  action: string;
  target_type: string;
  target_id: string;
  details: Record<string, unknown>;
  ip_address?: string | null;
  created_at: string;
}
