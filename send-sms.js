import path from "path";
import { fileURLToPath } from "url";
import { Vonage } from "@vonage/server-sdk";
import { Channels } from "@vonage/messages";

/**
 * Normalizes an Ethiopian or international phone number into Vonage E.164 digits
 * (no leading '+', e.g. "+251950842537" or "0950842537" -> "251950842537").
 */
export function normalizePhoneNumber(rawPhone) {
  const cleaned = String(rawPhone || "").replace(/[\s\-()+]/g, "");
  if (!cleaned) {
    throw new Error("Phone number is required.");
  }

  if (/^0[79]\d{8}$/.test(cleaned)) {
    return `251${cleaned.slice(1)}`;
  }
  if (/^[79]\d{8}$/.test(cleaned)) {
    return `251${cleaned}`;
  }
  if (!/^\d{8,15}$/.test(cleaned)) {
    throw new Error("Invalid phone number format. Expected E.164 or Ethiopian mobile number.");
  }

  return cleaned;
}

/**
 * Sends an SMS via Vonage Messages API using server environment credentials:
 * VONAGE_API_KEY, VONAGE_API_SECRET, and optional VONAGE_FROM_NAME / VONAGE_BRAND_NAME.
 */
export async function sendSms(to, text, options = {}) {
  const apiKey = (process.env.VONAGE_API_KEY || "").trim();
  const apiSecret = (process.env.VONAGE_API_SECRET || "").trim();
  const defaultFrom =
    (process.env.VONAGE_FROM_NAME || process.env.VONAGE_BRAND_NAME || "EthioLottoryBingo").trim();

  if (!apiKey || !apiSecret) {
    throw new Error(
      "Missing Vonage credentials. Set VONAGE_API_KEY and VONAGE_API_SECRET in environment variables.",
    );
  }

  const normalizedTo = normalizePhoneNumber(to);
  const messageText = String(text || "").trim();
  if (!messageText) {
    throw new Error("SMS text body is required.");
  }

  const from = String(options.from || defaultFrom).trim().slice(0, 18) || "EthioLottoryBingo";

  const vonage = new Vonage({
    apiKey,
    apiSecret,
  });

  const result = await vonage.messages.send({
    messageType: "text",
    channel: Channels.SMS,
    text: messageText,
    to: normalizedTo,
    from,
  });

  return {
    messageUUID: result.messageUUID,
    to: normalizedTo,
    from,
  };
}

const currentFile = fileURLToPath(import.meta.url);
const isDirectRun =
  Boolean(process.argv[1]) && path.resolve(process.argv[1]) === path.resolve(currentFile);

if (isDirectRun) {
  const [, , toArg, ...textArgs] = process.argv;
  const textArg = textArgs.join(" ");
  if (!toArg || !textArg) {
    console.error('Usage: node send-sms.js "+251950842537" "Your verification code is 123456"');
    process.exit(1);
  }

  sendSms(toArg, textArg)
    .then(({ messageUUID }) => {
      console.log("SMS sent:", messageUUID);
    })
    .catch((err) => {
      console.error("Failed to send SMS:", err instanceof Error ? err.message : err);
      process.exit(1);
    });
}
