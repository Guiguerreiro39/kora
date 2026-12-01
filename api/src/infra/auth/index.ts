import type { AuthPort, AuthSession, AuthUser } from "@/core/ports/auth";
import type { Env } from "@/env";
import type { AppDatabase } from "@/infra/db/client";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { openAPI } from "better-auth/plugins";

import { UnauthorizedError } from "@/core/errors";
import * as schema from "@/infra/db/schema";

const SESSION_EXPIRES_IN_SECONDS = 60 * 60 * 24 * 90;
const SESSION_UPDATE_AGE_SECONDS = 60 * 60 * 24;

interface CreateBetterAuthOptions {
  allowSignUp?: boolean;
}

export function createBetterAuth(
  env: Pick<Env, "APP_NAME" | "BETTER_AUTH_SECRET" | "BETTER_AUTH_URL" | "CORS_ORIGINS" | "NODE_ENV">,
  db: AppDatabase,
  { allowSignUp = false }: CreateBetterAuthOptions = {},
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
      provider: "sqlite",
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
  env: Pick<Env, "APP_NAME" | "BETTER_AUTH_SECRET" | "BETTER_AUTH_URL" | "CORS_ORIGINS" | "NODE_ENV">,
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
