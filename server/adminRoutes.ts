import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import type { Express, Request, Response, NextFunction } from "express";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import {
  ADMIN_EMAIL,
  APP_CONFIG,
  OWNER_EMAIL,
  getAuthorizedAdminRole,
  getWithdrawalWindowInfo,
  isAuthorizedAdminOrOwner,
  isAuthorizedAdminPhone,
  setWithdrawalScheduleConfig,
} from "../config.ts";
import type {
  AdminActiveRoundItem,
  AdminActivityItem,
  AdminAuditLogRecord,
  AdminCompletedGameItem,
  AdminDataMode,
  AdminOtpEventItem,
  AdminPaymentProofRecord,
  AdminPermission,
  AdminRole,
  AdminSessionUser,
  AdminTeamMember,
  AdminTransactionRecord,
  AdminUserRecord,
  DailySeriesPoint,
  ServiceHealthItem,
} from "../types/admin.ts";


export const ADMIN_ROLE_PERMISSIONS: Record<AdminRole, AdminPermission[]> = {
  super_admin: [
    "overview:read",
    "users:read",
    "users:write",
    "games:read",
    "games:write",
    "otp:read",
    "transactions:read",
    "transactions:reconcile",
    "reports:export",
    "settings:read",
    "settings:write",
    "audit:read",
  ],
  admin: [
    "overview:read",
    "users:read",
    "users:write",
    "games:read",
    "games:write",
    "otp:read",
    "transactions:read",
    "transactions:reconcile",
    "reports:export",
    "settings:read",
    "audit:read",
  ],
  finance_ops: [
    "overview:read",
    "users:read",
    "transactions:read",
    "transactions:reconcile",
    "reports:export",
    "audit:read",
  ],
  support_agent: [
    "overview:read",
    "users:read",
    "users:write",
    "games:read",
    "otp:read",
    "transactions:read",
  ],
  auditor: [
    "overview:read",
    "users:read",
    "games:read",
    "otp:read",
    "transactions:read",
    "reports:export",
    "settings:read",
    "audit:read",
  ],
};

export interface AdminContext {
  supabase: SupabaseClient | null;
  isSupabaseReady: boolean;
  supabaseUrl: string;
  supabaseAnonKey: string;
  localProfiles: Array<{
    id: string;
    telegram_id: number;
    username: string;
    phone: string;
    email?: string;
    password?: string;
    balance: number;
    bonus_balance: number;
    games_played: number;
    games_won: number;
    games_won_after_deposit: number;
    has_deposited: boolean;
    referrals_count: number;
    referrer_id?: number;
    referral_id?: string;
    is_admin?: boolean;
    account_status?: "active" | "suspended" | "flagged";
    phone_verified?: boolean;
    created_at?: string;
  }>;
  localGames: Array<{
    id: string;
    round_number?: number;
    winner_id: number;
    prize_amount: number;
    total_stake_pool?: number;
    house_fee?: number;
    card_id: number;
    winning_card_ids?: number[];
    mode: "classic" | "mini";
    called_numbers: number[];
    win_numbers: number[];
    player_count: number;
    status?: "playing" | "completed" | "voided";
    created_at: string;
  }>;
  localTransactions: Array<Record<string, unknown>>;
  localPaymentProofs: AdminPaymentProofRecord[];
  localAuditLogs: AdminAuditLogRecord[];
  getLobbySnapshot: () => {
    roundNumber: number;
    secondsRemaining: number;
    playersQueued: number;
    cardsStaked: number;
    countdownEnd: string;
    activeRounds: AdminActiveRoundItem[];
  };
  clearLobbyStakes: () => Promise<void>;
}

const ADMIN_COOKIE_NAME = "el_admin_session";
const SESSION_TTL_SECONDS = 8 * 60 * 60; // 8 hours

const getSessionSecret = (): string => {
  const configured = (process.env.ADMIN_SESSION_SECRET || "").trim();
  if (configured.length >= 16) return configured;
  const seed =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.GEMINI_API_KEY ||
    "ethiolottory-local-dev-session-secret";
  return crypto.createHash("sha256").update(`el-admin:${seed}`).digest("hex");
};

const signAdminToken = (payload: AdminSessionUser): string => {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
};

const verifyAdminToken = (token: string): AdminSessionUser | null => {
  if (!token || !token.includes(".")) return null;
  const [encoded, providedSig] = token.split(".");
  if (!encoded || !providedSig) return null;

  const expectedSig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(encoded)
    .digest("base64url");

  const bufA = Buffer.from(providedSig);
  const bufB = Buffer.from(expectedSig);
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return null;
  }

  try {
    const decoded = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8"),
    ) as AdminSessionUser;
    if (!decoded.email || !decoded.role || !decoded.expiresAt) return null;
    if (Date.now() > new Date(decoded.expiresAt).getTime()) return null;
    return decoded;
  } catch {
    return null;
  }
};

const parseCookies = (cookieHeader?: string): Record<string, string> => {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  cookieHeader.split(";").forEach((part) => {
    const idx = part.indexOf("=");
    if (idx === -1) return;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    out[key] = val;
  });
  return out;
};

const getClientIp = (req: Request): string => {
  const fwd = req.headers["x-forwarded-for"];
  if (typeof fwd === "string" && fwd.trim()) {
    return fwd.split(",")[0].trim();
  }
  return req.ip || req.socket.remoteAddress || "unknown";
};

// Sliding-window in-memory rate limiter
const createRateLimiter = (windowMs: number, maxHits: number, message: string) => {
  const buckets = new Map<string, number[]>();

  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${req.path}:${getClientIp(req)}`;
    const now = Date.now();
    const hits = (buckets.get(key) || []).filter((ts) => now - ts < windowMs);
    if (hits.length >= maxHits) {
      return res.status(429).json({ error: message });
    }
    hits.push(now);
    buckets.set(key, hits);
    return next();
  };
};

const sanitizeCsvCell = (raw: unknown): string => {
  let str = String(raw ?? "");
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

const buildCsv = (columns: string[], rows: Array<Record<string, string | number>>): string => {
  const header = columns.map(sanitizeCsvCell).join(",");
  const lines = rows.map((row) => columns.map((col) => sanitizeCsvCell(row[col])).join(","));
  return [header, ...lines].join("\n");
};

const paginate = <T>(items: T[], pageRaw: unknown, pageSizeRaw: unknown) => {
  const page = Math.max(1, Number(pageRaw) || 1);
  const pageSize = Math.min(100, Math.max(5, Number(pageSizeRaw) || 15));
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * pageSize;
  return {
    items: items.slice(start, start + pageSize),
    total,
    page: safePage,
    pageSize,
    totalPages,
  };
};

const buildLast7DaysLabels = (): string[] => {
  const labels: string[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86_400_000);
    labels.push(d.toISOString().slice(5, 10));
  }
  return labels;
};

const safeStringCompare = (a: string, b: string): boolean => {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
};

const hashAdminPassword = (password: string): string => {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
};

const verifyAdminPassword = (storedHash: string | null | undefined, supplied: string): boolean => {
  if (!storedHash || !supplied) return false;
  if (!storedHash.startsWith("scrypt$")) return false;
  const parts = storedHash.split("$");
  if (parts.length !== 3) return false;
  const [, salt, hex] = parts;
  try {
    const derived = crypto.scryptSync(supplied, salt, 64);
    const expected = Buffer.from(hex, "hex");
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
};

const verifyUserAccountPassword = (stored: string | null | undefined, supplied: string): boolean => {
  if (!stored || !supplied) return false;
  if (stored.startsWith("scrypt$")) {
    return verifyAdminPassword(stored, supplied);
  }
  return safeStringCompare(stored, supplied);
};

interface LocalAdminAccount {
  id: string;
  email: string;
  full_name: string;
  passwordHash: string;
  role: AdminRole;
  permissions: AdminPermission[];
  is_active: boolean;
  last_login_at?: string | null;
  created_at: string;
}

export const registerAdminRoutes = (app: Express, ctx: AdminContext) => {
  const dataMode: AdminDataMode = ctx.isSupabaseReady ? "supabase_live" : "local_demo";

  const localAdmins: LocalAdminAccount[] = [
    {
      id: "admin-local-owner",
      email: OWNER_EMAIL,
      full_name: "Platform Owner",
      passwordHash: "",
      role: "super_admin",
      permissions: ADMIN_ROLE_PERMISSIONS.super_admin,
      is_active: true,
      last_login_at: null,
      created_at: new Date(Date.now() - 14 * 86_400_000).toISOString(),
    },
    {
      id: "admin-local-admin",
      email: ADMIN_EMAIL,
      full_name: "Platform Admin",
      passwordHash: "",
      role: "admin",
      permissions: ADMIN_ROLE_PERMISSIONS.admin,
      is_active: true,
      last_login_at: null,
      created_at: new Date(Date.now() - 10 * 86_400_000).toISOString(),
    },
  ];

  const authRateLimiter = createRateLimiter(
    15 * 60_000,
    12,
    "Too many admin sign-in attempts. Please wait 15 minutes before trying again.",
  );
  const apiRateLimiter = createRateLimiter(
    60_000,
    120,
    "Admin API rate limit reached. Slow down requests and try again.",
  );

  const recordAuditLog = async (
    req: Request,
    actor: Pick<AdminSessionUser, "id" | "email" | "role">,
    action: string,
    targetType: string,
    targetId: string,
    details: Record<string, unknown> = {},
  ) => {
    const ip = getClientIp(req);
    const createdAt = new Date().toISOString();

    if (ctx.supabase) {
      try {
        await ctx.supabase.from("audit_logs").insert([
          {
            actor_id: actor.id,
            actor_email: actor.email,
            actor_role: actor.role,
            action,
            target_type: targetType,
            target_id: targetId,
            details,
            ip_address: ip,
            created_at: createdAt,
          },
        ]);
        return;
      } catch (err) {
        console.error("Failed to insert Supabase audit_log:", err);
      }
    }

    ctx.localAuditLogs.unshift({
      id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      actor_id: actor.id,
      actor_email: actor.email,
      actor_role: actor.role,
      action,
      target_type: targetType,
      target_id: targetId,
      details,
      ip_address: ip,
      created_at: createdAt,
    });
  };

  interface AdminRequest extends Request {
    adminUser?: AdminSessionUser;
  }

  const requireAdmin =
    (requiredPermission?: AdminPermission) =>
    async (req: AdminRequest, res: Response, next: NextFunction) => {
      const cookies = parseCookies(req.headers.cookie);
      const authHeader = req.headers.authorization || "";
      const bearerToken = authHeader.startsWith("Bearer ")
        ? authHeader.slice(7).trim()
        : "";
      const rawToken = bearerToken || cookies[ADMIN_COOKIE_NAME] || "";

      const sessionUser = verifyAdminToken(rawToken);
      if (!sessionUser) {
        return res.status(401).json({
          error: "Admin authentication required. Please sign in to continue.",
        });
      }
      if (!isAuthorizedAdminOrOwner(sessionUser.email, sessionUser.phone)) {
        return res.status(403).json({
          error: "Access denied. Only Owner and Admin accounts are authorized.",
        });
      }

      // Origin verification for cookie-authenticated state-changing requests
      if (!bearerToken && cookies[ADMIN_COOKIE_NAME] && ["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) {
        const expectedHost = String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim();
        const originHeader = String(req.headers.origin || "");
        if (originHeader && expectedHost) {
          try {
            const originHost = new URL(originHeader).host;
            if (originHost !== expectedHost) {
              return res.status(403).json({ error: "Cross-origin request rejected." });
            }
          } catch {
            return res.status(403).json({ error: "Invalid request origin." });
          }
        }
      }

      // Live DB re-verification for active admin status when Supabase is active
      if (ctx.supabase && sessionUser.authMode === "supabase") {
        const { data: adminRow } = await ctx.supabase
          .from("admin_users")
          .select("id, email, full_name, role, permissions, is_active")
          .ilike("email", sessionUser.email)
          .maybeSingle();

        if (!adminRow || !adminRow.is_active) {
          return res.status(403).json({
            error: "Admin account is deactivated or no longer authorized.",
          });
        }

        const role = adminRow.role as AdminRole;
        const dbPermissions = Array.isArray(adminRow.permissions)
          ? (adminRow.permissions as AdminPermission[])
          : ADMIN_ROLE_PERMISSIONS[role] || [];

        sessionUser.role = role;
        sessionUser.permissions =
          dbPermissions.length > 0 ? dbPermissions : ADMIN_ROLE_PERMISSIONS[role] || [];
      }

      if (
        requiredPermission &&
        sessionUser.role !== "super_admin" &&
        !sessionUser.permissions.includes(requiredPermission)
      ) {
        return res.status(403).json({
          error: `Insufficient permissions: requires "${requiredPermission}".`,
        });
      }

      req.adminUser = sessionUser;
      return next();
    };

  const isHttpsRequest = (req: Request): boolean => {
    const proto = String(req.headers["x-forwarded-proto"] || "").toLowerCase();
    return req.secure || proto.includes("https");
  };

  const setAdminCookie = (req: Request, res: Response, token: string) => {
    if (isHttpsRequest(req)) {
      const encoded = encodeURIComponent(token);
      res.setHeader(
        "Set-Cookie",
        `${ADMIN_COOKIE_NAME}=${encoded}; Path=/; Max-Age=${SESSION_TTL_SECONDS}; HttpOnly; Secure; SameSite=None; Partitioned`,
      );
      return;
    }
    res.cookie(ADMIN_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: false,
      path: "/",
      maxAge: SESSION_TTL_SECONDS * 1000,
    });
  };

  const getAdminSetupState = async (): Promise<{ needsSetup: boolean; reason?: string }> => {
    const bootstrapPassword = (process.env.ADMIN_BOOTSTRAP_PASSWORD || "").trim();

    if (ctx.supabase) {
      const { data: rows, error } = await ctx.supabase
        .from("admin_users")
        .select("id, auth_user_id, is_active")
        .eq("is_active", true);

      if (error || !rows) {
        return { needsSetup: false, reason: error?.message || "query_failed" };
      }
      if (rows.length === 0) {
        return { needsSetup: true, reason: "no_active_admins" };
      }
      const anyClaimed = rows.some((r) => Boolean(r.auth_user_id));
      return { needsSetup: !anyClaimed, reason: anyClaimed ? "claimed" : "unclaimed_admin" };
    }

    if (bootstrapPassword.length >= 6) {
      return { needsSetup: false };
    }

    const anyClaimedLocal = localAdmins.some((a) => Boolean(a.passwordHash));
    return { needsSetup: !anyClaimedLocal };
  };

  // Public capability check for the Admin Login screen (no secrets exposed)
  app.get("/api/admin/auth/status", async (_req: Request, res: Response) => {
    const setupState = await getAdminSetupState().catch(() => ({ needsSetup: false }));
    return res.status(200).json({
      dataMode,
      supabaseConfigured: ctx.isSupabaseReady,
      vonageConfigured: false,
      needsSetup: setupState.needsSetup,
    });
  });

  // One-Time First-Run Super Admin Setup / Claim (locks permanently once claimed or env secret is set)
  app.post("/api/admin/auth/claim", authRateLimiter, async (req: Request, res: Response) => {
    const schema = z.object({
      identifier: z.string().min(3).max(200).optional(),
      email: z.string().email().optional(),
      password: z.string().min(6).max(200),
      fullName: z.string().min(2).max(100).optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Enter a valid email or authorized phone and a password (6+ characters)." });
    }

    const rawIdentifier = (parsed.data.identifier || parsed.data.email || "").trim();
    const isPhoneClaim = isAuthorizedAdminPhone(rawIdentifier);
    const normalizedEmail = isPhoneClaim ? OWNER_EMAIL : rawIdentifier.toLowerCase();
    const password = parsed.data.password;

    try {
      const setupState = await getAdminSetupState();
      if (!setupState.needsSetup) {
        return res.status(409).json({
          error: "Administrator setup is already complete. Please sign in with your password.",
        });
      }

      if (!isAuthorizedAdminOrOwner(normalizedEmail, rawIdentifier)) {
        return res.status(403).json({
          error: "Access denied. Only the Owner or Admin account can claim Admin Portal access.",
        });
      }

      const assignedRole = getAuthorizedAdminRole(normalizedEmail, rawIdentifier) || "admin";
      const assignedPermissions = ADMIN_ROLE_PERMISSIONS[assignedRole];
      const defaultFullName =
        assignedRole === "super_admin" ? "Platform Owner" : "Platform Admin";

      if (ctx.supabase) {
        const { data: allAdmins, error: listErr } = await ctx.supabase
          .from("admin_users")
          .select("id, auth_user_id, email, full_name, role, permissions, is_active");

        if (listErr) {
          return res.status(500).json({ error: "Could not inspect admin_users table." });
        }

        const existingRows = allAdmins || [];
        if (existingRows.some((r) => Boolean(r.auth_user_id))) {
          return res.status(409).json({
            error: "Administrator account is already claimed. Please sign in normally.",
          });
        }

        let targetAdmin = existingRows.find(
          (r) => String(r.email || "").toLowerCase() === normalizedEmail,
        );

        if (!targetAdmin) {
          const { data: inserted, error: insertErr } = await ctx.supabase
            .from("admin_users")
            .insert([
              {
                email: normalizedEmail,
                full_name: parsed.data.fullName?.trim() || defaultFullName,
                role: assignedRole,
                permissions: assignedPermissions,
                is_active: true,
                created_by: "first_run_claim",
              },
            ])
            .select("id, auth_user_id, email, full_name, role, permissions, is_active")
            .single();
          if (insertErr || !inserted) {
            return res.status(500).json({ error: "Failed to initialize admin record." });
          }
          targetAdmin = inserted;
        } else if (!targetAdmin.is_active) {
          return res.status(403).json({
            error: "This admin account is deactivated.",
          });
        }

        const { data: usersPage, error: usersErr } = await ctx.supabase.auth.admin.listUsers({
          page: 1,
          perPage: 200,
        });
        if (usersErr) {
          return res.status(500).json({ error: "Failed to check Supabase Auth users." });
        }

        const existingAuthUser = (usersPage?.users || []).find(
          (u) => (u.email || "").toLowerCase() === normalizedEmail,
        );

        let authUserId = "";
        if (!existingAuthUser) {
          const { data: created, error: createErr } = await ctx.supabase.auth.admin.createUser({
            email: normalizedEmail,
            password,
            email_confirm: true,
            user_metadata: {
              full_name: targetAdmin.full_name || "Platform Owner",
            },
          });
          if (createErr || !created?.user) {
            return res.status(500).json({
              error: createErr?.message || "Failed to create Supabase Auth admin account.",
            });
          }
          authUserId = created.user.id;
        } else {
          const { data: updated, error: updErr } = await ctx.supabase.auth.admin.updateUserById(
            existingAuthUser.id,
            {
              password,
              email_confirm: true,
            },
          );
          if (updErr || !updated?.user) {
            return res.status(500).json({
              error: updErr?.message || "Failed to link existing Supabase Auth admin account.",
            });
          }
          authUserId = updated.user.id;
        }

        await ctx.supabase
          .from("admin_users")
          .update({
            auth_user_id: authUserId,
            last_login_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq("id", targetAdmin.id);

        const role = targetAdmin.role as AdminRole;
        const permissions =
          Array.isArray(targetAdmin.permissions) && targetAdmin.permissions.length > 0
            ? (targetAdmin.permissions as AdminPermission[])
            : ADMIN_ROLE_PERMISSIONS[role];

        const sessionUser: AdminSessionUser = {
          id: String(targetAdmin.id),
          email: targetAdmin.email,
          fullName: targetAdmin.full_name,
          role,
          permissions,
          authMode: "supabase",
          expiresAt: new Date(Date.now() + SESSION_TTL_SECONDS * 1000).toISOString(),
        };

        const token = signAdminToken(sessionUser);
        setAdminCookie(req, res, token);
        await recordAuditLog(req, sessionUser, "admin.claim", "admin_users", sessionUser.id, {
          authMode: "supabase",
        });

        return res.status(200).json({ admin: sessionUser, token, dataMode });
      }

      // Local Demo fallback claim (scrypt hashed in memory)
      let localTarget = localAdmins.find((a) => a.email.toLowerCase() === normalizedEmail);
      if (!localTarget) {
        localTarget = {
          id: `admin-local-${Date.now()}`,
          email: normalizedEmail,
          full_name: parsed.data.fullName?.trim() || defaultFullName,
          passwordHash: hashAdminPassword(password),
          role: assignedRole,
          permissions: assignedPermissions,
          is_active: true,
          last_login_at: new Date().toISOString(),
          created_at: new Date().toISOString(),
        };
        localAdmins.unshift(localTarget);
      } else {
        localTarget.passwordHash = hashAdminPassword(password);
        localTarget.last_login_at = new Date().toISOString();
      }

      const sessionUser: AdminSessionUser = {
        id: localTarget.id,
        email: localTarget.email,
        fullName: localTarget.full_name,
        role: localTarget.role,
        permissions: localTarget.permissions,
        authMode: "local_demo",
        expiresAt: new Date(Date.now() + SESSION_TTL_SECONDS * 1000).toISOString(),
      };

      const token = signAdminToken(sessionUser);
      setAdminCookie(req, res, token);
      await recordAuditLog(req, sessionUser, "admin.claim", "admin_users", sessionUser.id, {
        authMode: "local_demo",
      });

      return res.status(200).json({ admin: sessionUser, token, dataMode });
    } catch (err) {
      console.error("Admin claim error:", err);
      return res.status(500).json({ error: "Failed to complete admin setup." });
    }
  });

  // Server-Verified Admin Login
  app.post("/api/admin/auth/login", authRateLimiter, async (req: Request, res: Response) => {
    const schema = z.object({
      identifier: z.string().min(3).max(200).optional(),
      email: z.string().email().optional(),
      password: z.string().min(6).max(200).optional(),
      supabaseAccessToken: z.string().min(10).optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Enter a valid email or phone and password." });
    }

    const { identifier, email, password, supabaseAccessToken } = parsed.data;
    const rawIdentifier = (identifier || email || "").trim();
    const isPhoneLogin = isAuthorizedAdminPhone(rawIdentifier);
    const normalizedEmail = isPhoneLogin ? OWNER_EMAIL : rawIdentifier.toLowerCase();
    const bootstrapEmail = (process.env.ADMIN_BOOTSTRAP_EMAIL || "").trim().toLowerCase();
    const bootstrapPassword = (process.env.ADMIN_BOOTSTRAP_PASSWORD || "").trim();
    const ownerDefaultPassword = (process.env.OWNER_DEFAULT_PASSWORD || "Oumer@12").trim();
    const ownerPhoneVariants = ["+251950842537", "0950842537", "950842537", "251950842537"];

    try {
      if (!supabaseAccessToken && !isAuthorizedAdminOrOwner(normalizedEmail, rawIdentifier)) {
        return res.status(403).json({
          error: "Access denied. Only Owner and Admin accounts can access the Admin Portal.",
        });
      }

      if (ctx.supabase) {
        let verifiedEmail = "";
        let authUserId = "";
        let verifiedPhone = isPhoneLogin ? "+251950842537" : "";

        if (supabaseAccessToken) {
          const { data: userRes, error: userErr } = await ctx.supabase.auth.getUser(
            supabaseAccessToken,
          );
          if (userErr || !userRes?.user?.email) {
            return res.status(401).json({ error: "Invalid or expired Supabase session token." });
          }
          verifiedEmail = userRes.user.email.toLowerCase();
          authUserId = userRes.user.id;
        } else if (
          bootstrapPassword.length >= 6 &&
          bootstrapEmail &&
          normalizedEmail === bootstrapEmail &&
          password &&
          safeStringCompare(password, bootstrapPassword)
        ) {
          verifiedEmail = bootstrapEmail;
        } else if (isPhoneLogin && password) {
          const { data: ownerProfile } = await ctx.supabase
            .from("profiles")
            .select("id, phone, email, password")
            .in("phone", ownerPhoneVariants)
            .limit(1)
            .maybeSingle();

          const storedProfilePw =
            typeof ownerProfile?.password === "string" ? ownerProfile.password : "";

          if (ownerProfile && verifyUserAccountPassword(storedProfilePw, password)) {
            verifiedEmail = OWNER_EMAIL;
            verifiedPhone = ownerProfile.phone || "+251950842537";
          } else if (!ownerProfile && ownerDefaultPassword && safeStringCompare(password, ownerDefaultPassword)) {
            verifiedEmail = OWNER_EMAIL;
            verifiedPhone = "+251950842537";
          } else if (ctx.supabaseUrl && ctx.supabaseAnonKey) {
            const authClient = createClient(ctx.supabaseUrl, ctx.supabaseAnonKey, {
              auth: { persistSession: false, autoRefreshToken: false },
            });
            const { data: signInData } = await authClient.auth.signInWithPassword({
              email: OWNER_EMAIL,
              password,
            });
            if (signInData.user?.email) {
              verifiedEmail = signInData.user.email.toLowerCase();
              authUserId = signInData.user.id;
            }
          }

          if (!verifiedEmail) {
            return res.status(401).json({ error: "Invalid administrator phone or password." });
          }
        } else if (normalizedEmail && password) {
          if (!ctx.supabaseUrl || !ctx.supabaseAnonKey) {
            return res.status(503).json({
              error: "SUPABASE_ANON_KEY is required on the server for password verification.",
            });
          }
          const authClient = createClient(ctx.supabaseUrl, ctx.supabaseAnonKey, {
            auth: { persistSession: false, autoRefreshToken: false },
          });
          const { data: signInData, error: signInErr } =
            await authClient.auth.signInWithPassword({
              email: normalizedEmail,
              password,
            });

          if (signInErr || !signInData.user?.email) {
            const setupState = await getAdminSetupState().catch(() => ({ needsSetup: false }));
            if (setupState.needsSetup) {
              return res.status(401).json({
                error: "Admin password is not set up yet. Complete the First-Run Admin Setup below.",
                needsSetup: true,
              });
            }
            if (signInErr && /email not confirmed/i.test(signInErr.message)) {
              return res.status(401).json({
                error: "Admin email is not confirmed in Supabase Auth yet.",
              });
            }
            return res.status(401).json({ error: "Invalid administrator email or password." });
          }
          verifiedEmail = signInData.user.email.toLowerCase();
          authUserId = signInData.user.id;
        } else {
          return res.status(400).json({ error: "Email or phone and password are required." });
        }

        if (!isAuthorizedAdminOrOwner(verifiedEmail, verifiedPhone)) {
          return res.status(403).json({
            error: "Access denied. Only Owner and Admin accounts can access the Admin Portal.",
          });
        }

        const { data: initialAdminRow, error: adminErr } = await ctx.supabase
          .from("admin_users")
          .select("id, auth_user_id, email, full_name, role, permissions, is_active")
          .ilike("email", verifiedEmail)
          .maybeSingle();
        let adminRow = initialAdminRow;

        if (adminErr) {
          return res.status(500).json({
            error:
              "Admin role verification failed. Ensure the admin_users migration has been applied.",
          });
        }

        if (!adminRow) {
          const autoRole = getAuthorizedAdminRole(verifiedEmail, verifiedPhone) || "admin";
          const { data: createdRow, error: createRowErr } = await ctx.supabase
            .from("admin_users")
            .insert([
              {
                auth_user_id: authUserId || null,
                email: verifiedEmail,
                full_name: autoRole === "super_admin" ? "Platform Owner" : "Platform Admin",
                role: autoRole,
                permissions: ADMIN_ROLE_PERMISSIONS[autoRole],
                is_active: true,
                created_by: "authorized_owner_admin_sync",
              },
            ])
            .select("id, auth_user_id, email, full_name, role, permissions, is_active")
            .single();

          if (createRowErr || !createdRow) {
            return res.status(403).json({
              error: "This account is not authorized for the Admin Portal.",
            });
          }
          adminRow = createdRow;
        }

        if (!adminRow.is_active) {
          return res.status(403).json({
            error: "This account is not authorized for the Admin Portal.",
          });
        }

        await ctx.supabase
          .from("admin_users")
          .update({
            auth_user_id: adminRow.auth_user_id || authUserId || null,
            last_login_at: new Date().toISOString(),
          })
          .eq("id", adminRow.id);

        const role = adminRow.role as AdminRole;
        const permissions =
          Array.isArray(adminRow.permissions) && adminRow.permissions.length > 0
            ? (adminRow.permissions as AdminPermission[])
            : ADMIN_ROLE_PERMISSIONS[role];

        const sessionUser: AdminSessionUser = {
          id: String(adminRow.id),
          email: adminRow.email,
          phone: verifiedPhone || undefined,
          fullName: adminRow.full_name,
          role,
          permissions,
          authMode: "supabase",
          expiresAt: new Date(Date.now() + SESSION_TTL_SECONDS * 1000).toISOString(),
        };

        const token = signAdminToken(sessionUser);
        setAdminCookie(req, res, token);
        await recordAuditLog(req, sessionUser, "admin.login", "admin_users", sessionUser.id, {
          authMode: "supabase",
        });

        return res.status(200).json({ admin: sessionUser, token, dataMode });
      }

      // Local Demo Mode (only active when Supabase service role is not configured)
      if (!rawIdentifier || !password) {
        return res.status(400).json({ error: "Email or phone and password are required." });
      }
      if (!isAuthorizedAdminOrOwner(normalizedEmail, rawIdentifier)) {
        return res.status(403).json({
          error: "Access denied. Only Owner and Admin accounts can access the Admin Portal.",
        });
      }

      const matchedLocal = localAdmins.find(
        (a) => a.email.toLowerCase() === normalizedEmail && a.is_active,
      );

      const matchedLocalPhoneProfile = isPhoneLogin
        ? ctx.localProfiles.find(
            (p) => isAuthorizedAdminPhone(p.phone) && verifyUserAccountPassword(p.password, password),
          )
        : undefined;

      const matchesBootstrapEnv =
        bootstrapPassword.length >= 6 &&
        safeStringCompare(password, bootstrapPassword) &&
        Boolean(matchedLocal);
      const matchesClaimedHash =
        Boolean(matchedLocal?.passwordHash) &&
        verifyAdminPassword(matchedLocal?.passwordHash, password);

      if (
        !matchedLocal ||
        (!matchesBootstrapEnv && !matchesClaimedHash && !matchedLocalPhoneProfile)
      ) {
        const setupState = await getAdminSetupState().catch(() => ({ needsSetup: false }));
        if (setupState.needsSetup && !isPhoneLogin) {
          return res.status(401).json({
            error: "Admin password is not set up yet. Complete the First-Run Admin Setup below.",
            needsSetup: true,
          });
        }
        return res.status(401).json({ error: "Invalid administrator email/phone or password." });
      }

      matchedLocal.last_login_at = new Date().toISOString();
      const sessionUser: AdminSessionUser = {
        id: matchedLocal.id,
        email: matchedLocal.email,
        phone: isPhoneLogin ? "+251950842537" : undefined,
        fullName: matchedLocal.full_name,
        role: matchedLocal.role,
        permissions: matchedLocal.permissions,
        authMode: "local_demo",
        expiresAt: new Date(Date.now() + SESSION_TTL_SECONDS * 1000).toISOString(),
      };

      const token = signAdminToken(sessionUser);
      setAdminCookie(req, res, token);
      await recordAuditLog(req, sessionUser, "admin.login", "admin_users", sessionUser.id, {
        authMode: "local_demo",
      });

      return res.status(200).json({ admin: sessionUser, token, dataMode });
    } catch (err) {
      console.error("Admin login error:", err);
      return res.status(500).json({ error: "Authentication service error." });
    }
  });

  app.post("/api/admin/auth/logout", (req: AdminRequest, res: Response) => {
    if (isHttpsRequest(req)) {
      res.setHeader(
        "Set-Cookie",
        `${ADMIN_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`,
      );
    } else {
      res.clearCookie(ADMIN_COOKIE_NAME, { path: "/" });
    }
    return res.status(200).json({ success: true });
  });

  app.get("/api/admin/auth/me", requireAdmin(), (req: AdminRequest, res: Response) => {
    return res.status(200).json({ admin: req.adminUser, dataMode });
  });

  // Apply API rate limiter to all operational admin routes
  app.use("/api/admin", apiRateLimiter);

  // Helper loaders (Supabase Live vs Local Demo)
  const loadUsers = async (): Promise<AdminUserRecord[]> => {
    const depositSumMap = new Map<number, number>();
    if (ctx.supabase) {
      const { data: txData } = await ctx.supabase
        .from("transactions")
        .select("user_id, amount, type, status")
        .eq("type", "deposit")
        .eq("status", "completed");
      if (txData) {
        txData.forEach((t) => {
          const uid = Number(t.user_id);
          const amt = Number(t.amount) || 0;
          depositSumMap.set(uid, (depositSumMap.get(uid) || 0) + amt);
        });
      }

      const { data, error } = await ctx.supabase
        .from("profiles")
        .select(
          "id, telegram_id, username, phone, balance, bonus_balance, games_played, games_won, games_won_after_deposit, has_deposited, referrer_id, account_status, phone_verified, created_at",
        )
        .order("created_at", { ascending: false })
        .limit(1000);
      if (error) throw error;

      const rows = data || [];
      const refCounts = new Map<number, number>();
      rows.forEach((r) => {
        if (r.referrer_id) {
          refCounts.set(Number(r.referrer_id), (refCounts.get(Number(r.referrer_id)) || 0) + 1);
        }
      });

      return rows.map((r) => {
        const uid = Number(r.telegram_id);
        const calcDeposit = depositSumMap.get(uid) || (r.has_deposited ? 500 : 0);
        return {
          id: String(r.id),
          telegram_id: uid,
          referral_id: String(uid),
          username: r.username || `Player_${uid}`,
          phone: r.phone || "",
          balance: Number(r.balance) || 0,
          bonus_balance: Number(r.bonus_balance) || 0,
          games_played: Number(r.games_played) || 0,
          games_won: Number(r.games_won) || 0,
          games_won_after_deposit: Number(r.games_won_after_deposit) || 0,
          has_deposited: Boolean(r.has_deposited),
          referrals_count: refCounts.get(uid) || 0,
          referrer_id: r.referrer_id ? Number(r.referrer_id) : null,
          phone_verified: Boolean(r.phone_verified ?? Boolean(r.phone)),
          total_deposit: calcDeposit,
          account_status:
            (r.account_status as "active" | "suspended" | "flagged") || "active",
          created_at: r.created_at || new Date().toISOString(),
        };
      });
    }

    ctx.localTransactions.forEach((t) => {
      if (String(t.type) === "deposit" && String(t.status) === "completed") {
        const uid = Number(t.user_id);
        const amt = Number(t.amount) || 0;
        depositSumMap.set(uid, (depositSumMap.get(uid) || 0) + amt);
      }
    });

    return ctx.localProfiles.map((p) => {
      const uid = Number(p.telegram_id);
      const calcDeposit = depositSumMap.get(uid) || (p.has_deposited ? 500 : 0);
      return {
        id: p.id,
        telegram_id: uid,
        referral_id: p.referral_id || String(uid),
        username: p.username,
        phone: p.phone,
        balance: Number(p.balance) || 0,
        bonus_balance: Number(p.bonus_balance) || 0,
        games_played: Number(p.games_played) || 0,
        games_won: Number(p.games_won) || 0,
        games_won_after_deposit: Number(p.games_won_after_deposit) || 0,
        has_deposited: Boolean(p.has_deposited),
        referrals_count: Number(p.referrals_count) || 0,
        referrer_id: p.referrer_id ?? null,
        phone_verified: p.phone_verified ?? true,
        total_deposit: calcDeposit,
        account_status: p.account_status || "active",
        created_at: p.created_at || new Date(Date.now() - 86_400_000).toISOString(),
      };
    });
  };

  const loadTransactions = async (): Promise<AdminTransactionRecord[]> => {
    const users = await loadUsers();
    const userMap = new Map<number, AdminUserRecord>();
    users.forEach((u) => userMap.set(u.telegram_id, u));

    if (ctx.supabase) {
      const { data, error } = await ctx.supabase
        .from("transactions")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(1000);
      if (error) throw error;

      return (data || []).map((tx) => {
        const uid = Number(tx.user_id);
        const owner = userMap.get(uid);
        const meta = (tx.metadata || {}) as Record<string, unknown>;
        return {
          id: String(tx.id),
          user_id: uid,
          username: owner?.username || (meta.recipientUsername as string) || `User_${uid}`,
          phone: owner?.phone || "",
          user_phone_verified: owner?.phone_verified ?? false,
          user_has_deposited: owner?.has_deposited ?? false,
          user_balance: owner?.balance ?? 0,
          user_bonus_balance: owner?.bonus_balance ?? 0,
          amount: Number(tx.amount) || 0,
          type: tx.type as AdminTransactionRecord["type"],
          status: (tx.status as AdminTransactionRecord["status"]) || "completed",
          payment_provider:
            (tx.payment_provider as string) ||
            (meta.provider as string) ||
            (meta.method as string) ||
            null,
          external_ref: (tx.external_ref as string) || (meta.refId as string) || null,
          reconciled_by: (tx.reconciled_by as string) || null,
          reconciled_at: (tx.reconciled_at as string) || null,
          reconciliation_note: (tx.reconciliation_note as string) || null,
          metadata: meta,
          created_at: tx.created_at || new Date().toISOString(),
        };
      });
    }

    return ctx.localTransactions.map((tx) => {
      const uid = Number(tx.user_id);
      const owner = userMap.get(uid);
      const meta = (tx.metadata || {}) as Record<string, unknown>;
      return {
        id: String(tx.id),
        user_id: uid,
        username:
          owner?.username ||
          (tx.recipient_username as string) ||
          (meta.recipientUsername as string) ||
          `User_${uid}`,
        phone: owner?.phone || "",
        user_phone_verified: owner?.phone_verified ?? false,
        user_has_deposited: owner?.has_deposited ?? false,
        user_balance: owner?.balance ?? 0,
        user_bonus_balance: owner?.bonus_balance ?? 0,
        amount: Number(tx.amount) || 0,
        type: String(tx.type) as AdminTransactionRecord["type"],
        status: (String(tx.status || "completed") as AdminTransactionRecord["status"]),
        payment_provider:
          (tx.payment_provider as string) ||
          (meta.provider as string) ||
          (meta.method as string) ||
          null,
        external_ref: (tx.external_ref as string) || (meta.refId as string) || null,
        reconciled_by: (tx.reconciled_by as string) || null,
        reconciled_at: (tx.reconciled_at as string) || null,
        reconciliation_note: (tx.reconciliation_note as string) || null,
        metadata: meta,
        created_at: String(tx.created_at || new Date().toISOString()),
      };
    });
  };

  const loadCompletedGames = async (): Promise<AdminCompletedGameItem[]> => {
    const users = await loadUsers();
    const userMap = new Map<number, AdminUserRecord>();
    users.forEach((u) => userMap.set(u.telegram_id, u));

    if (ctx.supabase) {
      const { data, error } = await ctx.supabase
        .from("game_history")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(500);
      if (error) throw error;

      return (data || []).map((g) => {
        const prize = Number(g.prize_amount) || 0;
        const pool =
          Number(g.total_stake_pool) ||
          Math.round(prize / (1 - APP_CONFIG.GAME.HOUSE_FEE_PERCENT));
        const fee = Number(g.house_fee) || Math.max(0, pool - prize);
        const winId = Number(g.winner_id);
        return {
          id: String(g.id),
          round_number: g.round_number ? Number(g.round_number) : null,
          winner_id: winId,
          winner_username: userMap.get(winId)?.username || `Player_${winId}`,
          prize_amount: prize,
          total_stake_pool: pool,
          house_fee: fee,
          card_id: Number(g.card_id) || 1,
          mode: g.mode === "mini" ? "mini" : "classic",
          called_numbers: Array.isArray(g.called_numbers) ? g.called_numbers : [],
          win_numbers: Array.isArray(g.win_numbers) ? g.win_numbers : [],
          player_count: Number(g.player_count) || 2,
          status: (g.status as AdminCompletedGameItem["status"]) || "completed",
          created_at: g.created_at || new Date().toISOString(),
        };
      });
    }

    return ctx.localGames.map((g) => {
      const prize = Number(g.prize_amount) || 0;
      const pool =
        Number(g.total_stake_pool) ||
        Math.round(prize / (1 - APP_CONFIG.GAME.HOUSE_FEE_PERCENT));
      const fee = Number(g.house_fee) || Math.max(0, pool - prize);
      return {
        id: g.id,
        round_number: g.round_number ?? null,
        winner_id: g.winner_id,
        winner_username: userMap.get(g.winner_id)?.username || `Player_${g.winner_id}`,
        prize_amount: prize,
        total_stake_pool: pool,
        house_fee: fee,
        card_id: g.card_id,
        winning_card_ids: g.winning_card_ids,
        mode: g.mode,
        called_numbers: g.called_numbers,
        win_numbers: g.win_numbers,
        player_count: g.player_count,
        status: g.status || "completed",
        created_at: g.created_at,
      };
    });
  };

  const loadOtpEvents = async (): Promise<AdminOtpEventItem[]> => {
    return [];
  };

  const loadPaymentProofs = async (): Promise<AdminPaymentProofRecord[]> => {
    const users = await loadUsers();
    const userMap = new Map<number, AdminUserRecord>();
    users.forEach((u) => userMap.set(u.telegram_id, u));

    if (ctx.supabase) {
      const { data, error } = await ctx.supabase
        .from("payment_proofs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200);
      if (!error && data) {
        return data.map((p) => {
          const uid = Number(p.user_id || 0);
          const owner = userMap.get(uid);
          return {
            id: String(p.id),
            user_id: uid,
            username: p.username || owner?.username || `Player_${uid}`,
            user_phone_verified: owner?.phone_verified ?? false,
            user_has_deposited: owner?.has_deposited ?? false,
            provider: p.provider || "telebirr",
            ref_id: p.ref_id,
            amount: Number(p.amount) || 0,
            notes: p.notes || "",
            receipt_filename: p.receipt_filename || "",
            status: (p.status as AdminPaymentProofRecord["status"]) || "pending",
            reviewed_by: p.reviewed_by || null,
            reviewed_at: p.reviewed_at || null,
            created_at: p.created_at,
          };
        });
      }
    }
    return ctx.localPaymentProofs.map((p) => {
      const owner = userMap.get(Number(p.user_id));
      return {
        ...p,
        user_phone_verified: owner?.phone_verified ?? false,
        user_has_deposited: owner?.has_deposited ?? false,
      };
    });
  };

  const loadAuditLogs = async (): Promise<AdminAuditLogRecord[]> => {
    if (ctx.supabase) {
      const { data, error } = await ctx.supabase
        .from("audit_logs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(500);
      if (!error && data) {
        return data.map((a) => ({
          id: String(a.id),
          actor_id: String(a.actor_id),
          actor_email: a.actor_email,
          actor_role: a.actor_role,
          action: a.action,
          target_type: a.target_type,
          target_id: a.target_id,
          details: (a.details || {}) as Record<string, unknown>,
          ip_address: a.ip_address || null,
          created_at: a.created_at,
        }));
      }
    }
    return ctx.localAuditLogs;
  };

  // 1. OVERVIEW
  app.get(
    "/api/admin/overview",
    requireAdmin("overview:read"),
    async (_req: AdminRequest, res: Response) => {
      try {
        const [users, txs, games, otpEvents, audits] = await Promise.all([
          loadUsers(),
          loadTransactions(),
          loadCompletedGames(),
          loadOtpEvents(),
          loadAuditLogs(),
        ]);

        const lobby = ctx.getLobbySnapshot();
        const now = Date.now();
        const dayMs = 86_400_000;
        const newSignups24h = users.filter(
          (u) => now - new Date(u.created_at).getTime() <= dayMs,
        ).length;
        const newSignups7d = users.filter(
          (u) => now - new Date(u.created_at).getTime() <= 7 * dayMs,
        ).length;

        const totalDepositVolume = txs
          .filter((t) => t.type === "deposit" && t.status === "completed")
          .reduce((sum, t) => sum + t.amount, 0);

        const pendingTxs = txs.filter((t) => t.status === "pending");
        const pendingWithdrawalsAmount = pendingTxs
          .filter((t) => t.type === "withdrawal" || t.type === "withdraw")
          .reduce((sum, t) => sum + t.amount, 0);

        const houseRevenueTotal = games.reduce((sum, g) => sum + (g.house_fee || 0), 0);
        const bonusLiabilityTotal = users.reduce((sum, u) => sum + u.bonus_balance, 0);

        const otp24h = otpEvents.filter(
          (o) => now - new Date(o.created_at).getTime() <= dayMs,
        );
        const otpFailed24h = otp24h.filter((o) => o.status === "failed").length;
        const otpFailureRate24h =
          otp24h.length > 0
            ? Number(((otpFailed24h / otp24h.length) * 100).toFixed(1))
            : 0;

        const dayLabels = buildLast7DaysLabels();
        const signupSeries: DailySeriesPoint[] = dayLabels.map((label) => ({
          label,
          value: users.filter((u) => u.created_at.slice(5, 10) === label).length,
        }));
        const revenueSeries: DailySeriesPoint[] = dayLabels.map((label) => ({
          label,
          value: txs
            .filter(
              (t) =>
                t.created_at.slice(5, 10) === label &&
                t.type === "deposit" &&
                t.status === "completed",
            )
            .reduce((s, t) => s + t.amount, 0),
          secondaryValue: games
            .filter((g) => g.created_at.slice(5, 10) === label)
            .reduce((s, g) => s + g.house_fee, 0),
        }));

        const geminiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
        const serviceHealth: ServiceHealthItem[] = [
          {
            id: "supabase-db",
            name: "Supabase PostgreSQL",
            status: ctx.isSupabaseReady ? "operational" : "unconfigured",
            detail: ctx.isSupabaseReady
              ? "Service-role backend connected"
              : "Using local in-memory store (configure SUPABASE_SERVICE_ROLE_KEY)",
            mode: ctx.isSupabaseReady ? "live" : "fallback",
          },
          {
            id: "supabase-auth",
            name: "Supabase Auth & RLS",
            status:
              ctx.isSupabaseReady && Boolean(ctx.supabaseAnonKey)
                ? "operational"
                : "unconfigured",
            detail:
              ctx.isSupabaseReady && Boolean(ctx.supabaseAnonKey)
                ? "Server-verified admin JWT + RBAC active"
                : "Demo session signing active (connect Supabase for production Auth)",
            mode: ctx.isSupabaseReady && Boolean(ctx.supabaseAnonKey) ? "live" : "fallback",
          },
          {
            id: "gemini-ai",
            name: "Customer AI Assistant",
            status: geminiConfigured ? "operational" : "unconfigured",
            detail: geminiConfigured
              ? "Server-side Gemini API configured"
              : "Missing GEMINI_API_KEY in server environment",
            mode: geminiConfigured ? "live" : "missing",
          },
        ];

        const recentActivity: AdminActivityItem[] = [
          ...txs.slice(0, 4).map((t) => ({
            id: `act-tx-${t.id}`,
            category: "transaction" as const,
            title: `${t.type.toUpperCase()} • ${t.amount.toLocaleString()} ETB`,
            detail: `${t.username || t.user_id} (${t.status})`,
            timestamp: t.created_at,
            status:
              t.status === "completed"
                ? ("success" as const)
                : t.status === "pending"
                  ? ("warning" as const)
                  : ("danger" as const),
          })),
          ...games.slice(0, 3).map((g) => ({
            id: `act-gm-${g.id}`,
            category: "game" as const,
            title: `${g.mode.toUpperCase()} Round Won • ${g.prize_amount.toLocaleString()} ETB`,
            detail: `Winner: ${g.winner_username} (Card #${g.card_id})`,
            timestamp: g.created_at,
            status: "success" as const,
          })),
          ...audits.slice(0, 3).map((a) => ({
            id: `act-aud-${a.id}`,
            category: "audit" as const,
            title: a.action,
            detail: `${a.actor_email} → ${a.target_type}:${a.target_id}`,
            timestamp: a.created_at,
            status: "neutral" as const,
          })),
        ]
          .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
          .slice(0, 10);

        const pendingApprovals = pendingTxs.filter(
          (t) =>
            t.type === "deposit" ||
            t.type === "withdrawal" ||
            t.type === "withdraw",
        );

        return res.status(200).json({
          dataMode,
          kpis: {
            totalUsers: users.length,
            newSignups24h,
            newSignups7d,
            activeLobbyPlayers: lobby.playersQueued,
            activePlayingRounds: lobby.activeRounds.filter((r) => r.status === "playing")
              .length,
            totalCompletedGames: games.length,
            totalDepositVolume,
            pendingTransactionsCount: pendingTxs.length,
            pendingWithdrawalsAmount,
            houseRevenueTotal,
            bonusLiabilityTotal,
            otpRequests24h: otp24h.length,
            otpFailureRate24h,
          },
          signupSeries,
          revenueSeries,
          serviceHealth,
          recentActivity,
          pendingApprovals,
        });
      } catch (err) {
        console.error("Admin overview error:", err);
        return res.status(500).json({ error: "Failed to load overview metrics." });
      }
    },
  );

  // 2. USERS
  app.get(
    "/api/admin/users",
    requireAdmin("users:read"),
    async (req: AdminRequest, res: Response) => {
      try {
        const search = String(req.query.search || "").trim().toLowerCase();
        const status = String(req.query.status || "all");
        const verified = String(req.query.verified || "all");
        const deposited = String(req.query.deposited || "all");

        const sortBy = String(req.query.sortBy || "created_at");
        const sortOrder = String(req.query.sortOrder || "desc");

        let users = await loadUsers();

        if (search) {
          users = users.filter(
            (u) =>
              u.username.toLowerCase().includes(search) ||
              u.phone.toLowerCase().includes(search) ||
              u.referral_id.includes(search),
          );
        }
        if (status !== "all") {
          users = users.filter((u) => u.account_status === status);
        }
        if (verified === "verified") {
          users = users.filter((u) => u.phone_verified);
        } else if (verified === "unverified") {
          users = users.filter((u) => !u.phone_verified);
        }
        if (deposited === "yes") {
          users = users.filter((u) => u.has_deposited);
        } else if (deposited === "no") {
          users = users.filter((u) => !u.has_deposited);
        }

        users.sort((a, b) => {
          let valA = 0;
          let valB = 0;
          if (sortBy === "total_deposit") {
            valA = a.total_deposit;
            valB = b.total_deposit;
          } else if (sortBy === "balance") {
            valA = a.balance + a.bonus_balance;
            valB = b.balance + b.bonus_balance;
          } else if (sortBy === "games_won") {
            valA = a.games_won;
            valB = b.games_won;
          } else if (sortBy === "referrals_count") {
            valA = a.referrals_count;
            valB = b.referrals_count;
          } else {
            valA = new Date(a.created_at).getTime();
            valB = new Date(b.created_at).getTime();
          }
          return sortOrder === "asc" ? valA - valB : valB - valA;
        });

        const paged = paginate(users, req.query.page, req.query.pageSize);
        return res.status(200).json({ dataMode, ...paged });
      } catch (err) {
        console.error("Admin users error:", err);
        return res.status(500).json({ error: "Failed to load users list." });
      }
    },
  );

  app.patch(
    "/api/admin/users/:telegramId",
    requireAdmin("users:write"),
    async (req: AdminRequest, res: Response) => {
      const schema = z.object({
        account_status: z.enum(["active", "suspended", "flagged"]).optional(),
        phone_verified: z.boolean().optional(),
        balance_adjustment: z.number().min(-1000000).max(1000000).optional(),
        balance_set: z.number().min(0).max(10000000).optional(),
        bonus_adjustment: z.number().min(-1000000).max(1000000).optional(),
        bonus_set: z.number().min(0).max(10000000).optional(),
        mark_deposited: z.boolean().optional(),
        adjustment_note: z.string().max(300).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid user update payload." });
      }

      const telegramId = Number(req.params.telegramId);
      if (Number.isNaN(telegramId)) {
        return res.status(400).json({ error: "Invalid user ID." });
      }

      try {
        const nowIso = new Date().toISOString();
        const adjNote = parsed.data.adjustment_note?.trim() || "Admin direct adjustment";

        if (ctx.supabase) {
          const { data: existing, error: fetchErr } = await ctx.supabase
            .from("profiles")
            .select("telegram_id, username, phone, balance, bonus_balance, has_deposited, account_status, phone_verified")
            .eq("telegram_id", telegramId)
            .maybeSingle();

          if (fetchErr) throw fetchErr;
          if (!existing) return res.status(404).json({ error: "User not found." });

          const updates: Record<string, unknown> = { updated_at: nowIso };
          if (parsed.data.account_status !== undefined) {
            updates.account_status = parsed.data.account_status;
          }
          if (parsed.data.phone_verified !== undefined) {
            updates.phone_verified = parsed.data.phone_verified;
          }
          if (parsed.data.mark_deposited !== undefined) {
            updates.has_deposited = parsed.data.mark_deposited;
          }

          let nextBalance = Number(existing.balance || 0);
          let balDelta = 0;
          if (parsed.data.balance_set !== undefined) {
            const targetBal = Math.max(0, Number(Number(parsed.data.balance_set).toFixed(2)));
            balDelta = Number((targetBal - nextBalance).toFixed(2));
            nextBalance = targetBal;
            updates.balance = nextBalance;
            if (balDelta > 0 && parsed.data.mark_deposited) {
              updates.has_deposited = true;
            }
          } else if (parsed.data.balance_adjustment !== undefined && parsed.data.balance_adjustment !== 0) {
            balDelta = Number(parsed.data.balance_adjustment);
            nextBalance = Math.max(0, Number((nextBalance + balDelta).toFixed(2)));
            updates.balance = nextBalance;
            if (balDelta > 0 && parsed.data.mark_deposited) {
              updates.has_deposited = true;
            }
          }

          let nextBonus = Number(existing.bonus_balance || 0);
          let bonusDelta = 0;
          if (parsed.data.bonus_set !== undefined) {
            const targetBon = Math.max(0, Number(Number(parsed.data.bonus_set).toFixed(2)));
            bonusDelta = Number((targetBon - nextBonus).toFixed(2));
            nextBonus = targetBon;
            updates.bonus_balance = nextBonus;
          } else if (parsed.data.bonus_adjustment !== undefined && parsed.data.bonus_adjustment !== 0) {
            bonusDelta = Number(parsed.data.bonus_adjustment);
            nextBonus = Math.max(0, Number((nextBonus + bonusDelta).toFixed(2)));
            updates.bonus_balance = nextBonus;
          }

          const { data: updatedRow, error } = await ctx.supabase
            .from("profiles")
            .update(updates)
            .eq("telegram_id", telegramId)
            .select("telegram_id, username, balance, bonus_balance, has_deposited, account_status, phone_verified")
            .maybeSingle();

          if (error) throw error;
          if (!updatedRow) return res.status(404).json({ error: "User not found." });

          if (balDelta !== 0) {
            await ctx.supabase.from("transactions").insert([
              {
                user_id: telegramId,
                phone: existing.phone || null,
                amount: Math.abs(balDelta),
                type: balDelta > 0 ? "deposit" : "withdrawal",
                status: "completed",
                payment_provider: "Admin Adjustment",
                reconciled_by: req.adminUser!.email,
                reconciled_at: nowIso,
                reconciliation_note: adjNote,
                metadata: {
                  reason: adjNote,
                  adminAdjusted: true,
                  internalOnly: true,
                  previousBalance: existing.balance,
                  newBalance: nextBalance,
                  delta: balDelta,
                  adjustedBy: req.adminUser!.email,
                },
              },
            ]);
          }

          if (bonusDelta !== 0) {
            await ctx.supabase.from("transactions").insert([
              {
                user_id: telegramId,
                phone: existing.phone || null,
                amount: Math.abs(bonusDelta),
                type: "referral_bonus",
                status: "completed",
                payment_provider: "Admin Bonus",
                reconciled_by: req.adminUser!.email,
                reconciled_at: nowIso,
                reconciliation_note: adjNote,
                metadata: {
                  reason: adjNote,
                  adminAdjusted: true,
                  internalOnly: true,
                  previousBonusBalance: existing.bonus_balance,
                  newBonusBalance: nextBonus,
                  delta: bonusDelta,
                  adjustedBy: req.adminUser!.email,
                },
              },
            ]);
          }

          await recordAuditLog(
            req,
            req.adminUser!,
            "user.updated",
            "profile",
            String(telegramId),
            { ...parsed.data, previousBalance: existing.balance, newBalance: nextBalance, delta: balDelta },
          );

          return res.status(200).json({
            success: true,
            newBalance: nextBalance,
            newBonusBalance: nextBonus,
            phone_verified: Boolean(updatedRow.phone_verified),
            has_deposited: Boolean(updatedRow.has_deposited),
          });
        } else {
          const prof = ctx.localProfiles.find((p) => p.telegram_id === telegramId);
          if (!prof) return res.status(404).json({ error: "User not found." });
          if (parsed.data.account_status !== undefined) {
            prof.account_status = parsed.data.account_status;
          }
          if (parsed.data.phone_verified !== undefined) {
            prof.phone_verified = parsed.data.phone_verified;
          }
          if (parsed.data.mark_deposited !== undefined) {
            prof.has_deposited = parsed.data.mark_deposited;
          }

          const prevBal = prof.balance;
          let nextBalance = Number(prof.balance || 0);
          let balDelta = 0;
          if (parsed.data.balance_set !== undefined) {
            const targetBal = Math.max(0, Number(Number(parsed.data.balance_set).toFixed(2)));
            balDelta = Number((targetBal - nextBalance).toFixed(2));
            nextBalance = targetBal;
            prof.balance = nextBalance;
            if (balDelta > 0 && parsed.data.mark_deposited) {
              prof.has_deposited = true;
            }
          } else if (parsed.data.balance_adjustment !== undefined && parsed.data.balance_adjustment !== 0) {
            balDelta = Number(parsed.data.balance_adjustment);
            nextBalance = Math.max(0, Number((nextBalance + balDelta).toFixed(2)));
            prof.balance = nextBalance;
            if (balDelta > 0 && parsed.data.mark_deposited) {
              prof.has_deposited = true;
            }
          }

          const prevBon = prof.bonus_balance;
          let nextBonus = Number(prof.bonus_balance || 0);
          let bonusDelta = 0;
          if (parsed.data.bonus_set !== undefined) {
            const targetBon = Math.max(0, Number(Number(parsed.data.bonus_set).toFixed(2)));
            bonusDelta = Number((targetBon - nextBonus).toFixed(2));
            nextBonus = targetBon;
            prof.bonus_balance = nextBonus;
          } else if (parsed.data.bonus_adjustment !== undefined && parsed.data.bonus_adjustment !== 0) {
            bonusDelta = Number(parsed.data.bonus_adjustment);
            nextBonus = Math.max(0, Number((nextBonus + bonusDelta).toFixed(2)));
            prof.bonus_balance = nextBonus;
          }

          if (balDelta !== 0) {
            ctx.localTransactions.unshift({
              id: `tx-adm-${Date.now()}`,
              user_id: telegramId,
              amount: Math.abs(balDelta),
              type: balDelta > 0 ? "deposit" : "withdrawal",
              status: "completed",
              payment_provider: "Admin Adjustment",
              reconciled_by: req.adminUser!.email,
              reconciled_at: nowIso,
              reconciliation_note: adjNote,
              metadata: {
                reason: adjNote,
                adminAdjusted: true,
                internalOnly: true,
                previousBalance: prevBal,
                newBalance: nextBalance,
                delta: balDelta,
                adjustedBy: req.adminUser!.email,
              },
              created_at: nowIso,
            });
          }
          if (bonusDelta !== 0) {
            ctx.localTransactions.unshift({
              id: `tx-bon-${Date.now()}`,
              user_id: telegramId,
              amount: Math.abs(bonusDelta),
              type: "referral_bonus",
              status: "completed",
              payment_provider: "Admin Bonus",
              reconciled_by: req.adminUser!.email,
              reconciled_at: nowIso,
              reconciliation_note: adjNote,
              metadata: {
                reason: adjNote,
                adminAdjusted: true,
                internalOnly: true,
                previousBonusBalance: prevBon,
                newBonusBalance: nextBonus,
                delta: bonusDelta,
                adjustedBy: req.adminUser!.email,
              },
              created_at: nowIso,
            });
          }

          await recordAuditLog(
            req,
            req.adminUser!,
            "user.updated",
            "profile",
            String(telegramId),
            { ...parsed.data, previousBalance: prevBal, newBalance: nextBalance, delta: balDelta },
          );

          return res.status(200).json({
            success: true,
            newBalance: nextBalance,
            newBonusBalance: nextBonus,
            phone_verified: Boolean(prof.phone_verified),
            has_deposited: Boolean(prof.has_deposited),
          });
        }
      } catch (err) {
        console.error("Admin update user error:", err);
        return res.status(500).json({ error: "Failed to update user account." });
      }
    },
  );

  // Quick Verify / Unverify endpoint accessible to roles with users:write OR transactions:reconcile
  app.patch(
    "/api/admin/users/:telegramId/verification",
    requireAdmin(),
    async (req: AdminRequest, res: Response) => {
      const adminUser = req.adminUser!;
      const canVerify =
        adminUser.role === "super_admin" ||
        adminUser.permissions.includes("users:write") ||
        adminUser.permissions.includes("transactions:reconcile");
      if (!canVerify) {
        return res.status(403).json({
          error: 'Insufficient permissions: requires "users:write" or "transactions:reconcile".',
        });
      }

      const schema = z.object({
        verified: z.boolean(),
        note: z.string().max(300).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid verification payload." });
      }

      const telegramId = Number(req.params.telegramId);
      if (!Number.isInteger(telegramId) || telegramId <= 0) {
        return res.status(400).json({ error: "Invalid user ID." });
      }

      try {
        const nowIso = new Date().toISOString();
        const nextVerified = parsed.data.verified;

        if (ctx.supabase) {
          const { data: existing, error: fetchErr } = await ctx.supabase
            .from("profiles")
            .select("telegram_id, username, phone_verified, has_deposited")
            .eq("telegram_id", telegramId)
            .maybeSingle();

          if (fetchErr) throw fetchErr;
          if (!existing) return res.status(404).json({ error: "User not found." });

          const { data: updatedRow, error: updErr } = await ctx.supabase
            .from("profiles")
            .update({
              phone_verified: nextVerified,
              updated_at: nowIso,
            })
            .eq("telegram_id", telegramId)
            .select("telegram_id, phone_verified, has_deposited")
            .maybeSingle();

          if (updErr) throw updErr;
          if (!updatedRow) return res.status(404).json({ error: "User not found." });

          await recordAuditLog(
            req,
            adminUser,
            nextVerified ? "user.verified" : "user.unverified",
            "profile",
            String(telegramId),
            {
              username: existing.username,
              previousVerified: Boolean(existing.phone_verified),
              verified: nextVerified,
              note: parsed.data.note?.trim() || undefined,
            },
          );

          return res.status(200).json({
            success: true,
            telegram_id: Number(updatedRow.telegram_id),
            phone_verified: Boolean(updatedRow.phone_verified),
            has_deposited: Boolean(updatedRow.has_deposited),
          });
        } else {
          const prof = ctx.localProfiles.find((p) => p.telegram_id === telegramId);
          if (!prof) return res.status(404).json({ error: "User not found." });
          const prevVerified = Boolean(prof.phone_verified);
          prof.phone_verified = nextVerified;

          await recordAuditLog(
            req,
            adminUser,
            nextVerified ? "user.verified" : "user.unverified",
            "profile",
            String(telegramId),
            {
              username: prof.username,
              previousVerified: prevVerified,
              verified: nextVerified,
              note: parsed.data.note?.trim() || undefined,
            },
          );

          return res.status(200).json({
            success: true,
            telegram_id: prof.telegram_id,
            phone_verified: Boolean(prof.phone_verified),
            has_deposited: Boolean(prof.has_deposited),
          });
        }
      } catch (err) {
        console.error("Admin verify user error:", err);
        return res.status(500).json({ error: "Failed to update verification status." });
      }
    },
  );

  app.delete(
    "/api/admin/users/:telegramId",
    requireAdmin("users:write"),
    async (req: AdminRequest, res: Response) => {
      if (req.adminUser!.role !== "super_admin" && req.adminUser!.role !== "admin") {
        return res.status(403).json({ error: "Only admins can permanently delete player accounts." });
      }

      const telegramId = Number(req.params.telegramId);
      if (!Number.isInteger(telegramId) || telegramId <= 0) {
        return res.status(400).json({ error: "Invalid user ID." });
      }

      try {
        if (ctx.supabase) {
          const { data: existing, error: fetchErr } = await ctx.supabase
            .from("profiles")
            .select("telegram_id, username")
            .eq("telegram_id", telegramId)
            .maybeSingle();

          if (fetchErr) throw fetchErr;
          if (!existing) {
            return res.status(404).json({ error: "User not found." });
          }

          await ctx.supabase
            .from("profiles")
            .update({ referrer_id: null })
            .eq("referrer_id", telegramId);

          await ctx.supabase.from("payment_proofs").delete().eq("user_id", telegramId);
          await ctx.supabase.from("current_stakes").delete().eq("user_id", telegramId);
          await ctx.supabase.from("user_contacts").delete().eq("user_id", telegramId);
          await ctx.supabase.from("transactions").delete().eq("user_id", telegramId);
          await ctx.supabase.from("game_history").delete().eq("winner_id", telegramId);

          const { error: delProfErr } = await ctx.supabase
            .from("profiles")
            .delete()
            .eq("telegram_id", telegramId);
          if (delProfErr) throw delProfErr;

          await ctx.supabase.from("users").delete().eq("telegram_id", telegramId);
        } else {
          const idx = ctx.localProfiles.findIndex((p) => p.telegram_id === telegramId);
          if (idx === -1) return res.status(404).json({ error: "User not found." });
          ctx.localProfiles.splice(idx, 1);

          for (let i = ctx.localTransactions.length - 1; i >= 0; i--) {
            if (Number(ctx.localTransactions[i].user_id) === telegramId) {
              ctx.localTransactions.splice(i, 1);
            }
          }
          for (let i = ctx.localPaymentProofs.length - 1; i >= 0; i--) {
            if (Number(ctx.localPaymentProofs[i].user_id) === telegramId) {
              ctx.localPaymentProofs.splice(i, 1);
            }
          }
        }

        await recordAuditLog(
          req,
          req.adminUser!,
          "user.deleted",
          "profile",
          String(telegramId),
          { deletedBy: req.adminUser!.email },
        );

        return res.status(200).json({ success: true });
      } catch (err) {
        console.error("Admin delete user error:", err);
        return res.status(500).json({ error: "Failed to delete user account." });
      }
    },
  );

  // 3. GAMES
  app.get(
    "/api/admin/games",
    requireAdmin("games:read"),
    async (req: AdminRequest, res: Response) => {
      try {
        const modeFilter = String(req.query.mode || "all");
        const search = String(req.query.search || "").trim().toLowerCase();
        const lobby = ctx.getLobbySnapshot();
        const allGames = await loadCompletedGames();
        const users = await loadUsers();
        const totalHouseFee = allGames.reduce((acc, g) => acc + (g.house_fee || 0), 0);
        const totalUserBalance = users.reduce((acc, u) => acc + (u.balance || 0) + (u.bonus_balance || 0), 0);
        const allUsersBalances = users.map((u) => ({
          telegram_id: u.telegram_id,
          username: u.username,
          balance: u.balance,
          bonus_balance: u.bonus_balance,
        }));

        const stakeMap = new Map<number, { gamesCount: number; totalHouseFee: number; totalPool: number }>();
        for (const g of allGames) {
          const estimatedStake = Math.round((g.prize_amount + g.house_fee) / Math.max(1, g.player_count)) || 50;
          const roundedStake = Math.round(estimatedStake / 10) * 10 || 50;
          const entry = stakeMap.get(roundedStake) || { gamesCount: 0, totalHouseFee: 0, totalPool: 0 };
          entry.gamesCount += 1;
          entry.totalHouseFee += g.house_fee;
          entry.totalPool += (g.prize_amount + g.house_fee);
          stakeMap.set(roundedStake, entry);
        }
        const stakeBreakdown = Array.from(stakeMap.entries()).map(([stakeAmount, val]) => ({
          stakeAmount,
          gamesCount: val.gamesCount,
          totalHouseFee: val.totalHouseFee,
          totalPool: val.totalPool,
        })).sort((a, b) => a.stakeAmount - b.stakeAmount);

        let games = allGames;
        if (modeFilter !== "all") {
          games = games.filter((g) => g.mode === modeFilter);
        }
        if (search) {
          games = games.filter(
            (g) =>
              (g.winner_username || "").toLowerCase().includes(search) ||
              String(g.winner_id).includes(search) ||
              String(g.card_id).includes(search) ||
              g.id.toLowerCase().includes(search),
          );
        }

        const paged = paginate(games, req.query.page, req.query.pageSize);
        return res.status(200).json({
          dataMode,
          lobby: {
            roundNumber: lobby.roundNumber,
            secondsRemaining: lobby.secondsRemaining,
            playersQueued: lobby.playersQueued,
            cardsStaked: lobby.cardsStaked,
            countdownEnd: lobby.countdownEnd,
          },
          activeRounds: lobby.activeRounds,
          completedGames: { dataMode, ...paged },
          totalHouseFee,
          totalUserBalance,
          allUsersBalances,
          stakeBreakdown,
        });
      } catch (err) {
        console.error("Admin games error:", err);
        return res.status(500).json({ error: "Failed to load games data." });
      }
    },
  );

  app.post(
    "/api/admin/games/reset-stakes",
    requireAdmin("games:write"),
    async (req: AdminRequest, res: Response) => {
      try {
        await ctx.clearLobbyStakes();
        await recordAuditLog(
          req,
          req.adminUser!,
          "games.lobby_stakes_reset",
          "lobby",
          String(ctx.getLobbySnapshot().roundNumber),
          { reason: "Manual administrator lobby reset" },
        );
        return res.status(200).json({ success: true });
      } catch (err) {
        console.error("Admin reset stakes error:", err);
        return res.status(500).json({ error: "Failed to clear lobby stakes." });
      }
    },
  );



  // 5. TRANSACTIONS & PAYMENT PROOFS RECONCILIATION
  app.get(
    "/api/admin/transactions",
    requireAdmin("transactions:read"),
    async (req: AdminRequest, res: Response) => {
      try {
        const typeFilter = String(req.query.type || "all");
        const statusFilter = String(req.query.status || "all");
        const search = String(req.query.search || "").trim().toLowerCase();

        const [allTxs, paymentProofs] = await Promise.all([
          loadTransactions(),
          loadPaymentProofs(),
        ]);

        const totalVolume = allTxs
          .filter((t) => t.status === "completed")
          .reduce((sum, t) => sum + t.amount, 0);
        const pendingItems = allTxs.filter((t) => t.status === "pending");
        const confirmedCount = allTxs.filter((t) => t.status === "completed").length;
        const failedCount = allTxs.filter((t) => t.status === "failed").length;

        let filtered = allTxs;
        if (typeFilter !== "all") {
          filtered = filtered.filter((t) => {
            if (typeFilter === "withdrawal") {
              return t.type === "withdrawal" || t.type === "withdraw";
            }
            return t.type === typeFilter;
          });
        }
        if (statusFilter !== "all") {
          filtered = filtered.filter((t) => t.status === statusFilter);
        }
        if (search) {
          filtered = filtered.filter(
            (t) =>
              t.id.toLowerCase().includes(search) ||
              String(t.user_id).includes(search) ||
              (t.username || "").toLowerCase().includes(search) ||
              (t.external_ref || "").toLowerCase().includes(search),
          );
        }

        const pendingApprovals = pendingItems.filter(
          (t) =>
            t.type === "deposit" ||
            t.type === "withdrawal" ||
            t.type === "withdraw",
        );
        const pendingDepositsCount = pendingApprovals.filter(
          (t) => t.type === "deposit",
        ).length;
        const pendingWithdrawalsCount = pendingApprovals.filter(
          (t) => t.type === "withdrawal" || t.type === "withdraw",
        ).length;

        const paged = paginate(filtered, req.query.page, req.query.pageSize);
        return res.status(200).json({
          dataMode,
          summary: {
            totalVolume,
            pendingCount: pendingItems.length,
            pendingAmount: pendingItems.reduce((sum, t) => sum + t.amount, 0),
            pendingDepositsCount,
            pendingWithdrawalsCount,
            confirmedCount,
            failedCount,
          },
          transactions: { dataMode, ...paged },
          pendingApprovals,
          paymentProofs,
        });
      } catch (err) {
        console.error("Admin transactions error:", err);
        return res.status(500).json({ error: "Failed to load transactions." });
      }
    },
  );

  app.patch(
    "/api/admin/transactions/:id/reconcile",
    requireAdmin("transactions:reconcile"),
    async (req: AdminRequest, res: Response) => {
      const schema = z.object({
        status: z.enum(["completed", "failed", "pending"]),
        note: z.string().max(300).optional(),
        creditUserOnConfirm: z.boolean().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid reconciliation payload." });
      }

      const txId = String(req.params.id);
      const nowIso = new Date().toISOString();
      let updatedBalance: number | undefined;
      let balanceDelta = 0;
      let targetUserId = 0;
      let targetUsername: string | undefined;
      let resolvedStatus: "completed" | "failed" | "pending" = parsed.data.status;

      try {
        if (ctx.supabase) {
          const { data: txRow, error: txFetchErr } = await ctx.supabase
            .from("transactions")
            .select("*")
            .eq("id", txId)
            .maybeSingle();

          if (txFetchErr) throw txFetchErr;
          if (!txRow) return res.status(404).json({ error: "Transaction not found." });

          const txType = String(txRow.type);
          const prevStatus = String(txRow.status || "pending");
          const nextStatus = parsed.data.status;
          const txAmount = Number(txRow.amount || 0);
          const meta = (txRow.metadata || {}) as Record<string, unknown>;

          const wasPendingDeposit =
            txType === "deposit" &&
            prevStatus !== "completed" &&
            nextStatus === "completed";

          const isWithdrawal = txType === "withdrawal" || txType === "withdraw";
          const isWithdrawalRefund =
            isWithdrawal && prevStatus !== "failed" && nextStatus === "failed";
          const isWithdrawalRededuct =
            isWithdrawal && prevStatus === "failed" && nextStatus !== "failed";

          const isTransfer = txType === "transfer";
          const transferFee = Number(
            meta.fee ?? Number((txAmount * APP_CONFIG.WALLET.TRANSFER_FEE_PERCENT).toFixed(2)),
          );
          const totalTransferDeduction = Number(
            meta.totalDeduction ?? Number((txAmount + transferFee).toFixed(2)),
          );

          if (isTransfer) {
            if (prevStatus === "completed" && nextStatus === "pending") {
              return res.status(400).json({
                error: "Cannot revert an already completed transfer back to pending.",
              });
            }

            let targetRecipientId = Number(meta.recipientId || meta.recipient_id || 0);
            let recipientBalance = 0;

            if (nextStatus === "completed" || (prevStatus === "completed" && nextStatus === "failed")) {
              if (targetRecipientId > 0) {
                const { data: recProf } = await ctx.supabase
                  .from("profiles")
                  .select("telegram_id, balance")
                  .eq("telegram_id", targetRecipientId)
                  .maybeSingle();
                if (!recProf) {
                  return res.status(404).json({ error: "Transfer recipient profile not found." });
                }
                recipientBalance = Number(recProf.balance || 0);
              } else if (typeof meta.recipientUsername === "string" && meta.recipientUsername.trim()) {
                const { data: recProf } = await ctx.supabase
                  .from("profiles")
                  .select("telegram_id, balance")
                  .ilike("username", meta.recipientUsername.trim())
                  .limit(1)
                  .maybeSingle();
                if (!recProf) {
                  return res.status(404).json({ error: "Transfer recipient profile not found." });
                }
                targetRecipientId = Number(recProf.telegram_id);
                recipientBalance = Number(recProf.balance || 0);
              } else {
                return res.status(404).json({ error: "Transfer recipient metadata missing." });
              }
            }

            // If approving a previously failed (refunded) transfer, re-hold funds from sender
            if (prevStatus === "failed" && nextStatus !== "failed") {
              const { data: senderProf } = await ctx.supabase
                .from("profiles")
                .select("balance")
                .eq("telegram_id", txRow.user_id)
                .maybeSingle();
              if (!senderProf || Number(senderProf.balance || 0) < totalTransferDeduction) {
                return res.status(400).json({
                  error: "Sender balance is insufficient to re-activate this transfer.",
                });
              }
              await ctx.supabase
                .from("profiles")
                .update({
                  balance: Number((Number(senderProf.balance) - totalTransferDeduction).toFixed(2)),
                  updated_at: nowIso,
                })
                .eq("telegram_id", txRow.user_id);
            }

            // If rejecting a completed transfer, ensure recipient has funds before reversing
            if (prevStatus === "completed" && nextStatus === "failed") {
              if (recipientBalance < txAmount) {
                return res.status(400).json({
                  error: "Recipient balance is insufficient to reverse a completed transfer.",
                });
              }
              await ctx.supabase
                .from("profiles")
                .update({
                  balance: Number((recipientBalance - txAmount).toFixed(2)),
                  updated_at: nowIso,
                })
                .eq("telegram_id", targetRecipientId);
            }

            // Approve transfer -> credit recipient
            if (prevStatus !== "completed" && nextStatus === "completed") {
              await ctx.supabase
                .from("profiles")
                .update({
                  balance: Number((recipientBalance + txAmount).toFixed(2)),
                  updated_at: nowIso,
                })
                .eq("telegram_id", targetRecipientId);
            }

            // Reject transfer -> refund held amount + fee to sender
            if (prevStatus !== "failed" && nextStatus === "failed") {
              const { data: senderProf } = await ctx.supabase
                .from("profiles")
                .select("balance")
                .eq("telegram_id", txRow.user_id)
                .maybeSingle();
              if (senderProf) {
                await ctx.supabase
                  .from("profiles")
                  .update({
                    balance: Number((Number(senderProf.balance || 0) + totalTransferDeduction).toFixed(2)),
                    updated_at: nowIso,
                  })
                  .eq("telegram_id", txRow.user_id);
              }
            }
          }

          targetUserId = Number(txRow.user_id || 0);
          resolvedStatus = nextStatus;

          if (isWithdrawalRededuct) {
            const { data: prof } = await ctx.supabase
              .from("profiles")
              .select("balance, username")
              .eq("telegram_id", txRow.user_id)
              .maybeSingle();
            if (!prof || Number(prof.balance || 0) < txAmount) {
              return res.status(400).json({
                error: "Player balance is insufficient to re-activate this withdrawal.",
              });
            }
            const nextBal = Number((Number(prof.balance) - txAmount).toFixed(2));
            await ctx.supabase
              .from("profiles")
              .update({
                balance: nextBal,
                updated_at: nowIso,
              })
              .eq("telegram_id", txRow.user_id);
            updatedBalance = nextBal;
            balanceDelta = -txAmount;
            targetUsername = prof.username || undefined;
          }

          const { error: updErr } = await ctx.supabase
            .from("transactions")
            .update({
              status: nextStatus,
              reconciled_by: req.adminUser!.email,
              reconciled_at: nowIso,
              reconciliation_note: parsed.data.note || null,
            })
            .eq("id", txId);
          if (updErr) throw updErr;

          if (wasPendingDeposit && parsed.data.creditUserOnConfirm !== false) {
            const { data: prof } = await ctx.supabase
              .from("profiles")
              .select("balance, username")
              .eq("telegram_id", txRow.user_id)
              .maybeSingle();
            if (prof) {
              const nextBal = Number((Number(prof.balance || 0) + txAmount).toFixed(2));
              await ctx.supabase
                .from("profiles")
                .update({
                  balance: nextBal,
                  has_deposited: true,
                  updated_at: nowIso,
                })
                .eq("telegram_id", txRow.user_id);
              updatedBalance = nextBal;
              balanceDelta = txAmount;
              targetUsername = prof.username || undefined;
            }
          }

          if (isWithdrawalRefund) {
            const { data: prof } = await ctx.supabase
              .from("profiles")
              .select("balance, username")
              .eq("telegram_id", txRow.user_id)
              .maybeSingle();
            if (prof) {
              const nextBal = Number((Number(prof.balance || 0) + txAmount).toFixed(2));
              await ctx.supabase
                .from("profiles")
                .update({
                  balance: nextBal,
                  updated_at: nowIso,
                })
                .eq("telegram_id", txRow.user_id);
              updatedBalance = nextBal;
              balanceDelta = txAmount;
              targetUsername = prof.username || undefined;
            }
          }

          if (updatedBalance === undefined && targetUserId > 0) {
            const { data: prof } = await ctx.supabase
              .from("profiles")
              .select("balance, username")
              .eq("telegram_id", targetUserId)
              .maybeSingle();
            if (prof) {
              updatedBalance = Number(prof.balance || 0);
              targetUsername = prof.username || undefined;
            }
          }

          // Cross-sync matching payment proof if external_ref matches
          const ref = (txRow.external_ref as string) || (meta.refId as string) || "";
          if (txType === "deposit" && ref && (nextStatus === "completed" || nextStatus === "failed")) {
            await ctx.supabase
              .from("payment_proofs")
              .update({
                status: nextStatus === "completed" ? "approved" : "rejected",
                reviewed_by: req.adminUser!.email,
                reviewed_at: nowIso,
              })
              .eq("user_id", txRow.user_id)
              .eq("ref_id", ref)
              .eq("status", "pending");
          }
        } else {
          const tx = ctx.localTransactions.find((t) => String(t.id) === txId);
          if (!tx) return res.status(404).json({ error: "Transaction not found." });

          const txType = String(tx.type);
          const prevStatus = String(tx.status || "pending");
          const nextStatus = parsed.data.status;
          const txAmount = Number(tx.amount || 0);
          const meta = (tx.metadata || {}) as Record<string, unknown>;

          const wasPendingDeposit =
            txType === "deposit" &&
            prevStatus !== "completed" &&
            nextStatus === "completed";
          const isWithdrawal = txType === "withdrawal" || txType === "withdraw";
          const isWithdrawalRefund =
            isWithdrawal && prevStatus !== "failed" && nextStatus === "failed";
          const isWithdrawalRededuct =
            isWithdrawal && prevStatus === "failed" && nextStatus !== "failed";

          const isTransfer = txType === "transfer";
          const transferFee = Number(
            meta.fee ?? Number((txAmount * APP_CONFIG.WALLET.TRANSFER_FEE_PERCENT).toFixed(2)),
          );
          const totalTransferDeduction = Number(
            meta.totalDeduction ?? Number((txAmount + transferFee).toFixed(2)),
          );

          if (isTransfer) {
            if (prevStatus === "completed" && nextStatus === "pending") {
              return res.status(400).json({
                error: "Cannot revert an already completed transfer back to pending.",
              });
            }

            const targetRecipientId = Number(meta.recipientId || meta.recipient_id || 0);
            const targetRecipientName = String(
              meta.recipientUsername || tx.recipient_username || "",
            ).trim().toLowerCase();

            const recProf =
              targetRecipientId > 0
                ? ctx.localProfiles.find((p) => p.telegram_id === targetRecipientId)
                : ctx.localProfiles.find((p) => p.username.toLowerCase() === targetRecipientName);

            if ((nextStatus === "completed" || (prevStatus === "completed" && nextStatus === "failed")) && !recProf) {
              return res.status(404).json({ error: "Transfer recipient profile not found." });
            }

            const senderProf = ctx.localProfiles.find(
              (p) => p.telegram_id === Number(tx.user_id),
            );

            if (prevStatus === "failed" && nextStatus !== "failed") {
              if (!senderProf || senderProf.balance < totalTransferDeduction) {
                return res.status(400).json({
                  error: "Sender balance is insufficient to re-activate this transfer.",
                });
              }
              senderProf.balance = Number((senderProf.balance - totalTransferDeduction).toFixed(2));
            }

            if (prevStatus === "completed" && nextStatus === "failed" && recProf) {
              if (recProf.balance < txAmount) {
                return res.status(400).json({
                  error: "Recipient balance is insufficient to reverse a completed transfer.",
                });
              }
              recProf.balance = Number((recProf.balance - txAmount).toFixed(2));
            }

            if (prevStatus !== "completed" && nextStatus === "completed" && recProf) {
              recProf.balance = Number((recProf.balance + txAmount).toFixed(2));
            }

            if (prevStatus !== "failed" && nextStatus === "failed" && senderProf) {
              senderProf.balance = Number((senderProf.balance + totalTransferDeduction).toFixed(2));
            }
          }

          targetUserId = Number(tx.user_id || 0);
          resolvedStatus = nextStatus;

          if (isWithdrawalRededuct) {
            const prof = ctx.localProfiles.find((p) => p.telegram_id === Number(tx.user_id));
            if (!prof || prof.balance < txAmount) {
              return res.status(400).json({
                error: "Player balance is insufficient to re-activate this withdrawal.",
              });
            }
            prof.balance = Number((prof.balance - txAmount).toFixed(2));
            updatedBalance = prof.balance;
            balanceDelta = -txAmount;
            targetUsername = prof.username;
          }

          tx.status = nextStatus;
          tx.reconciled_by = req.adminUser!.email;
          tx.reconciled_at = nowIso;
          tx.reconciliation_note = parsed.data.note || "";

          if (wasPendingDeposit && parsed.data.creditUserOnConfirm !== false) {
            const prof = ctx.localProfiles.find(
              (p) => p.telegram_id === Number(tx.user_id),
            );
            if (prof) {
              prof.balance = Number((prof.balance + txAmount).toFixed(2));
              prof.has_deposited = true;
              updatedBalance = prof.balance;
              balanceDelta = txAmount;
              targetUsername = prof.username;
            }
          }

          if (isWithdrawalRefund) {
            const prof = ctx.localProfiles.find(
              (p) => p.telegram_id === Number(tx.user_id),
            );
            if (prof) {
              prof.balance = Number((prof.balance + txAmount).toFixed(2));
              updatedBalance = prof.balance;
              balanceDelta = txAmount;
              targetUsername = prof.username;
            }
          }

          if (updatedBalance === undefined && targetUserId > 0) {
            const prof = ctx.localProfiles.find((p) => p.telegram_id === targetUserId);
            if (prof) {
              updatedBalance = prof.balance;
              targetUsername = prof.username;
            }
          }

          const ref = (tx.external_ref as string) || (meta.refId as string) || "";
          if (txType === "deposit" && ref && (nextStatus === "completed" || nextStatus === "failed")) {
            ctx.localPaymentProofs.forEach((p) => {
              if (
                Number(p.user_id) === Number(tx.user_id) &&
                p.ref_id === ref &&
                p.status === "pending"
              ) {
                p.status = nextStatus === "completed" ? "approved" : "rejected";
                p.reviewed_by = req.adminUser!.email;
                p.reviewed_at = nowIso;
              }
            });
          }
        }

        await recordAuditLog(
          req,
          req.adminUser!,
          "transaction.reconciled",
          "transaction",
          txId,
          { ...parsed.data, userId: targetUserId, updatedBalance, balanceDelta },
        );

        return res.status(200).json({
          success: true,
          status: resolvedStatus,
          userId: targetUserId || undefined,
          username: targetUsername,
          updatedBalance,
          balanceDelta,
        });
      } catch (err) {
        console.error("Admin reconcile transaction error:", err);
        return res.status(500).json({ error: "Failed to reconcile transaction." });
      }
    },
  );

  // Clear and Select History (Batch delete / selective or full reset)
  app.post(
    "/api/admin/history/clear",
    requireAdmin("transactions:reconcile"),
    async (req: AdminRequest, res: Response) => {
      const schema = z.object({
        userId: z.number().int().positive().optional(),
        types: z.array(z.string()).optional(),
        clearAllTransactions: z.boolean().optional(),
        clearGameHistory: z.boolean().optional(),
        clearPaymentProofs: z.boolean().optional(),
        transactionIds: z.array(z.string()).optional(),
      });

      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid clear history payload." });
      }

      const {
        userId,
        types,
        clearAllTransactions,
        clearGameHistory,
        clearPaymentProofs,
        transactionIds,
      } = parsed.data;

      let clearedTxCount = 0;
      let clearedGameCount = 0;
      let clearedProofCount = 0;

      try {
        let resolvedUserId = userId;
        if (userId) {
          if (ctx.supabase) {
            const { data: matchedProf } = await ctx.supabase
              .from("profiles")
              .select("telegram_id")
              .or(`telegram_id.eq.${userId},referral_id.eq.${userId}`)
              .maybeSingle();
            if (matchedProf?.telegram_id) {
              resolvedUserId = Number(matchedProf.telegram_id);
            }
          } else {
            const matchedLocal = ctx.localProfiles.find(
              (p) => p.telegram_id === userId || String(p.referral_id) === String(userId),
            );
            if (matchedLocal) {
              resolvedUserId = matchedLocal.telegram_id;
            }
          }
        }

        if (ctx.supabase) {
          // 1. Transactions
          if (Array.isArray(transactionIds) && transactionIds.length > 0) {
            const { error: txErr, count } = await ctx.supabase
              .from("transactions")
              .delete({ count: "exact" })
              .in("id", transactionIds);
            if (txErr) throw txErr;
            clearedTxCount = count ?? transactionIds.length;
          } else if (clearAllTransactions || (Array.isArray(types) && types.length > 0)) {
            let query = ctx.supabase.from("transactions").delete({ count: "exact" });
            if (resolvedUserId) {
              query = query.eq("user_id", resolvedUserId);
            } else {
              query = query.neq("id", "00000000-0000-0000-0000-000000000000");
            }
            if (!clearAllTransactions && Array.isArray(types) && types.length > 0) {
              const expandedTypes = new Set(types);
              if (expandedTypes.has("withdrawal")) expandedTypes.add("withdraw");
              if (expandedTypes.has("withdraw")) expandedTypes.add("withdrawal");
              query = query.in("type", Array.from(expandedTypes));
            }
            const { error: txErr, count } = await query;
            if (txErr) throw txErr;
            clearedTxCount = count ?? 0;
          }

          // 2. Game History
          if (clearGameHistory) {
            let gameQuery = ctx.supabase.from("game_history").delete({ count: "exact" });
            if (resolvedUserId) {
              gameQuery = gameQuery.eq("winner_id", resolvedUserId);
            } else {
              gameQuery = gameQuery.neq("id", "00000000-0000-0000-0000-000000000000");
            }
            const { error: gErr, count } = await gameQuery;
            if (gErr) throw gErr;
            clearedGameCount = count ?? 0;
          }

          // 3. Payment Proofs
          if (clearPaymentProofs) {
            let proofQuery = ctx.supabase.from("payment_proofs").delete({ count: "exact" });
            if (resolvedUserId) {
              proofQuery = proofQuery.eq("user_id", resolvedUserId);
            } else {
              proofQuery = proofQuery.neq("id", "00000000-0000-0000-0000-000000000000");
            }
            const { error: pErr, count } = await proofQuery;
            if (pErr) throw pErr;
            clearedProofCount = count ?? 0;
          }
        } else {
          // Local storage cleanup
          // 1. Transactions
          if (Array.isArray(transactionIds) && transactionIds.length > 0) {
            const idSet = new Set(transactionIds);
            const initialLen = ctx.localTransactions.length;
            for (let i = ctx.localTransactions.length - 1; i >= 0; i--) {
              if (idSet.has(String(ctx.localTransactions[i].id))) {
                ctx.localTransactions.splice(i, 1);
              }
            }
            clearedTxCount = initialLen - ctx.localTransactions.length;
          } else if (clearAllTransactions || (Array.isArray(types) && types.length > 0)) {
            const expandedTypes = types ? new Set(types) : null;
            if (expandedTypes?.has("withdrawal")) expandedTypes.add("withdraw");
            if (expandedTypes?.has("withdraw")) expandedTypes.add("withdrawal");

            const initialLen = ctx.localTransactions.length;
            for (let i = ctx.localTransactions.length - 1; i >= 0; i--) {
              const tx = ctx.localTransactions[i];
              const matchesUser = !resolvedUserId || Number(tx.user_id) === resolvedUserId;
              const matchesType = clearAllTransactions || (expandedTypes && expandedTypes.has(String(tx.type)));
              if (matchesUser && matchesType) {
                ctx.localTransactions.splice(i, 1);
              }
            }
            clearedTxCount = initialLen - ctx.localTransactions.length;
          }

          // 2. Game History
          if (clearGameHistory) {
            const initialLen = ctx.localGames.length;
            for (let i = ctx.localGames.length - 1; i >= 0; i--) {
              if (!resolvedUserId || ctx.localGames[i].winner_id === resolvedUserId) {
                ctx.localGames.splice(i, 1);
              }
            }
            clearedGameCount = initialLen - ctx.localGames.length;
          }

          // 3. Payment Proofs
          if (clearPaymentProofs) {
            const initialLen = ctx.localPaymentProofs.length;
            for (let i = ctx.localPaymentProofs.length - 1; i >= 0; i--) {
              if (!resolvedUserId || Number(ctx.localPaymentProofs[i].user_id) === resolvedUserId) {
                ctx.localPaymentProofs.splice(i, 1);
              }
            }
            clearedProofCount = initialLen - ctx.localPaymentProofs.length;
          }
        }

        await recordAuditLog(
          req,
          req.adminUser!,
          "history.cleared",
          "history",
          userId ? String(userId) : "all",
          {
            userId,
            types,
            clearAllTransactions,
            clearGameHistory,
            clearPaymentProofs,
            transactionIdsCount: transactionIds?.length,
            clearedTxCount,
            clearedGameCount,
            clearedProofCount,
            clearedBy: req.adminUser!.email,
          },
        );

        return res.status(200).json({
          success: true,
          message: "History cleared successfully.",
          clearedTxCount,
          clearedGameCount,
          clearedProofCount,
          totalCleared: clearedTxCount + clearedGameCount + clearedProofCount,
        });
      } catch (err) {
        console.error("Admin clear history error:", err);
        return res.status(500).json({ error: "Failed to clear history." });
      }
    },
  );

  app.patch(
    "/api/admin/payment-proofs/:id",
    requireAdmin("transactions:reconcile"),
    async (req: AdminRequest, res: Response) => {
      const schema = z.object({
        status: z.enum(["approved", "rejected"]),
        amount: z.number().min(0).max(1000000).optional(),
        note: z.string().max(300).optional(),
        creditUser: z.boolean().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid payment proof status." });
      }

      const proofId = String(req.params.id);
      const nowIso = new Date().toISOString();

      try {
        let creditedAmount = 0;
        let updatedBalance: number | undefined;

        if (ctx.supabase) {
          const { data: proofRow, error: proofFetchErr } = await ctx.supabase
            .from("payment_proofs")
            .select("*")
            .eq("id", proofId)
            .maybeSingle();

          if (proofFetchErr) throw proofFetchErr;
          if (!proofRow) return res.status(404).json({ error: "Payment proof not found." });

          const alreadyApproved = proofRow.status === "approved";
          const effectiveAmount =
            typeof parsed.data.amount === "number" && parsed.data.amount > 0
              ? Number(parsed.data.amount)
              : Number(proofRow.amount || 0);

          const proofUpdate: Record<string, unknown> = {
            status: parsed.data.status,
            reviewed_by: req.adminUser!.email,
            reviewed_at: nowIso,
          };
          if (typeof parsed.data.amount === "number" && parsed.data.amount >= 0) {
            proofUpdate.amount = effectiveAmount;
          }
          if (parsed.data.note?.trim()) {
            proofUpdate.notes = proofRow.notes
              ? `${proofRow.notes} | Admin: ${parsed.data.note.trim()}`
              : `Admin: ${parsed.data.note.trim()}`;
          }

          const { error } = await ctx.supabase
            .from("payment_proofs")
            .update(proofUpdate)
            .eq("id", proofId);
          if (error) throw error;

          const proofUserId = Number(proofRow.user_id || 0);
          if (proofUserId > 0) {
            // Check if a matching deposit transaction exists by external_ref
            const { data: matchingTxs } = await ctx.supabase
              .from("transactions")
              .select("*")
              .eq("user_id", proofUserId)
              .eq("type", "deposit")
              .order("created_at", { ascending: false })
              .limit(20);

            const matchingTx = (matchingTxs || []).find((t) => {
              const meta = (t.metadata || {}) as Record<string, unknown>;
              const txRef = String(t.external_ref || meta.refId || "").trim().toLowerCase();
              return txRef && txRef === String(proofRow.ref_id || "").trim().toLowerCase();
            });

            if (parsed.data.status === "approved" && !alreadyApproved) {
              const amountToCredit = effectiveAmount || Number(matchingTx?.amount || 0);

              if (matchingTx) {
                if (matchingTx.status !== "completed") {
                  await ctx.supabase
                    .from("transactions")
                    .update({
                      status: "completed",
                      amount: amountToCredit > 0 ? amountToCredit : matchingTx.amount,
                      reconciled_by: req.adminUser!.email,
                      reconciled_at: nowIso,
                      reconciliation_note:
                        parsed.data.note?.trim() || "Approved via payment proof verification",
                    })
                    .eq("id", matchingTx.id);
                }
              } else if (amountToCredit > 0 && parsed.data.creditUser !== false) {
                await ctx.supabase.from("transactions").insert([
                  {
                    user_id: proofUserId,
                    amount: amountToCredit,
                    type: "deposit",
                    status: "completed",
                    payment_provider: proofRow.provider || "Telebirr",
                    external_ref: proofRow.ref_id,
                    reconciled_by: req.adminUser!.email,
                    reconciled_at: nowIso,
                    reconciliation_note:
                      parsed.data.note?.trim() || "Approved via payment proof verification",
                    metadata: {
                      provider: proofRow.provider || "Telebirr",
                      refId: proofRow.ref_id,
                      proofId,
                    },
                  },
                ]);
              }

              if (
                amountToCredit > 0 &&
                parsed.data.creditUser !== false &&
                (!matchingTx || matchingTx.status !== "completed")
              ) {
                const { data: prof } = await ctx.supabase
                  .from("profiles")
                  .select("balance")
                  .eq("telegram_id", proofUserId)
                  .maybeSingle();
                if (prof) {
                  const nextBal = Number((Number(prof.balance || 0) + amountToCredit).toFixed(2));
                  await ctx.supabase
                    .from("profiles")
                    .update({
                      balance: nextBal,
                      has_deposited: true,
                      updated_at: nowIso,
                    })
                    .eq("telegram_id", proofUserId);
                  creditedAmount = amountToCredit;
                  updatedBalance = nextBal;
                }
              }
            } else if (parsed.data.status === "rejected" && matchingTx && matchingTx.status === "pending") {
              await ctx.supabase
                .from("transactions")
                .update({
                  status: "failed",
                  reconciled_by: req.adminUser!.email,
                  reconciled_at: nowIso,
                  reconciliation_note:
                    parsed.data.note?.trim() || "Payment proof rejected by admin",
                })
                .eq("id", matchingTx.id);
            }
          }
        } else {
          const proof = ctx.localPaymentProofs.find((p) => p.id === proofId);
          if (!proof) return res.status(404).json({ error: "Payment proof not found." });

          const alreadyApproved = proof.status === "approved";
          const effectiveAmount =
            typeof parsed.data.amount === "number" && parsed.data.amount > 0
              ? Number(parsed.data.amount)
              : Number(proof.amount || 0);

          proof.status = parsed.data.status;
          proof.reviewed_by = req.adminUser!.email;
          proof.reviewed_at = nowIso;
          if (typeof parsed.data.amount === "number" && parsed.data.amount >= 0) {
            proof.amount = effectiveAmount;
          }
          if (parsed.data.note?.trim()) {
            proof.notes = proof.notes
              ? `${proof.notes} | Admin: ${parsed.data.note.trim()}`
              : `Admin: ${parsed.data.note.trim()}`;
          }

          const proofUserId = Number(proof.user_id || 0);
          if (proofUserId > 0) {
            const matchingTx = ctx.localTransactions.find((t) => {
              if (Number(t.user_id) !== proofUserId || String(t.type) !== "deposit") return false;
              const meta = (t.metadata || {}) as Record<string, unknown>;
              const txRef = String(t.external_ref || meta.refId || "").trim().toLowerCase();
              return txRef && txRef === String(proof.ref_id || "").trim().toLowerCase();
            });

            if (parsed.data.status === "approved" && !alreadyApproved) {
              const amountToCredit = effectiveAmount || Number(matchingTx?.amount || 0);
              const alreadyCompletedTx = matchingTx?.status === "completed";

              if (matchingTx && !alreadyCompletedTx) {
                matchingTx.status = "completed";
                if (amountToCredit > 0) matchingTx.amount = amountToCredit;
                matchingTx.reconciled_by = req.adminUser!.email;
                matchingTx.reconciled_at = nowIso;
                matchingTx.reconciliation_note =
                  parsed.data.note?.trim() || "Approved via payment proof verification";
              } else if (!matchingTx && amountToCredit > 0 && parsed.data.creditUser !== false) {
                ctx.localTransactions.unshift({
                  id: `tx-proof-${Date.now()}`,
                  user_id: proofUserId,
                  amount: amountToCredit,
                  type: "deposit",
                  status: "completed",
                  payment_provider: proof.provider || "Telebirr",
                  external_ref: proof.ref_id,
                  reconciled_by: req.adminUser!.email,
                  reconciled_at: nowIso,
                  reconciliation_note:
                    parsed.data.note?.trim() || "Approved via payment proof verification",
                  metadata: { provider: proof.provider || "Telebirr", refId: proof.ref_id, proofId },
                  created_at: nowIso,
                });
              }

              if (amountToCredit > 0 && parsed.data.creditUser !== false && !alreadyCompletedTx) {
                const prof = ctx.localProfiles.find((p) => p.telegram_id === proofUserId);
                if (prof) {
                  prof.balance = Number((prof.balance + amountToCredit).toFixed(2));
                  prof.has_deposited = true;
                  creditedAmount = amountToCredit;
                  updatedBalance = prof.balance;
                }
              }
            } else if (parsed.data.status === "rejected" && matchingTx && matchingTx.status === "pending") {
              matchingTx.status = "failed";
              matchingTx.reconciled_by = req.adminUser!.email;
              matchingTx.reconciled_at = nowIso;
              matchingTx.reconciliation_note =
                parsed.data.note?.trim() || "Payment proof rejected by admin";
            }
          }
        }

        await recordAuditLog(
          req,
          req.adminUser!,
          `payment_proof.${parsed.data.status}`,
          "payment_proof",
          proofId,
          { ...parsed.data, creditedAmount, updatedBalance },
        );

        return res.status(200).json({ success: true, creditedAmount, updatedBalance });
      } catch (err) {
        console.error("Admin review payment proof error:", err);
        return res.status(500).json({ error: "Failed to update payment proof." });
      }
    },
  );

  // 6. REPORTS
  app.get(
    "/api/admin/reports",
    requireAdmin("reports:export"),
    async (req: AdminRequest, res: Response) => {
      const reportType = (String(req.query.type || "financial") as
        | "financial"
        | "users"
        | "games"
        | "otp");
      const dateFrom = String(
        req.query.dateFrom || new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10),
      );
      const dateTo = String(req.query.dateTo || new Date().toISOString().slice(0, 10));

      const inRange = (iso: string) => {
        const day = iso.slice(0, 10);
        return day >= dateFrom && day <= dateTo;
      };

      try {
        let columns: string[] = [];
        let rows: Array<Record<string, string | number>> = [];
        let summary: Record<string, string | number> = {};

        if (reportType === "financial") {
          const txs = (await loadTransactions()).filter((t) => inRange(t.created_at));
          columns = ["ID", "Date", "User", "Type", "Provider", "Amount_ETB", "Status", "Reconciled_By"];
          rows = txs.map((t) => ({
            ID: t.id,
            Date: t.created_at.slice(0, 19).replace("T", " "),
            User: `${t.username || t.user_id}`,
            Type: t.type,
            Provider: t.payment_provider || "Platform",
            Amount_ETB: t.amount,
            Status: t.status,
            Reconciled_By: t.reconciled_by || "-",
          }));
          summary = {
            Total_Records: rows.length,
            Deposits_ETB: txs
              .filter((t) => t.type === "deposit" && t.status === "completed")
              .reduce((s, t) => s + t.amount, 0),
            Withdrawals_ETB: txs
              .filter(
                (t) =>
                  (t.type === "withdrawal" || t.type === "withdraw") &&
                  t.status === "completed",
              )
              .reduce((s, t) => s + t.amount, 0),
            Pending_Count: txs.filter((t) => t.status === "pending").length,
          };
        } else if (reportType === "users") {
          const users = (await loadUsers()).filter((u) => inRange(u.created_at));
          columns = [
            "Referral_ID",
            "Username",
            "Phone",
            "Phone_Verified",
            "Balance_ETB",
            "Bonus_ETB",
            "Deposited",
            "Wins_After_Deposit",
            "Status",
            "Registered_At",
          ];
          rows = users.map((u) => ({
            Referral_ID: u.referral_id,
            Username: u.username,
            Phone: u.phone || "N/A",
            Phone_Verified: u.phone_verified ? "Yes" : "No",
            Balance_ETB: u.balance,
            Bonus_ETB: u.bonus_balance,
            Deposited: u.has_deposited ? "Yes" : "No",
            Wins_After_Deposit: u.games_won_after_deposit,
            Status: u.account_status,
            Registered_At: u.created_at.slice(0, 19).replace("T", " "),
          }));
          summary = {
            Registered_Users: rows.length,
            Verified_Phones: users.filter((u) => u.phone_verified).length,
            Deposited_Players: users.filter((u) => u.has_deposited).length,
            Total_User_Balances_ETB: users.reduce((s, u) => s + u.balance, 0),
          };
        } else if (reportType === "games") {
          const games = (await loadCompletedGames()).filter((g) => inRange(g.created_at));
          columns = [
            "Game_ID",
            "Mode",
            "Winner",
            "Card_ID",
            "Players",
            "Stake_Pool_ETB",
            "Payout_ETB",
            "House_Fee_ETB",
            "Played_At",
          ];
          rows = games.map((g) => ({
            Game_ID: g.id,
            Mode: g.mode,
            Winner: g.winner_username || g.winner_id,
            Card_ID: g.card_id,
            Players: g.player_count,
            Stake_Pool_ETB: g.total_stake_pool,
            Payout_ETB: g.prize_amount,
            House_Fee_ETB: g.house_fee,
            Played_At: g.created_at.slice(0, 19).replace("T", " "),
          }));
          summary = {
            Total_Rounds: rows.length,
            Total_Payouts_ETB: games.reduce((s, g) => s + g.prize_amount, 0),
            Total_House_Fee_ETB: games.reduce((s, g) => s + g.house_fee, 0),
          };
        } else {
          const events = (await loadOtpEvents()).filter((o) => inRange(o.created_at));
          columns = ["Event_ID", "Recipient", "Provider", "Status", "Error_Code", "Timestamp"];
          rows = events.map((e) => ({
            Event_ID: e.id,
            Recipient: e.masked_recipient,
            Provider: e.provider,
            Status: e.status,
            Error_Code: e.error_code || "-",
            Timestamp: e.created_at.slice(0, 19).replace("T", " "),
          }));
          summary = {
            Total_Events: rows.length,
            Verified: events.filter((e) => e.status === "verified").length,
            Failed: events.filter((e) => e.status === "failed").length,
          };
        }

        const csvContent = buildCsv(columns, rows);
        return res.status(200).json({
          dataMode,
          reportType,
          dateFrom,
          dateTo,
          summary,
          columns,
          rows,
          csvContent,
        });
      } catch (err) {
        console.error("Admin report error:", err);
        return res.status(500).json({ error: "Failed to generate report." });
      }
    },
  );

  // 7. SETTINGS & RBAC ADMIN MANAGEMENT
  const SCHEDULE_FILE = path.join(os.tmpdir(), "ethiolottory-withdrawal-schedule.json");

  const hydrateAdminSchedule = async () => {
    try {
      if (ctx.supabase) {
        const { data } = await ctx.supabase
          .from("admin_audit_logs")
          .select("details, created_at, actor_email")
          .eq("action", "settings.withdrawal_schedule")
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (data?.details && typeof data.details === "object") {
          const d = data.details as Record<string, unknown>;
          setWithdrawalScheduleConfig({
            mode: d.mode === "closed" ? "closed" : "scheduled",
            startHour: typeof d.startHour === "number" ? d.startHour : undefined,
            startMinute: typeof d.startMinute === "number" ? d.startMinute : undefined,
            endHour: typeof d.endHour === "number" ? d.endHour : undefined,
            endMinute: typeof d.endMinute === "number" ? d.endMinute : undefined,
            timezone: typeof d.timezone === "string" ? d.timezone : undefined,
            updatedAt: data.created_at || undefined,
            updatedBy: data.actor_email || undefined,
          });
          return;
        }
      } else if (fs.existsSync(SCHEDULE_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(SCHEDULE_FILE, "utf8")) as Record<string, unknown>;
        setWithdrawalScheduleConfig({
          mode: parsed.mode === "closed" ? "closed" : "scheduled",
          startHour: typeof parsed.startHour === "number" ? parsed.startHour : undefined,
          startMinute: typeof parsed.startMinute === "number" ? parsed.startMinute : undefined,
          endHour: typeof parsed.endHour === "number" ? parsed.endHour : undefined,
          endMinute: typeof parsed.endMinute === "number" ? parsed.endMinute : undefined,
          timezone: typeof parsed.timezone === "string" ? parsed.timezone : undefined,
          updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : undefined,
          updatedBy: typeof parsed.updatedBy === "string" ? parsed.updatedBy : undefined,
        });
      }
    } catch {
      // Non-fatal fallback
    }
  };

  app.get(
    "/api/admin/settings",
    requireAdmin("settings:read"),
    async (req: AdminRequest, res: Response) => {
      try {
        await hydrateAdminSchedule();
        const withdrawalSchedule = getWithdrawalWindowInfo();
        let teamMembers: AdminTeamMember[] = [];
        if (ctx.supabase) {
          const { data, error } = await ctx.supabase
            .from("admin_users")
            .select("id, email, full_name, role, permissions, is_active, last_login_at, created_at")
            .order("created_at", { ascending: true });
          if (error) throw error;
          teamMembers = (data || []).map((m) => ({
            id: String(m.id),
            email: m.email,
            full_name: m.full_name,
            role: m.role as AdminRole,
            permissions: Array.isArray(m.permissions)
              ? (m.permissions as AdminPermission[])
              : ADMIN_ROLE_PERMISSIONS[m.role as AdminRole] || [],
            is_active: Boolean(m.is_active),
            last_login_at: m.last_login_at || null,
            created_at: m.created_at,
          }));
        } else {
          teamMembers = localAdmins.map(({ passwordHash: _pw, ...rest }) => {
            void _pw;
            return rest;
          });
        }

        return res.status(200).json({
          dataMode,
          currentAdmin: req.adminUser!,
          teamMembers,
          roleMatrix: ADMIN_ROLE_PERMISSIONS,
          services: {
            supabaseUrlConfigured: Boolean(ctx.supabaseUrl && ctx.supabaseUrl.startsWith("http")),
            supabaseAnonConfigured: Boolean(
              ctx.supabaseAnonKey && ctx.supabaseAnonKey !== "your_supabase_anon_key",
            ),
            supabaseServiceRoleConfigured: ctx.isSupabaseReady,
            vonageVerifyConfigured: false,
            geminiServerConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
            adminSessionSecretConfigured: Boolean(
              process.env.ADMIN_SESSION_SECRET &&
                process.env.ADMIN_SESSION_SECRET.trim().length >= 16,
            ),
          },
          platformRules: {
            depositProviders: ["Telebirr", "CBE Birr"],
            payoutPhone: APP_CONFIG.WALLET.DEPOSIT_PHONES.STANDARD[0],
            minDepositEtb: APP_CONFIG.WALLET.MIN_DEPOSIT_ETB,
            maxDepositEtb: APP_CONFIG.WALLET.MAX_DEPOSIT_ETB,
            minWithdrawalEtb: APP_CONFIG.WALLET.MIN_WITHDRAWAL_ETB,
            maxWithdrawalEtb: APP_CONFIG.WALLET.MAX_WITHDRAWAL_ETB,
            withdrawalHours: withdrawalSchedule.windowLabel,
            newUserBonusEtb: APP_CONFIG.BONUS.NEW_USER_ETB,
            inviteBonusEtb: APP_CONFIG.BONUS.INVITE_BONUS_ETB,
            bonusMinWinsAfterDeposit: APP_CONFIG.BONUS.MIN_WINS_AFTER_DEPOSIT,
            houseFeePercent: Math.round(APP_CONFIG.GAME.HOUSE_FEE_PERCENT * 100),
            roundSeconds: APP_CONFIG.GAME.MATCHMAKING_SECONDS,
            transferFeePercent: Math.round(APP_CONFIG.WALLET.TRANSFER_FEE_PERCENT * 100),
          },
          withdrawalSchedule,
        });
      } catch (err) {
        console.error("Admin settings error:", err);
        return res.status(500).json({ error: "Failed to load admin settings." });
      }
    },
  );

  app.put(
    "/api/admin/settings/withdrawal-schedule",
    requireAdmin("transactions:reconcile"),
    async (req: AdminRequest, res: Response) => {
      const schema = z.object({
        mode: z.enum(["scheduled", "closed"]),
        startTime: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/),
        endTime: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/),
      });

      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: "Provide valid HH:MM start and end times and mode ('scheduled' or 'closed').",
        });
      }

      const [startHour, startMinute] = parsed.data.startTime.split(":").map(Number);
      const [endHour, endMinute] = parsed.data.endTime.split(":").map(Number);
      const updatedAt = new Date().toISOString();

      try {
        const saved = setWithdrawalScheduleConfig({
          mode: parsed.data.mode,
          startHour,
          startMinute,
          endHour,
          endMinute,
          timezone: APP_CONFIG.WALLET.WITHDRAWAL_TIMEZONE,
          updatedAt,
          updatedBy: req.adminUser!.email,
        });

        try {
          fs.writeFileSync(SCHEDULE_FILE, JSON.stringify(saved, null, 2), "utf8");
        } catch {
          // Ignore tmpfs write errors in read-only runtimes
        }

        await recordAuditLog(
          req,
          req.adminUser!,
          "settings.withdrawal_schedule",
          "platform_settings",
          "withdrawal_window",
          { ...saved },
        );

        return res.status(200).json({
          success: true,
          withdrawalSchedule: getWithdrawalWindowInfo(),
        });
      } catch (err) {
        console.error("Update withdrawal schedule error:", err);
        return res.status(500).json({ error: "Failed to update withdrawal schedule." });
      }
    },
  );

  app.post(
    "/api/admin/settings/admins",
    requireAdmin("settings:write"),
    async (req: AdminRequest, res: Response) => {
      if (req.adminUser!.role !== "super_admin") {
        return res.status(403).json({ error: "Only super_admin can add administrator accounts." });
      }

      const schema = z.object({
        email: z.string().email(),
        full_name: z.string().min(2).max(80),
        role: z.enum(["super_admin", "admin", "finance_ops", "support_agent", "auditor"]),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid administrator account payload." });
      }

      const normalizedEmail = parsed.data.email.trim().toLowerCase();
      const permissions = ADMIN_ROLE_PERMISSIONS[parsed.data.role];

      try {
        if (ctx.supabase) {
          const { data, error } = await ctx.supabase
            .from("admin_users")
            .insert([
              {
                email: normalizedEmail,
                full_name: parsed.data.full_name.trim(),
                role: parsed.data.role,
                permissions,
                is_active: true,
                created_by: req.adminUser!.email,
              },
            ])
            .select("id")
            .single();
          if (error) throw error;
          await recordAuditLog(
            req,
            req.adminUser!,
            "admin.created",
            "admin_users",
            String(data.id),
            { email: normalizedEmail, role: parsed.data.role },
          );
        } else {
          if (localAdmins.some((a) => a.email === normalizedEmail)) {
            return res.status(409).json({ error: "Admin email already exists." });
          }
          const newId = `admin-local-${Date.now()}`;
          localAdmins.push({
            id: newId,
            email: normalizedEmail,
            full_name: parsed.data.full_name.trim(),
            passwordHash: "",
            role: parsed.data.role,
            permissions,
            is_active: true,
            created_at: new Date().toISOString(),
          });
          await recordAuditLog(req, req.adminUser!, "admin.created", "admin_users", newId, {
            email: normalizedEmail,
            role: parsed.data.role,
          });
        }

        return res.status(201).json({ success: true });
      } catch (err) {
        console.error("Create admin error:", err);
        return res.status(500).json({ error: "Failed to create admin user." });
      }
    },
  );

  app.patch(
    "/api/admin/settings/admins/:id",
    requireAdmin("settings:write"),
    async (req: AdminRequest, res: Response) => {
      if (req.adminUser!.role !== "super_admin") {
        return res.status(403).json({ error: "Only super_admin can modify admin roles." });
      }

      const schema = z.object({
        role: z
          .enum(["super_admin", "admin", "finance_ops", "support_agent", "auditor"])
          .optional(),
        is_active: z.boolean().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid admin update payload." });
      }

      const targetId = String(req.params.id);
      if (targetId === req.adminUser!.id && parsed.data.is_active === false) {
        return res.status(400).json({ error: "You cannot deactivate your own active session." });
      }

      try {
        const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
        if (parsed.data.role) {
          updates.role = parsed.data.role;
          updates.permissions = ADMIN_ROLE_PERMISSIONS[parsed.data.role];
        }
        if (parsed.data.is_active !== undefined) {
          updates.is_active = parsed.data.is_active;
        }

        if (ctx.supabase) {
          const { error } = await ctx.supabase
            .from("admin_users")
            .update(updates)
            .eq("id", targetId);
          if (error) throw error;
        } else {
          const target = localAdmins.find((a) => a.id === targetId);
          if (!target) return res.status(404).json({ error: "Admin member not found." });
          if (parsed.data.role) {
            target.role = parsed.data.role;
            target.permissions = ADMIN_ROLE_PERMISSIONS[parsed.data.role];
          }
          if (parsed.data.is_active !== undefined) {
            target.is_active = parsed.data.is_active;
          }
        }

        await recordAuditLog(
          req,
          req.adminUser!,
          "admin.updated",
          "admin_users",
          targetId,
          parsed.data,
        );
        return res.status(200).json({ success: true });
      } catch (err) {
        console.error("Update admin role error:", err);
        return res.status(500).json({ error: "Failed to update admin role." });
      }
    },
  );

  // 8. AUDIT LOGS
  app.get(
    "/api/admin/audit-logs",
    requireAdmin("audit:read"),
    async (req: AdminRequest, res: Response) => {
      try {
        const search = String(req.query.search || "").trim().toLowerCase();
        const actionFilter = String(req.query.action || "all");
        let logs = await loadAuditLogs();

        if (actionFilter !== "all") {
          logs = logs.filter((l) => l.action.startsWith(actionFilter));
        }
        if (search) {
          logs = logs.filter(
            (l) =>
              l.actor_email.toLowerCase().includes(search) ||
              l.action.toLowerCase().includes(search) ||
              l.target_type.toLowerCase().includes(search) ||
              l.target_id.toLowerCase().includes(search),
          );
        }

        const paged = paginate(logs, req.query.page, req.query.pageSize);
        return res.status(200).json({ dataMode, ...paged });
      } catch (err) {
        console.error("Admin audit logs error:", err);
        return res.status(500).json({ error: "Failed to load audit logs." });
      }
    },
  );

  // Harden /api/sql/execute behind server-verified Owner & Admin authentication
  app.post("/api/sql/execute", requireAdmin("games:read"), async (req: AdminRequest, res: Response) => {
    try {
      if (
        !req.adminUser ||
        !isAuthorizedAdminOrOwner(req.adminUser.email, req.adminUser.phone) ||
        (req.adminUser.role !== "super_admin" && req.adminUser.role !== "admin")
      ) {
        return res.status(403).json({
          error: "SQL Admin is restricted to Owner and Admin accounts only.",
        });
      }
      const { query } = req.body as { query?: string };
      if (!query || !query.trim()) {
        return res.status(400).json({ error: "Query is required" });
      }
      if (!ctx.supabase) {
        return res.status(200).json({
          result: ctx.localProfiles.map((p) => ({
            id: p.id,
            telegram_id: p.telegram_id,
            username: p.username,
            balance: p.balance,
            bonus_balance: p.bonus_balance,
            account_status: p.account_status || "active",
          })),
        });
      }
      return res.status(400).json({
        error: "Direct raw SQL execution is disabled for security. Use Supabase SQL Editor or the Admin Dashboard views.",
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(500).json({ error: msg });
    }
  });
};
