import { Language } from "../types";

export interface PromoScript {
  title: string;
  script: string;
  hashtags: string[];
  viralFactor: string;
}

export interface AssistantChatMessage {
  role: "user" | "model";
  text: string;
}

export interface AssistantUserContext {
  username?: string;
  referralId?: string;
  balance?: number;
  bonusBalance?: number;
  hasDeposited?: boolean;
  gamesWonAfterDeposit?: number;
  gamesPlayed?: number;
  gamesWon?: number;
}

export async function askCustomerAssistant(params: {
  message: string;
  history: AssistantChatMessage[];
  lang: Language;
  userContext?: AssistantUserContext;
}): Promise<string> {
  const response = await fetch("/api/assistant/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || "Unable to reach AI Assistant right now.");
  }

  if (!data.reply || typeof data.reply !== "string") {
    throw new Error("Assistant returned an empty response.");
  }

  return data.reply;
}

export async function generatePromoDescription(
  topic: string,
  lang: Language = Language.ENGLISH,
): Promise<PromoScript | null> {
  const response = await fetch("/api/gemini/promo", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ topic, lang }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || "Failed to generate promo script.");
  }

  return data.promo as PromoScript;
}
