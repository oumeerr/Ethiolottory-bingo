
/**
 * Centralized Application Configuration
 * All business logic constants and game parameters are defined here.
 */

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
    EMAIL: "oumerguye09@gmail.com",
    TELEGRAM_HANDLE: "@wizmadream",
    TELEGRAM_URL: "https://t.me/wizmadream",
    WHATSAPP_NUMBER: "+251950842537",
    WHATSAPP_URL: "https://wa.me/251950842537",
  },
};
