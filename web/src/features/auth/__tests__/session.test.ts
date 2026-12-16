import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { customFetch } from "@/shared/api/fetch";
import { mockAuthSession, server } from "@/test/msw-server";
import { createSpyObservability } from "@/test/spy-observability";
import { authClient } from "../api/client";
import {
  type AuthEnvelope,
  authSessionQueryOptions,
  invalidateAuthSession,
  registerAuthObservability,
  useAuthSession,
} from "../api/session";

let activeTestQueryClient: QueryClient;

function TestWrapper({ children }: { children: React.ReactNode }) {
  return React.createElement(QueryClientProvider, { client: activeTestQueryClient }, children);
}

describe("authSessionQueryOptions & useAuthSession", () => {
  let queryClient: QueryClient;
  let spyObs: ReturnType<typeof createSpyObservability>;

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: {
        queries: {
          retry: false,
        },
      },
    });
    activeTestQueryClient = queryClient;
    spyObs = createSpyObservability();
    registerAuthObservability(spyObs);
  });

  it("fetches authenticated session and sets observability user context", async () => {
    const testUser = {
      id: "u-123",
      name: "Jane Doe",
      email: "jane@example.com",
    };
    mockAuthSession(testUser);

    const { result } = renderHook(() => useAuthSession(), {
      wrapper: TestWrapper,
    });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.isAuthenticated).toBe(true);
    expect(result.current.user?.id).toBe("u-123");
    expect(result.current.user?.email).toBe("jane@example.com");

    expect(spyObs.currentUser).toEqual({
      id: "u-123",
      email: "jane@example.com",
    });
  });

  it("forwards SSR cookie header to Better Auth endpoint", async () => {
    let capturedCookie: string | null = null;

    server.use(
      http.get("*/api/auth/get-session", ({ request }) => {
        capturedCookie = request.headers.get("cookie");
        return HttpResponse.json({
          user: {
            id: "u-ssr",
            name: "SSR User",
            email: "ssr@example.com",
            emailVerified: true,
            image: null,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
          session: {
            id: "s-ssr",
            userId: "u-ssr",
            token: "token-ssr",
            expiresAt: new Date(Date.now() + 86400000).toISOString(),
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        });
      }),
    );

    // biome-ignore lint/suspicious/noDocumentCookie: Simulating browser cookie for SSR header forwarding
    document.cookie = "better-auth.session_token=test-token-123";

    const sessionRes = await authClient.getSession();

    expect(sessionRes.data?.user.id).toBe("u-ssr");
    expect(capturedCookie).toBe("better-auth.session_token=test-token-123");
  });

  it("handles unauthenticated state and clears observability user context", async () => {
    mockAuthSession(null);

    const { result } = renderHook(() => useAuthSession(), {
      wrapper: TestWrapper,
    });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.isAuthenticated).toBe(false);
    expect(result.current.user).toBeNull();
    expect(result.current.session).toBeNull();
    expect(spyObs.currentUser).toBeNull();
    expect(spyObs.userHistory).toContain(null);
  });

  it("clears user context when 401 is encountered", async () => {
    server.use(
      http.get("*/api/auth/get-session", () => {
        return new HttpResponse(null, { status: 401 });
      }),
    );

    const { result } = renderHook(() => useAuthSession(), {
      wrapper: TestWrapper,
    });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.isAuthenticated).toBe(false);
    expect(spyObs.currentUser).toBeNull();
    expect(spyObs.userHistory).toContain(null);
  });

  it("invalidates session query via invalidateAuthSession", async () => {
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

    await invalidateAuthSession(queryClient);

    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: authSessionQueryOptions.queryKey,
    });
  });

  it("resets cached auth session to null when customFetch receives a 401", async () => {
    const testSession = {
      user: {
        id: "u-1",
        name: "User",
        email: "user@example.com",
        emailVerified: true,
      },
      session: { id: "s-1", userId: "u-1" },
    };

    queryClient.setQueryData(
      authSessionQueryOptions.queryKey,
      testSession as unknown as AuthEnvelope,
    );

    server.use(
      http.get("*/api/v1/me", () =>
        HttpResponse.json(
          { error: { code: "UNAUTHORIZED", message: "Token expired" } },
          { status: 401 },
        ),
      ),
    );

    await expect(customFetch("/api/v1/me")).rejects.toThrow();
    expect(queryClient.getQueryData(authSessionQueryOptions.queryKey)).toBeNull();
  });
});
