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

export function sanitizeRedirect(url?: string | null): string {
  if (!url || typeof url !== "string") {
    return "/";
  }
  // Disallow protocol-relative URLs (e.g. "//evil.com", "/\evil.com") and absolute URIs
  if (url.startsWith("/") && !url.startsWith("//") && !url.includes("://") && !url.includes("\\")) {
    return url;
  }
  return "/";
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
    const search: Record<string, string> = {};
    for (const [key, value] of parsed.searchParams.entries()) {
      search[key] = value;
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
