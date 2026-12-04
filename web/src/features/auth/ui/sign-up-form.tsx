import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useRouter } from "@tanstack/react-router";
import { Schema } from "effect";
import * as React from "react";
import { useAuthConfig } from "@/features/auth/api/auth-config";
import { authClient } from "@/features/auth/api/client";
import { invalidateAuthSession } from "@/features/auth/api/session";
import { SignUpSchema, sanitizeRedirect } from "@/features/auth/model/schemas";
import { detectBrowserTimeZone } from "@/shared/lib/timezone";
import { Button } from "@/shared/ui/button";
import { useAppForm } from "@/shared/ui/form";
import { Input } from "@/shared/ui/input";

export interface SignUpFormProps {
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

export function SignUpForm({ redirectTo }: SignUpFormProps) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const navigate = useNavigate();
  const authConfig = useAuthConfig();
  const [forceInviteCode, setForceInviteCode] = React.useState(false);
  const inviteCodeRequired = authConfig.data?.inviteCodeRequired === true || forceInviteCode;

  const [serverError, setServerError] = React.useState<string | null>(null);
  const [inviteError, setInviteError] = React.useState<string | null>(null);

  const nameId = React.useId();
  const nameErrorId = `${nameId}-error`;
  const emailId = React.useId();
  const emailErrorId = `${emailId}-error`;
  const passwordId = React.useId();
  const passwordErrorId = `${passwordId}-error`;
  const inviteId = React.useId();
  const inviteErrorId = `${inviteId}-error`;

  const form = useAppForm({
    defaultValues: {
      name: "",
      email: "",
      password: "",
      inviteCode: "",
    },
    validators: {
      onSubmit: Schema.standardSchemaV1(SignUpSchema),
    },
    onSubmit: async ({ value }) => {
      setServerError(null);
      setInviteError(null);

      const trimmedInvite = value.inviteCode.trim();
      if (inviteCodeRequired && trimmedInvite.length === 0) {
        setInviteError("Please enter your invite code.");
        return;
      }

      const payload: {
        name: string;
        email: string;
        password: string;
        timezone: string;
        inviteCode?: string;
      } = {
        name: value.name.trim(),
        email: value.email.trim(),
        password: value.password,
        timezone: detectBrowserTimeZone(),
        ...(inviteCodeRequired ? { inviteCode: trimmedInvite } : {}),
      };

      const res = await authClient.signUp.email(
        payload as Parameters<typeof authClient.signUp.email>[0],
      );

      if (res.error) {
        const message = res.error.message || "Could not create your account. Please try again.";
        if (res.error.code === "INVALID_INVITE_CODE") {
          setForceInviteCode(true);
          setInviteError(message);
        } else {
          setServerError(message);
        }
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
      <div className="space-y-1">
        <h1 className="text-ink text-xl font-semibold tracking-[-0.02em] text-balance md:text-2xl">
          Create account
        </h1>
        <p className="text-graphite text-sm text-pretty">
          Start tracking your learning Paths in Kora.
        </p>
      </div>

      <form
        className="space-y-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          e.stopPropagation();
          form.handleSubmit();
        }}
      >
        <form.Field name="name">
          {(field) => {
            const errorText = firstError(field.state.meta.errors);
            return (
              <div className="grid gap-1.5">
                <label className="text-ink text-sm font-medium" htmlFor={nameId}>
                  Name
                </label>
                <Input
                  aria-describedby={errorText ? nameErrorId : undefined}
                  aria-invalid={Boolean(errorText)}
                  autoComplete="name"
                  id={nameId}
                  name={field.name}
                  onBlur={field.handleBlur}
                  onChange={(e) => {
                    if (serverError) setServerError(null);
                    field.handleChange(e.target.value);
                  }}
                  type="text"
                  value={field.state.value}
                />
                {errorText ? (
                  <p className="text-alarm text-sm" id={nameErrorId}>
                    {errorText}
                  </p>
                ) : null}
              </div>
            );
          }}
        </form.Field>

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
            const errorText = firstError(field.state.meta.errors);
            return (
              <div className="grid gap-1.5">
                <label className="text-ink text-sm font-medium" htmlFor={passwordId}>
                  Password
                </label>
                <Input
                  aria-describedby={errorText ? passwordErrorId : undefined}
                  aria-invalid={Boolean(errorText)}
                  autoComplete="new-password"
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
                  <p className="text-alarm text-sm" id={passwordErrorId}>
                    {errorText}
                  </p>
                ) : null}
              </div>
            );
          }}
        </form.Field>

        {inviteCodeRequired ? (
          <form.Field name="inviteCode">
            {(field) => {
              const errorText = inviteError ?? firstError(field.state.meta.errors);
              return (
                <div className="grid gap-1.5">
                  <label className="text-ink text-sm font-medium" htmlFor={inviteId}>
                    Invite code
                  </label>
                  <Input
                    aria-describedby={errorText ? inviteErrorId : undefined}
                    aria-invalid={Boolean(errorText)}
                    autoComplete="off"
                    id={inviteId}
                    name={field.name}
                    onBlur={field.handleBlur}
                    onChange={(e) => {
                      if (inviteError) setInviteError(null);
                      if (serverError) setServerError(null);
                      field.handleChange(e.target.value);
                    }}
                    type="text"
                    value={field.state.value}
                  />
                  {errorText ? (
                    <p className="text-alarm text-sm" id={inviteErrorId} role="alert">
                      {errorText}
                    </p>
                  ) : null}
                </div>
              );
            }}
          </form.Field>
        ) : null}

        {serverError ? (
          <p className="text-alarm text-sm" role="alert">
            {serverError}
          </p>
        ) : null}

        <form.Subscribe selector={(state) => [state.isSubmitting]}>
          {([isSubmitting]) => (
            <Button busy={isSubmitting} className="w-full md:w-auto" type="submit" variant="go">
              Create account
            </Button>
          )}
        </form.Subscribe>
      </form>

      <p className="border-rule text-graphite border-t pt-4 text-sm">
        Already have an account?{" "}
        <Link
          className="text-ink underline-offset-4 hover:underline"
          search={redirectTo ? { redirect: redirectTo } : {}}
          to="/login"
        >
          Sign in
        </Link>
      </p>
    </div>
  );
}
