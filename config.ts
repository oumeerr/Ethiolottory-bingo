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
    WITHDRAWAL_START_HOUR: 8,  // 8:00 AM EAT (opens)
    WITHDRAWAL_END_HOUR: 20,   // 8:00 PM EAT (closes; closed 8:00 PM - 8:00 AM)
    WITHDRAWAL_TIMEZONE: "Africa/Addis_Ababa",
    MIN_DEPOSIT_ETB: 100,
    MAX_DEPOSIT_ETB: 5000,
    MIN_WITHDRAWAL_ETB: 200,
    MAX_WITHDRAWAL_ETB: 10000,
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
    NEW_USER_ETB: 20,
    INVITE_BONUS_ETB: 3,
    MIN_WINS_AFTER_DEPOSIT: 3,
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

export interface WithdrawalScheduleConfig {
  mode: "scheduled" | "closed";
  startHour: number;
  startMinute: number;
  endHour: number;
  endMinute: number;
  timezone: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface WithdrawalWindowInfo {
  mode: "scheduled" | "closed";
  isOpen: boolean;
  hour: number;
  minute: number;
  startHour: number;
  startMinute: number;
  endHour: number;
  endMinute: number;
  startTime: string;
  endTime: string;
  startLabel: string;
  endLabel: string;
  closedStartLabel: string;
  closedEndLabel: string;
  timezone: string;
  windowLabel: string;
  currentTimeLabel: string;
  updatedAt?: string;
  updatedBy?: string;
}

let activeWithdrawalSchedule: WithdrawalScheduleConfig = {
  mode: "scheduled",
  startHour: APP_CONFIG.WALLET.WITHDRAWAL_START_HOUR,
  startMinute: 0,
  endHour: APP_CONFIG.WALLET.WITHDRAWAL_END_HOUR,
  endMinute: 0,
  timezone: APP_CONFIG.WALLET.WITHDRAWAL_TIMEZONE,
};

export const getWithdrawalScheduleConfig = (): WithdrawalScheduleConfig => ({
  ...activeWithdrawalSchedule,
});

export const setWithdrawalScheduleConfig = (
  next: Partial<WithdrawalScheduleConfig>,
): WithdrawalScheduleConfig => {
  const clampHour = (h: unknown, fallback: number): number => {
    const n = Number(h);
    return Number.isInteger(n) && n >= 0 && n <= 23 ? n : fallback;
  };
  const clampMinute = (m: unknown, fallback: number): number => {
    const n = Number(m);
    return Number.isInteger(n) && n >= 0 && n <= 59 ? n : fallback;
  };

  activeWithdrawalSchedule = {
    mode: next.mode === "closed" ? "closed" : "scheduled",
    startHour: clampHour(next.startHour, activeWithdrawalSchedule.startHour),
    startMinute: clampMinute(next.startMinute, activeWithdrawalSchedule.startMinute),
    endHour: clampHour(next.endHour, activeWithdrawalSchedule.endHour),
    endMinute: clampMinute(next.endMinute, activeWithdrawalSchedule.endMinute),
    timezone:
      typeof next.timezone === "string" && next.timezone.trim()
        ? next.timezone.trim()
        : activeWithdrawalSchedule.timezone,
    updatedAt: next.updatedAt || activeWithdrawalSchedule.updatedAt,
    updatedBy: next.updatedBy || activeWithdrawalSchedule.updatedBy,
  };

  return getWithdrawalScheduleConfig();
};

const pad2 = (n: number): string => String(n).padStart(2, "0");

export const formatTime12Label = (hour24: number, minute = 0): string => {
  const normalizedHour = ((hour24 % 24) + 24) % 24;
  const normalizedMin = ((minute % 60) + 60) % 60;
  const period = normalizedHour >= 12 ? "PM" : "AM";
  const display12 = normalizedHour % 12 === 0 ? 12 : normalizedHour % 12;
  return `${display12}:${pad2(normalizedMin)} ${period}`;
};

export const getWithdrawalWindowInfo = (
  now: Date = new Date(),
  overrideSchedule?: Partial<WithdrawalScheduleConfig> | null,
): WithdrawalWindowInfo => {
  const base = activeWithdrawalSchedule;
  const mode =
    overrideSchedule?.mode === "closed"
      ? "closed"
      : overrideSchedule?.mode === "scheduled"
        ? "scheduled"
        : base.mode;
  const startHour =
    typeof overrideSchedule?.startHour === "number" ? overrideSchedule.startHour : base.startHour;
  const startMinute =
    typeof overrideSchedule?.startMinute === "number"
      ? overrideSchedule.startMinute
      : base.startMinute;
  const endHour =
    typeof overrideSchedule?.endHour === "number" ? overrideSchedule.endHour : base.endHour;
  const endMinute =
    typeof overrideSchedule?.endMinute === "number" ? overrideSchedule.endMinute : base.endMinute;
  const timezone =
    typeof overrideSchedule?.timezone === "string" && overrideSchedule.timezone.trim()
      ? overrideSchedule.timezone.trim()
      : base.timezone;

  let hour = now.getHours();
  let minute = now.getMinutes();

  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(now);

    const parsedHour = Number(parts.find((p) => p.type === "hour")?.value);
    const parsedMinute = Number(parts.find((p) => p.type === "minute")?.value);
    if (Number.isFinite(parsedHour)) {
      hour = parsedHour === 24 ? 0 : parsedHour;
    }
    if (Number.isFinite(parsedMinute)) {
      minute = parsedMinute;
    }
  } catch {
    // Fallback to runtime local hour/minute if Intl timezone is unavailable
  }

  const startTotalMinutes = startHour * 60 + startMinute;
  const endTotalMinutes = endHour * 60 + endMinute;
  const currentTotalMinutes = hour * 60 + minute;

  const isWithinSchedule =
    startTotalMinutes === endTotalMinutes
      ? false
      : startTotalMinutes < endTotalMinutes
        ? currentTotalMinutes >= startTotalMinutes && currentTotalMinutes < endTotalMinutes
        : currentTotalMinutes >= startTotalMinutes || currentTotalMinutes < endTotalMinutes;

  const isOpen = mode === "closed" ? false : isWithinSchedule;
  const startTime = `${pad2(startHour)}:${pad2(startMinute)}`;
  const endTime = `${pad2(endHour)}:${pad2(endMinute)}`;
  const startLabel = formatTime12Label(startHour, startMinute);
  const endLabel = formatTime12Label(endHour, endMinute);
  const closedStartLabel = endLabel;
  const closedEndLabel = startLabel;
  const currentTimeLabel = `${formatTime12Label(hour, minute)} EAT`;
  const windowLabel =
    mode === "closed"
      ? `Closed Always (Set open: ${startLabel} – ${endLabel} EAT)`
      : `Open ${startLabel} – ${endLabel} · Closed ${closedStartLabel} – ${closedEndLabel} (EAT)`;

  return {
    mode,
    isOpen,
    hour,
    minute,
    startHour,
    startMinute,
    endHour,
    endMinute,
    startTime,
    endTime,
    startLabel,
    endLabel,
    closedStartLabel,
    closedEndLabel,
    timezone,
    windowLabel,
    currentTimeLabel,
    updatedAt: overrideSchedule?.updatedAt || base.updatedAt,
    updatedBy: overrideSchedule?.updatedBy || base.updatedBy,
  };
};
