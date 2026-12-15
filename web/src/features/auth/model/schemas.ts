import { Schema } from "effect";

export const AuthNameSchema = Schema.Trim.pipe(
  Schema.minLength(1, { message: () => "Please enter your name" }),
  Schema.maxLength(200, { message: () => "Name must be 200 characters or fewer" }),
);

export const AuthEmailSchema = Schema.Trim.pipe(
  Schema.pattern(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, {
    message: () => "Please enter a valid email address",
  }),
);

export const SignInPasswordSchema = Schema.Trim.pipe(
  Schema.minLength(6, { message: () => "Password must be at least 6 characters" }),
);

export const SignUpPasswordSchema = Schema.Trim.pipe(
  Schema.minLength(8, { message: () => "Password must be at least 8 characters" }),
);

export const SignInSchema = Schema.Struct({
  email: AuthEmailSchema,
  password: SignInPasswordSchema,
});

export const SignUpSchema = Schema.Struct({
  name: AuthNameSchema,
  email: AuthEmailSchema,
  password: SignUpPasswordSchema,
  inviteCode: Schema.String,
});

export type SignInInput = Schema.Schema.Type<typeof SignInSchema>;
export type SignUpInput = Schema.Schema.Type<typeof SignUpSchema>;

const ENCODED_LEADING_SLASH_REGEX = /^\/%(?:2f|5c)/i;

function hasControlCharacter(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

function safeDecodeQueryComponent(raw: string): string {
  try {
    return decodeURIComponent(raw.replace(/\+/g, " "));
  } catch {
    return raw;
  }
}

export function sanitizeRedirect(url?: string | null): string {
  if (!url || typeof url !== "string") {
    return "/";
  }
  if (
    hasControlCharacter(url) ||
    !url.startsWith("/") ||
    url.startsWith("//") ||
    url.includes("://") ||
    url.includes("\\") ||
    ENCODED_LEADING_SLASH_REGEX.test(url)
  ) {
    return "/";
  }
  try {
    const resolved = new URL(url, "http://localhost");
    if (resolved.origin !== "http://localhost") {
      return "/";
    }
    const decodedPathname = decodeURIComponent(resolved.pathname);
    if (
      hasControlCharacter(decodedPathname) ||
      decodedPathname.startsWith("//") ||
      decodedPathname.startsWith("/\\") ||
      decodedPathname.includes("\\")
    ) {
      return "/";
    }
    return url;
  } catch {
    return "/";
  }
}

export interface RedirectTarget {
  to: string;
  search?: Record<string, string>;
  hash?: string;
}

export function parseRedirectTarget(url?: string | null): RedirectTarget {
  const safe = sanitizeRedirect(url);
  try {
    const parsed = new URL(safe, "http://localhost");
    const hashIndex = safe.indexOf("#");
    const beforeHash = hashIndex === -1 ? safe : safe.slice(0, hashIndex);
    const queryIndex = beforeHash.indexOf("?");
    const rawQuery = queryIndex === -1 ? "" : beforeHash.slice(queryIndex + 1);

    const search: Record<string, string> = {};
    if (rawQuery.length > 0) {
      for (const pair of rawQuery.split("&")) {
        if (pair.length === 0) continue;
        const eqIndex = pair.indexOf("=");
        const rawKey = eqIndex === -1 ? pair : pair.slice(0, eqIndex);
        const rawValue = eqIndex === -1 ? "" : pair.slice(eqIndex + 1);
        const key = safeDecodeQueryComponent(rawKey);
        search[key] = safeDecodeQueryComponent(rawValue);
      }
    }

    const hash = parsed.hash ? parsed.hash.slice(1) : undefined;
    return {
      to: parsed.pathname || "/",
      ...(Object.keys(search).length > 0 ? { search } : {}),
      ...(hash ? { hash } : {}),
    };
  } catch {
    return { to: "/" };
  }
}
