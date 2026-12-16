import type { AuthPort, AuthSession, AuthUser } from "@/core/ports/auth";
import type { Env } from "@/env";
import type { AppDatabase } from "@/infra/db/client";
import { createHash, timingSafeEqual } from "node:crypto";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { openAPI } from "better-auth/plugins";

import { UnauthorizedError } from "@/core/errors";
import { DEFAULT_TIME_ZONE, isValidIanaTimeZone, normalizeTimeZone } from "@/core/timezone";
import * as schema from "@/infra/db/schema";

const SESSION_EXPIRES_IN_SECONDS = 60 * 60 * 24 * 90;
const SESSION_UPDATE_AGE_SECONDS = 60 * 60 * 24;

type BetterAuthEnv = Pick<
  Env,
  "APP_NAME" | "BETTER_AUTH_SECRET" | "BETTER_AUTH_URL" | "CORS_ORIGINS" | "INVITE_CODE" | "NODE_ENV"
>;

interface CreateBetterAuthOptions {
  allowSignUp?: boolean;
  bypassInviteCode?: boolean;
}

function matchesInviteCode(expected: string, provided: unknown): boolean {
  if (typeof provided !== "string") {
    return false;
  }
  const normalized = provided.trim();
  if (normalized.length === 0) {
    return false;
  }
  const expectedDigest = createHash("sha256").update(expected).digest();
  const providedDigest = createHash("sha256").update(normalized).digest();
  return timingSafeEqual(expectedDigest, providedDigest);
}

export function createBetterAuth(
  env: BetterAuthEnv,
  db: AppDatabase,
  { allowSignUp = true, bypassInviteCode = false }: CreateBetterAuthOptions = {},
) {
  const trustedOrigins = Array.from(
    new Set([
      ...env.CORS_ORIGINS,
      new URL(env.BETTER_AUTH_URL).origin,
    ]),
  );

  const isSecureCookie = env.NODE_ENV === "production"
    || env.BETTER_AUTH_URL.startsWith("https://");

  const plugins = env.NODE_ENV === "production"
    ? []
    : [openAPI({ disableDefaultReference: true })];

  return betterAuth({
    appName: env.APP_NAME,
    database: drizzleAdapter(db, {
      provider: "pg",
      schema,
    }),
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    trustedOrigins,
    disabledPaths: [
      "/reset-password",
      "/request-password-reset",
      "/verify-email",
      "/send-verification-email",
    ],
    user: {
      additionalFields: {
        timezone: {
          type: "string",
          required: false,
          defaultValue: DEFAULT_TIME_ZONE,
          input: true,
        },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path === "/sign-up/email") {
          const body = (ctx.body && typeof ctx.body === "object" ? ctx.body : {}) as Record<string, unknown>;

          if (!bypassInviteCode && env.INVITE_CODE) {
            if (!matchesInviteCode(env.INVITE_CODE, body.inviteCode)) {
              throw new APIError("UNPROCESSABLE_ENTITY", {
                code: "INVALID_INVITE_CODE",
                message: "A valid invite code is required to sign up.",
              });
            }
          }

          if (body.timezone !== undefined) {
            if (typeof body.timezone !== "string") {
              throw new APIError("UNPROCESSABLE_ENTITY", {
                code: "INVALID_TIMEZONE",
                message: "Timezone must be a valid IANA timezone.",
              });
            }
            const trimmed = body.timezone.trim();
            if (trimmed.length === 0) {
              body.timezone = DEFAULT_TIME_ZONE;
            }
            else if (!isValidIanaTimeZone(trimmed)) {
              throw new APIError("UNPROCESSABLE_ENTITY", {
                code: "INVALID_TIMEZONE",
                message: "Timezone must be a valid IANA timezone.",
              });
            }
            else {
              body.timezone = trimmed;
            }
          }
        }
        else if (ctx.path === "/update-user") {
          const body = (ctx.body && typeof ctx.body === "object" ? ctx.body : {}) as Record<string, unknown>;
          if (body.timezone !== undefined) {
            if (typeof body.timezone !== "string" || !isValidIanaTimeZone(body.timezone.trim())) {
              throw new APIError("UNPROCESSABLE_ENTITY", {
                code: "INVALID_TIMEZONE",
                message: "Timezone must be a valid IANA timezone.",
              });
            }
            body.timezone = body.timezone.trim();
          }
        }
      }),
    },
    emailAndPassword: {
      enabled: true,
      disableSignUp: !allowSignUp,
      requireEmailVerification: false,
    },
    session: {
      expiresIn: SESSION_EXPIRES_IN_SECONDS,
      updateAge: SESSION_UPDATE_AGE_SECONDS,
      cookieCache: {
        enabled: false,
      },
    },
    rateLimit: {
      enabled: false,
    },
    advanced: {
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: "lax",
        secure: isSecureCookie,
      },
      database: {
        generateId: "uuid",
      },
    },
    experimental: {
      joins: true,
    },
    plugins,
  });
}

export type AppAuth = ReturnType<typeof createBetterAuth>;

type InferredAuthSession = AppAuth["$Infer"]["Session"];

function mapUser(u: InferredAuthSession["user"]): AuthUser {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    emailVerified: u.emailVerified,
    image: u.image ?? null,
    timezone: normalizeTimeZone(u.timezone),
    createdAt: u.createdAt,
    updatedAt: u.updatedAt,
  };
}

function mapSession(s: InferredAuthSession["session"]): AuthSession {
  return {
    id: s.id,
    userId: s.userId,
    token: s.token,
    expiresAt: s.expiresAt,
    ipAddress: s.ipAddress ?? null,
    userAgent: s.userAgent ?? null,
  };
}

export function createAuthAdapter(
  env: BetterAuthEnv,
  db: AppDatabase,
): { auth: AppAuth; port: AuthPort } {
  const auth = createBetterAuth(env, db);

  const port: AuthPort = {
    async getSession(headers) {
      const res = await auth.api.getSession({ headers });
      if (!res) {
        return null;
      }
      return {
        user: mapUser(res.user),
        session: mapSession(res.session),
      };
    },

    async updateProfile(headers, input) {
      try {
        await auth.api.updateUser({
          headers,
          body: input,
        });
      }
      catch (err) {
        if (err && typeof err === "object" && "statusCode" in err && err.statusCode === 401) {
          throw new UnauthorizedError("Unauthorized");
        }
        throw err;
      }
      const sessionRes = await auth.api.getSession({ headers });
      if (!sessionRes) {
        throw new UnauthorizedError("Session not found");
      }
      return mapUser(sessionRes.user);
    },

    handler(req) {
      return auth.handler(req);
    },
  };

  return { auth, port };
}
