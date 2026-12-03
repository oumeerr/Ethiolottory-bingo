import crypto from "crypto";
import { Vonage } from "@vonage/server-sdk";
import { Channels } from "@vonage/messages";

export interface VonageStartResult {
  ok: boolean;
  provider: "vonage" | "local_fallback";
  requestId?: string;
  errorCode?: string;
  errorText?: string;
}

export interface VonageCheckResult {
  ok: boolean;
  errorCode?: string;
  errorText?: string;
}

export interface VonageSmsResult {
  ok: boolean;
  messageUUID?: string;
  errorCode?: string;
  errorText?: string;
}

export const getVonageConfig = () => {
  const apiKey = (process.env.VONAGE_API_KEY || "").trim();
  const apiSecret = (process.env.VONAGE_API_SECRET || "").trim();
  const brandName = (process.env.VONAGE_BRAND_NAME || "EthioLottoryBingo").trim();
  const fromName = (process.env.VONAGE_FROM_NAME || brandName || "Vonage APIs").trim();
  const otpChannel =
    (process.env.VONAGE_OTP_CHANNEL || "verify").trim().toLowerCase() === "messages"
      ? ("messages" as const)
      : ("verify" as const);
  const configured =
    Boolean(apiKey) &&
    Boolean(apiSecret) &&
    apiKey !== "your_vonage_api_key" &&
    apiSecret !== "your_vonage_api_secret";

  return {
    configured,
    apiKey,
    apiSecret,
    brandName,
    fromName,
    otpChannel,
  };
};

const createVonageClient = (): Vonage | null => {
  const cfg = getVonageConfig();
  if (!cfg.configured) return null;
  return new Vonage({
    apiKey: cfg.apiKey,
    apiSecret: cfg.apiSecret,
  });
};

export const maskRecipient = (raw: string): string => {
  const trimmed = (raw || "").trim();
  if (!trimmed) return "unknown";
  if (trimmed.includes("@")) {
    const [local, domain] = trimmed.split("@");
    const safeLocal = local.length <= 2 ? `${local[0] || "*"}***` : `${local.slice(0, 2)}***`;
    return `${safeLocal}@${domain || "***"}`;
  }
  const digits = trimmed.replace(/\s+/g, "");
  if (digits.length <= 6) return `${digits.slice(0, 2)}****`;
  return `${digits.slice(0, 6)}****${digits.slice(-3)}`;
};

export const hashRecipient = (raw: string): string => {
  return crypto
    .createHash("sha256")
    .update((raw || "").trim().toLowerCase())
    .digest("hex")
    .slice(0, 16);
};

export const normalizeVonageNumber = (rawPhone: string): string => {
  const cleaned = rawPhone.replace(/[\s\-()+]/g, "");
  if (/^0[79]\d{8}$/.test(cleaned)) {
    return `251${cleaned.slice(1)}`;
  }
  if (/^[79]\d{8}$/.test(cleaned)) {
    return `251${cleaned}`;
  }
  return cleaned;
};

export const sendVonageSms = async (params: {
  to: string;
  text: string;
  from?: string;
}): Promise<VonageSmsResult> => {
  const cfg = getVonageConfig();
  const vonage = createVonageClient();
  if (!vonage) {
    return {
      ok: false,
      errorCode: "NOT_CONFIGURED",
      errorText: "Vonage API credentials are not configured on the server",
    };
  }

  const normalizedTo = normalizeVonageNumber(params.to);
  if (!/^\d{8,15}$/.test(normalizedTo)) {
    return {
      ok: false,
      errorCode: "INVALID_RECIPIENT",
      errorText: "Invalid destination phone number",
    };
  }

  try {
    const result = await vonage.messages.send({
      messageType: "text",
      channel: Channels.SMS,
      text: params.text,
      to: normalizedTo,
      from: (params.from || cfg.fromName).slice(0, 18),
    });

    return {
      ok: true,
      messageUUID: result.messageUUID,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Vonage Messages SMS error";
    return {
      ok: false,
      errorCode: "VONAGE_SMS_ERROR",
      errorText: msg,
    };
  }
};

export const startVonageVerify = async (rawPhone: string): Promise<VonageStartResult> => {
  const cfg = getVonageConfig();
  const vonage = createVonageClient();
  if (!vonage) {
    return { ok: false, provider: "local_fallback" };
  }

  const normalizedNumber = normalizeVonageNumber(rawPhone);

  try {
    const data = await vonage.verify.start({
      number: normalizedNumber,
      brand: cfg.brandName.slice(0, 18),
      codeLength: 6,
      pinExpiry: 300,
    });

    const requestId = data.requestId || data.request_id;
    if (data.status === "0" && requestId) {
      return {
        ok: true,
        provider: "vonage",
        requestId,
      };
    }

    const errorText =
      ("errorText" in data && data.errorText) ||
      ("error_text" in data && data.error_text) ||
      "Vonage Verify request failed";

    return {
      ok: false,
      provider: "vonage",
      errorCode: data.status || "VERIFY_START_ERROR",
      errorText,
    };
  } catch (err) {
    return {
      ok: false,
      provider: "vonage",
      errorCode: "NETWORK_ERROR",
      errorText: err instanceof Error ? err.message : "Vonage network error",
    };
  }
};

export const checkVonageVerify = async (
  requestId: string,
  code: string,
): Promise<VonageCheckResult> => {
  const vonage = createVonageClient();
  if (!vonage) {
    return { ok: false, errorCode: "NOT_CONFIGURED", errorText: "Vonage not configured" };
  }

  try {
    const data = await vonage.verify.check(requestId, code.trim());

    if (String(data.status) === "0") {
      return { ok: true };
    }

    const errorText =
      ("errorText" in data && data.errorText) ||
      ("error_text" in data && data.error_text) ||
      "Verification code did not match";

    return {
      ok: false,
      errorCode: String(data.status || "VERIFY_CHECK_ERROR"),
      errorText,
    };
  } catch (err) {
    return {
      ok: false,
      errorCode: "NETWORK_ERROR",
      errorText: err instanceof Error ? err.message : "Vonage verification check error",
    };
  }
};
