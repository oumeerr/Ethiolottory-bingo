import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function generateFiveDigitId(): number {
  return Math.floor(10000 + Math.random() * 90000);
}

export function getUserReferralId(user: {
  referral_id?: string | number;
  telegram_id?: number;
  id?: string;
}): string {
  if (user.referral_id !== undefined && /^\d{5}$/.test(String(user.referral_id))) {
    return String(user.referral_id);
  }
  if (
    typeof user.telegram_id === "number" &&
    user.telegram_id >= 10000 &&
    user.telegram_id <= 99999
  ) {
    return String(user.telegram_id);
  }

  // Deterministic 5-digit fallback derived from existing ID
  const seedStr = String(user.telegram_id || user.id || "10001");
  let hash = 0;
  for (let i = 0; i < seedStr.length; i++) {
    hash = (hash * 31 + seedStr.charCodeAt(i)) % 90000;
  }
  return String(10000 + Math.abs(hash));
}

export function buildInviteLink(referralId: string): string {
  const origin =
    typeof window !== "undefined" && window.location?.origin
      ? window.location.origin
      : "";
  return `${origin}/?ref=${referralId}`;
}
