import { createFileRoute, redirect } from "@tanstack/react-router";
import { authSessionQueryOptions } from "@/features/auth/api/session";
import { parseRedirectTarget } from "@/features/auth/model/schemas";
import { SignUpForm } from "@/features/auth/ui/sign-up-form";
import { Wordmark } from "@/shared/ui/wordmark";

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
    <div className="bg-paper text-ink flex min-h-screen flex-col">
      <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-8 px-4 py-10 md:px-8">
        <Wordmark className="px-0" />
        <SignUpForm redirectTo={search.redirect} />
      </main>
    </div>
  );
}
