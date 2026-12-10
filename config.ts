/**
 * Centralized Application Configuration
 * All business logic constants and game parameters are defined here.
 */

export const OWNER_EMAIL = "oumerguye09@gmail.com";
export const ADMIN_EMAIL = "umerguye1@gmail.com";
export const OWNER_PHONE = "0950842537";
export const AUTHORIZED_ADMIN_EMAILS = [OWNER_EMAIL, ADMIN_EMAIL] as const;

export const normalizeAdminPhone = (phone?: string | null): string => {
  const cleaned = (phone || "").trim().replace(/[\s\-()]/g, "");
  if (!cleaned) return "";
  if (/^\+251[79]\d{8}$/.test(cleaned)) return `0${cleaned.slice(4)}`;
  if (/^251[79]\d{8}$/.test(cleaned)) return `0${cleaned.slice(3)}`;
  if (/^0[79]\d{8}$/.test(cleaned)) return cleaned;
  if (/^[79]\d{8}$/.test(cleaned)) return `0${cleaned}`;
  return "";
};

export const isAuthorizedAdminPhone = (phone?: string | null): boolean => {
  return normalizeAdminPhone(phone) === OWNER_PHONE;
};

export const isAuthorizedAdminOrOwner = (
  email?: string | null,
  phone?: string | null,
): boolean => {
  const normalized = (email || "").trim().toLowerCase();
  if (normalized && (AUTHORIZED_ADMIN_EMAILS as readonly string[]).includes(normalized)) {
    return true;
  }
  return isAuthorizedAdminPhone(phone);
};

export const getAuthorizedAdminRole = (
  email?: string | null,
  phone?: string | null,
): "super_admin" | "admin" | null => {
  const normalized = (email || "").trim().toLowerCase();
  if (normalized === OWNER_EMAIL || isAuthorizedAdminPhone(phone)) return "super_admin";
  if (normalized === ADMIN_EMAIL) return "admin";
  return null;
};

export const APP_CONFIG = {
  GAME: {
    MATCHMAKING_SECONDS: 60, // Match start time set to 1 minute
    CALL_INTERVAL_CLASSIC_MS: 2000,
    CALL_INTERVAL_MINI_MS: 1500,
    HOUSE_FEE_PERCENT: 0.20, // 20% house fee as per promotion guide
    MAX_CARDS_PER_SESSION: 3, // Enforced 3 card limit
    TOTAL_CARDS_AVAILABLE: 400,
  },
  WALLET: {
    WITHDRAWAL_START_HOUR: 3, // 3 AM
    WITHDRAWAL_END_HOUR: 18,  // 6 PM
    MIN_WITHDRAWAL_ETB: 100,
    DEPOSIT_PHONES: {
      STANDARD: ["0950842537"], // Telebirr & CBE Birr
    },
    TRANSFER_FEE_PERCENT: 0.05, // 5% P2P transfer charge
  },
  AFFILIATE: {
    REFERRAL_COMMISSION_PERCENT: 0.05, // 5% commission
    INVITE_BASE_URL: "https://ethiolottory-bingo-829991465529.europe-west2.run.app",
  },
  BONUS: {
    NEW_USER_ETB: 25,
    INVITE_BONUS_ETB: 15,
    MIN_WINS_AFTER_DEPOSIT: 2,
  },
  PRIZE: {
    WEEKLY_POOL_ETB: 10000,
  },
  SUPPORT: {
    EMAIL: OWNER_EMAIL,
    TELEGRAM_HANDLE: "@ethiolottorybingo",
    TELEGRAM_URL: "https://t.me/ethiolottorybingo",
    TELEGRAM_CHANNEL_HANDLE: "@ethiolottory_bingo",
    TELEGRAM_CHANNEL_URL: "https://t.me/ethiolottory_bingo",
  },
  ADMIN_ACCESS: {
    OWNER_EMAIL,
    ADMIN_EMAIL,
    OWNER_PHONE,
    AUTHORIZED_EMAILS: AUTHORIZED_ADMIN_EMAILS,
  },
};
