import crypto from "crypto";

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

export const getVonageConfig = () => {
  const apiKey = (process.env.VONAGE_API_KEY || "").trim();
  const apiSecret = (process.env.VONAGE_API_SECRET || "").trim();
  const brandName = (process.env.VONAGE_BRAND_NAME || "EthioLottoryBingo").trim();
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
  };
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

const normalizeVonageNumber = (rawPhone: string): string => {
  const cleaned = rawPhone.replace(/[\s\-()+]/g, "");
  if (/^0[79]\d{8}$/.test(cleaned)) {
    return `251${cleaned.slice(1)}`;
  }
  if (/^[79]\d{8}$/.test(cleaned)) {
    return `251${cleaned}`;
  }
  return cleaned;
};

export const startVonageVerify = async (rawPhone: string): Promise<VonageStartResult> => {
  const cfg = getVonageConfig();
  if (!cfg.configured) {
    return { ok: false, provider: "local_fallback" };
  }

  const normalizedNumber = normalizeVonageNumber(rawPhone);
  const body = new URLSearchParams({
    api_key: cfg.apiKey,
    api_secret: cfg.apiSecret,
    number: normalizedNumber,
    brand: cfg.brandName,
    code_length: "6",
    pin_expiry: "300",
  });

  try {
    const response = await fetch("https://api.vonage.com/verify/json", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });
    const data = (await response.json()) as {
      status?: string;
      request_id?: string;
      error_text?: string;
    };

    if (data.status === "0" && data.request_id) {
      return {
        ok: true,
        provider: "vonage",
        requestId: data.request_id,
      };
    }

    return {
      ok: false,
      provider: "vonage",
      errorCode: data.status || String(response.status),
      errorText: data.error_text || "Vonage Verify request failed",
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
  const cfg = getVonageConfig();
  if (!cfg.configured) {
    return { ok: false, errorCode: "NOT_CONFIGURED", errorText: "Vonage not configured" };
  }

  const body = new URLSearchParams({
    api_key: cfg.apiKey,
    api_secret: cfg.apiSecret,
    request_id: requestId,
    code: code.trim(),
  });

  try {
    const response = await fetch("https://api.vonage.com/verify/check/json", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });
    const data = (await response.json()) as {
      status?: string;
      error_text?: string;
    };

    if (data.status === "0") {
      return { ok: true };
    }

    return {
      ok: false,
      errorCode: data.status || String(response.status),
      errorText: data.error_text || "Verification code did not match",
    };
  } catch (err) {
    return {
      ok: false,
      errorCode: "NETWORK_ERROR",
      errorText: err instanceof Error ? err.message : "Vonage verification check error",
    };
  }
};
