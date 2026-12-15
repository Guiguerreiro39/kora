import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useRouter } from "@tanstack/react-router";
import { Schema } from "effect";
import * as React from "react";
import { authClient } from "@/features/auth/api/client";
import { invalidateAuthSession } from "@/features/auth/api/session";
import {
  AuthEmailSchema,
  parseRedirectTarget,
  SignInPasswordSchema,
  SignInSchema,
} from "@/features/auth/model/schemas";
import { PasswordInput } from "@/features/auth/ui/password-input";
import { Button } from "@/shared/ui/button";
import { useAppForm } from "@/shared/ui/form";
import { Input } from "@/shared/ui/input";

const EMAIL_VALIDATOR = Schema.standardSchemaV1(AuthEmailSchema);
const PASSWORD_VALIDATOR = Schema.standardSchemaV1(SignInPasswordSchema);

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

  const emailInputRef = React.useRef<HTMLInputElement>(null);
  const passwordInputRef = React.useRef<HTMLInputElement>(null);

  const form = useAppForm({
    defaultValues: {
      email: "",
      password: "",
    },
    validators: {
      onSubmit: Schema.standardSchemaV1(SignInSchema),
    },
    onSubmitInvalid: ({ formApi }) => {
      const meta = formApi.state.fieldMeta;
      if ((meta.email?.errors?.length ?? 0) > 0) {
        emailInputRef.current?.focus();
      } else if ((meta.password?.errors?.length ?? 0) > 0) {
        passwordInputRef.current?.focus();
      }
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
      const target = parseRedirectTarget(redirectTo);
      // biome-ignore lint/suspicious/noExplicitAny: Dynamic validated redirect target
      await navigate(target as any);
    },
  });

  return (
    <div className="w-full space-y-6">
      <div className="space-y-1.5">
        <h1 className="text-ink text-[28px] leading-[34px] font-semibold tracking-[-0.03em] text-balance">
          Sign in
        </h1>
        <p className="text-graphite text-[15px] leading-[22px] text-pretty">
          Pick up your Path where you left off.
        </p>
      </div>

      <form
        className="space-y-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          e.stopPropagation();
          void (async () => {
            await form.validateAllFields("submit");
            await form.handleSubmit();
          })();
        }}
      >
        <form.Field
          name="email"
          validators={{
            onBlur: EMAIL_VALIDATOR,
            onSubmit: EMAIL_VALIDATOR,
          }}
        >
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
                  autoCapitalize="none"
                  autoComplete="email"
                  autoCorrect="off"
                  className="bg-paper-2 border-rule focus:border-accent"
                  id={emailId}
                  name={field.name}
                  onBlur={field.handleBlur}
                  onChange={(e) => {
                    if (serverError) setServerError(null);
                    const hadError = field.state.meta.errors.length > 0;
                    field.handleChange(e.target.value);
                    if (hadError) {
                      void field.validate("blur");
                    }
                  }}
                  ref={emailInputRef}
                  spellCheck={false}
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

        <form.Field
          name="password"
          validators={{
            onBlur: PASSWORD_VALIDATOR,
            onSubmit: PASSWORD_VALIDATOR,
          }}
        >
          {(field) => {
            const fieldError = firstError(field.state.meta.errors);
            const errorText = fieldError ?? serverError;
            return (
              <div className="grid gap-1.5">
                <label className="text-ink text-sm font-medium" htmlFor={passwordId}>
                  Password
                </label>
                <PasswordInput
                  aria-describedby={errorText ? passwordErrorId : undefined}
                  aria-invalid={Boolean(errorText)}
                  autoComplete="current-password"
                  className="bg-paper-2 border-rule focus:border-accent"
                  id={passwordId}
                  name={field.name}
                  onBlur={field.handleBlur}
                  onChange={(e) => {
                    if (serverError) setServerError(null);
                    const hadError = field.state.meta.errors.length > 0;
                    field.handleChange(e.target.value);
                    if (hadError) {
                      void field.validate("blur");
                    }
                  }}
                  ref={passwordInputRef}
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
            <Button busy={isSubmitting} className="mt-2 w-full md:h-10" type="submit" variant="go">
              Sign in
            </Button>
          )}
        </form.Subscribe>
      </form>

      <p className="border-rule text-graphite border-t pt-5 text-sm">
        New to Kora?{" "}
        <Link
          className="text-ink font-medium underline-offset-4 hover:underline"
          search={redirectTo ? { redirect: redirectTo } : {}}
          to="/signup"
        >
          Create an account
        </Link>
      </p>
    </div>
  );
}
