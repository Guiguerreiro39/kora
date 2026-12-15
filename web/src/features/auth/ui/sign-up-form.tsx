import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useRouter } from "@tanstack/react-router";
import { Schema } from "effect";
import * as React from "react";
import { useAuthConfig } from "@/features/auth/api/auth-config";
import { authClient } from "@/features/auth/api/client";
import { invalidateAuthSession } from "@/features/auth/api/session";
import {
  AuthEmailSchema,
  AuthNameSchema,
  parseRedirectTarget,
  SignUpPasswordSchema,
  SignUpSchema,
} from "@/features/auth/model/schemas";
import { PasswordInput } from "@/features/auth/ui/password-input";
import { detectBrowserTimeZone } from "@/shared/lib/timezone";
import { Button } from "@/shared/ui/button";
import { useAppForm } from "@/shared/ui/form";
import { Input } from "@/shared/ui/input";

const NAME_VALIDATOR = Schema.standardSchemaV1(AuthNameSchema);
const EMAIL_VALIDATOR = Schema.standardSchemaV1(AuthEmailSchema);
const PASSWORD_VALIDATOR = Schema.standardSchemaV1(SignUpPasswordSchema);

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

  const nameInputRef = React.useRef<HTMLInputElement>(null);
  const emailInputRef = React.useRef<HTMLInputElement>(null);
  const passwordInputRef = React.useRef<HTMLInputElement>(null);
  const inviteInputRef = React.useRef<HTMLInputElement>(null);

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
    onSubmitInvalid: ({ formApi }) => {
      const meta = formApi.state.fieldMeta;
      if ((meta.name?.errors?.length ?? 0) > 0) {
        nameInputRef.current?.focus();
      } else if ((meta.email?.errors?.length ?? 0) > 0) {
        emailInputRef.current?.focus();
      } else if ((meta.password?.errors?.length ?? 0) > 0) {
        passwordInputRef.current?.focus();
      } else if ((meta.inviteCode?.errors?.length ?? 0) > 0) {
        inviteInputRef.current?.focus();
      }
    },
    onSubmit: async ({ value }) => {
      setServerError(null);
      setInviteError(null);

      const trimmedInvite = value.inviteCode.trim();
      if (inviteCodeRequired && trimmedInvite.length === 0) {
        setInviteError("Please enter your invite code.");
        inviteInputRef.current?.focus();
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
      const target = parseRedirectTarget(redirectTo);
      // biome-ignore lint/suspicious/noExplicitAny: Dynamic validated redirect target
      await navigate(target as any);
    },
  });

  return (
    <div className="w-full space-y-6">
      <div className="space-y-1.5">
        <h1 className="text-ink text-[28px] leading-[34px] font-semibold tracking-[-0.03em] text-balance">
          Create account
        </h1>
        <p className="text-graphite text-[15px] leading-[22px] text-pretty">
          Start tracking your learning Paths in Kora.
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
          name="name"
          validators={{
            onBlur: NAME_VALIDATOR,
            onSubmit: NAME_VALIDATOR,
          }}
        >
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
                  className="bg-paper-2 border-rule focus:border-accent"
                  id={nameId}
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
                  ref={nameInputRef}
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
            const errorText = firstError(field.state.meta.errors);
            return (
              <div className="grid gap-1.5">
                <label className="text-ink text-sm font-medium" htmlFor={passwordId}>
                  Password
                </label>
                <PasswordInput
                  aria-describedby={errorText ? passwordErrorId : undefined}
                  aria-invalid={Boolean(errorText)}
                  autoComplete="new-password"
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
                  <p className="text-alarm text-sm" id={passwordErrorId}>
                    {errorText}
                  </p>
                ) : null}
              </div>
            );
          }}
        </form.Field>

        {inviteCodeRequired ? (
          <form.Field
            name="inviteCode"
            validators={{
              onBlur: ({ value }) => {
                if (inviteCodeRequired && value.trim().length === 0) {
                  return "Please enter your invite code.";
                }
                return undefined;
              },
              onSubmit: ({ value }) => {
                if (inviteCodeRequired && value.trim().length === 0) {
                  return "Please enter your invite code.";
                }
                return undefined;
              },
            }}
          >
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
                    autoCapitalize="none"
                    autoComplete="off"
                    autoCorrect="off"
                    className="bg-paper-2 border-rule focus:border-accent"
                    id={inviteId}
                    name={field.name}
                    onBlur={field.handleBlur}
                    onChange={(e) => {
                      if (inviteError) setInviteError(null);
                      if (serverError) setServerError(null);
                      const hadError = field.state.meta.errors.length > 0;
                      field.handleChange(e.target.value);
                      if (hadError) {
                        void field.validate("blur");
                      }
                    }}
                    ref={inviteInputRef}
                    spellCheck={false}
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
            <Button busy={isSubmitting} className="mt-2 w-full md:h-10" type="submit" variant="go">
              Create account
            </Button>
          )}
        </form.Subscribe>
      </form>

      <p className="border-rule text-graphite border-t pt-5 text-sm">
        Already have an account?{" "}
        <Link
          className="text-ink font-medium underline-offset-4 hover:underline"
          search={redirectTo ? { redirect: redirectTo } : {}}
          to="/login"
        >
          Sign in
        </Link>
      </p>
    </div>
  );
}
