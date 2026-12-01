import { createAuthClient } from "better-auth/react";
import { resolveApiUrl } from "@/shared/config/env";

export const authClient = createAuthClient({
  baseURL:
    resolveApiUrl() ||
    (typeof window !== "undefined" ? window.location.origin : "http://localhost:9999"),
  fetchOptions: {
    credentials: "include",
  },
  sessionOptions: {
    refetchOnWindowFocus: false,
    refetchInterval: 0,
  },
});

export const { signIn, signUp, signOut, useSession } = authClient;
