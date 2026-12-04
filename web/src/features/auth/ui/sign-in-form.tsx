import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useRouter } from "@tanstack/react-router";
import { Schema } from "effect";
import * as React from "react";
import { authClient } from "@/features/auth/api/client";
import { invalidateAuthSession } from "@/features/auth/api/session";
import { SignInSchema, sanitizeRedirect } from "@/features/auth/model/schemas";
import { Button } from "@/shared/ui/button";
import { useAppForm } from "@/shared/ui/form";
import { Input } from "@/shared/ui/input";

export interface SignInFormProps {
  redirectTo?: string;
}

function firstError(errors: ReadonlyArray<unknown>): string | null {
  for (const error of errors) {
    if (typeof error === "string" && error) return error;
    if (error && typeof error === "object" && "message" in error) {
      const message = (error as { message: unknown }).message;
      if (typeof message === "string" && message) return message;
    }
  }
  return null;
}

export function SignInForm({ redirectTo }: SignInFormProps) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const navigate = useNavigate();
  const [serverError, setServerError] = React.useState<string | null>(null);

  const emailId = React.useId();
  const emailErrorId = `${emailId}-error`;
  const passwordId = React.useId();
  const passwordErrorId = `${passwordId}-error`;

  const form = useAppForm({
    defaultValues: {
      email: "",
      password: "",
    },
    validators: {
      onSubmit: Schema.standardSchemaV1(SignInSchema),
    },
    onSubmit: async ({ value }) => {
      setServerError(null);
      const res = await authClient.signIn.email({
        email: value.email,
        password: value.password,
      });

      if (res.error) {
        setServerError(res.error.message || "Invalid email or password.");
        return;
      }

      queryClient.clear();
      await invalidateAuthSession(queryClient);
      await router.invalidate();
      const dest = sanitizeRedirect(redirectTo);
      // biome-ignore lint/suspicious/noExplicitAny: Dynamic validated redirect target
      await navigate({ to: dest as any });
    },
  });

  return (
    <div className="w-full space-y-6">
      <h1 className="text-ink text-xl font-semibold tracking-[-0.02em] text-balance md:text-2xl">
        Sign in
      </h1>

      <form
        className="space-y-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          e.stopPropagation();
          form.handleSubmit();
        }}
      >
        <form.Field name="email">
          {(field) => {
            const errorText = firstError(field.state.meta.errors);
            return (
              <div className="grid gap-1.5">
                <label className="text-ink text-sm font-medium" htmlFor={emailId}>
                  Email
                </label>
                <Input
                  aria-describedby={errorText ? emailErrorId : undefined}
                  aria-invalid={Boolean(errorText)}
                  autoComplete="email"
                  id={emailId}
                  name={field.name}
                  onBlur={field.handleBlur}
                  onChange={(e) => {
                    if (serverError) setServerError(null);
                    field.handleChange(e.target.value);
                  }}
                  type="email"
                  value={field.state.value}
                />
                {errorText ? (
                  <p className="text-alarm text-sm" id={emailErrorId}>
                    {errorText}
                  </p>
                ) : null}
              </div>
            );
          }}
        </form.Field>

        <form.Field name="password">
          {(field) => {
            const fieldError = firstError(field.state.meta.errors);
            const errorText = fieldError ?? serverError;
            return (
              <div className="grid gap-1.5">
                <label className="text-ink text-sm font-medium" htmlFor={passwordId}>
                  Password
                </label>
                <Input
                  aria-describedby={errorText ? passwordErrorId : undefined}
                  aria-invalid={Boolean(errorText)}
                  autoComplete="current-password"
                  id={passwordId}
                  name={field.name}
                  onBlur={field.handleBlur}
                  onChange={(e) => {
                    if (serverError) setServerError(null);
                    field.handleChange(e.target.value);
                  }}
                  type="password"
                  value={field.state.value}
                />
                {errorText ? (
                  <p className="text-alarm text-sm" id={passwordErrorId} role="alert">
                    {errorText}
                  </p>
                ) : null}
              </div>
            );
          }}
        </form.Field>

        <form.Subscribe selector={(state) => [state.isSubmitting]}>
          {([isSubmitting]) => (
            <Button busy={isSubmitting} className="w-full md:w-auto" type="submit" variant="go">
              Sign in
            </Button>
          )}
        </form.Subscribe>
      </form>

      <p className="border-rule text-graphite border-t pt-4 text-sm">
        New to Kora?{" "}
        <Link
          className="text-ink underline-offset-4 hover:underline"
          search={redirectTo ? { redirect: redirectTo } : {}}
          to="/signup"
        >
          Create an account
        </Link>
      </p>
    </div>
  );
}
