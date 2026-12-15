import { createFileRoute, redirect } from "@tanstack/react-router";
import { authSessionQueryOptions } from "@/features/auth/api/session";
import { parseRedirectTarget } from "@/features/auth/model/schemas";
import { AuthShell } from "@/features/auth/ui/auth-shell";
import { SignInForm } from "@/features/auth/ui/sign-in-form";

export interface LoginSearch {
  redirect?: string;
}

export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>): LoginSearch => ({
    redirect: typeof search.redirect === "string" ? search.redirect : undefined,
  }),
  beforeLoad: async ({ context, search }) => {
    const sessionData = await context.queryClient.ensureQueryData(authSessionQueryOptions);
    if (sessionData?.user) {
      const target = parseRedirectTarget(search.redirect);
      // biome-ignore lint/suspicious/noExplicitAny: Dynamic validated redirect target
      throw redirect(target as any);
    }
  },
  component: LoginComponent,
});

function LoginComponent() {
  const search = Route.useSearch();

  return (
    <AuthShell>
      <SignInForm redirectTo={search.redirect} />
    </AuthShell>
  );
}
