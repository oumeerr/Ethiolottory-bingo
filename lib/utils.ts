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
  // If referral_id is already a valid 5-digit string or number, use it
  if (user.referral_id !== undefined && /^\d{5}$/.test(String(user.referral_id))) {
    return String(user.referral_id);
  }
  // If telegram_id is a valid 5-digit number, use it directly as the 5-digit ID/Code
  if (
    typeof user.telegram_id === "number" &&
    user.telegram_id >= 10000 &&
    user.telegram_id <= 99999
  ) {
    return String(user.telegram_id);
  }
  // If id is numeric and in 5-digit range
  const numId = Number(user.id);
  if (!Number.isNaN(numId) && numId >= 10000 && numId <= 99999) {
    return String(numId);
  }

  // Deterministic 5-digit derivation matching user id
  const seedStr = String(user.telegram_id || user.id || "10001");
  let hash = 0;
  for (let i = 0; i < seedStr.length; i++) {
    hash = (hash * 31 + seedStr.charCodeAt(i)) % 90000;
  }
  return String(10000 + Math.abs(hash));
}

export function buildInviteLink(referralId?: string | number): string {
  const base = "https://ethiolottory-bingo-829991465529.europe-west2.run.app";
  const idStr = String(referralId || "").trim();
  return idStr ? `${base}/?ref=${idStr}&user_id=${idStr}` : `${base}/`;
}
