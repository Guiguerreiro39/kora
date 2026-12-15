import { createFileRoute, redirect } from "@tanstack/react-router";
import { authSessionQueryOptions } from "@/features/auth/api/session";
import { parseRedirectTarget } from "@/features/auth/model/schemas";
import { AuthShell } from "@/features/auth/ui/auth-shell";
import { SignUpForm } from "@/features/auth/ui/sign-up-form";

export interface SignupSearch {
  redirect?: string;
}

export const Route = createFileRoute("/signup")({
  validateSearch: (search: Record<string, unknown>): SignupSearch => ({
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
  component: SignupComponent,
});

function SignupComponent() {
  const search = Route.useSearch();

  return (
    <AuthShell>
      <SignUpForm redirectTo={search.redirect} />
    </AuthShell>
  );
}
