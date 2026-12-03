import {
  MutationObserver,
  type QueryClient,
  useIsMutating,
  useQueryClient,
} from "@tanstack/react-query";
import * as React from "react";
import type { AuthEnvelope } from "@/features/auth/api/session";
import { applyTick, applyUntick } from "@/features/progress/model/optimistic";
import { useSessionFeedback } from "@/features/progress/model/session-feedback";
import {
  deleteApiV1CompletionsStepId,
  getGetApiV1ProgressQueryKey,
  putApiV1CompletionsStepId,
} from "@/shared/api/generated/endpoints";
import type { CompletionResult } from "@/shared/api/generated/models/completionResult";
import type { ProgressView } from "@/shared/api/generated/models/progressView";
import type { StepView } from "@/shared/api/generated/models/stepView";
import { DEFAULT_TIME_ZONE } from "@/shared/lib/format";

const COMPLETION_MUTATION_KEY = ["completion"] as const;
const skippedSuccess = new WeakSet<QueryClient>();

export interface CompletionActions {
  tick: (stepId: string, options?: { completedAt?: string; fromHome?: boolean }) => void;
  untick: (stepId: string) => void;
  undo: () => void;
  retry: () => void;
}

interface CompletionMutationVariables {
  action: "tick" | "untick";
  stepId: string;
  completedAt?: string;
  fromHome?: boolean;
  announce: boolean;
}

interface CompletionMutationContext {
  snapshot: ProgressView;
  optimistic: ProgressView | undefined;
  inverse?: (view: ProgressView) => ProgressView;
}

function findStepInView(
  view: ProgressView,
  stepId: string,
): { step: StepView; stepNumber: number } | undefined {
  for (const phase of view.phases) {
    const index = phase.steps.findIndex((entry) => entry.id === stepId);
    if (index >= 0) {
      const step = phase.steps[index];
      if (step) {
        return { step, stepNumber: index + 1 };
      }
    }
  }
  return undefined;
}

export function useCompletionActions(): CompletionActions {
  const queryClient = useQueryClient();
  const feedback = useSessionFeedback();
  const feedbackRef = React.useRef(feedback);

  React.useEffect(() => {
    feedbackRef.current = feedback;
  }, [feedback]);

  const run = React.useCallback(
    (variables: CompletionMutationVariables) => {
      const progressKey = getGetApiV1ProgressQueryKey();
      const observer = new MutationObserver<
        CompletionResult,
        unknown,
        CompletionMutationVariables,
        CompletionMutationContext | undefined
      >(queryClient, {
        mutationKey: [...COMPLETION_MUTATION_KEY, variables.stepId],
        scope: { id: variables.stepId },
        gcTime: 0,
        mutationFn: ({ action, stepId, completedAt }) => {
          if (action === "tick") {
            return putApiV1CompletionsStepId(stepId, completedAt ? { completedAt } : {});
          }
          return deleteApiV1CompletionsStepId(stepId);
        },
        onMutate: async ({ action, stepId, completedAt, announce }) => {
          await queryClient.cancelQueries({ queryKey: progressKey });
          const snapshot = queryClient.getQueryData<ProgressView>(progressKey);
          if (!snapshot) {
            return undefined;
          }

          const found = findStepInView(snapshot, stepId);
          if (!found) {
            return undefined;
          }

          const { step, stepNumber } = found;
          const timeZone =
            queryClient.getQueryData<AuthEnvelope | null>(["auth", "session"])?.user.timezone ??
            DEFAULT_TIME_ZONE;

          if (action === "tick") {
            const at = completedAt ?? new Date().toISOString();
            const next = applyTick(snapshot, stepId, at, timeZone);
            const optimistic = queryClient.setQueryData<ProgressView>(progressKey, next);
            if (announce) {
              const streakChanged =
                next.streak.current !== snapshot.streak.current ||
                next.streak.thisWeekCounted !== snapshot.streak.thisWeekCounted;
              feedbackRef.current.ticked(
                streakChanged
                  ? { stepId, stepNumber, xp: step.xp, streakCurrent: next.streak.current }
                  : { stepId, stepNumber, xp: step.xp },
              );
            }
            return {
              snapshot,
              optimistic,
              inverse: (view: ProgressView) => applyUntick(view, stepId, timeZone),
            };
          }

          const previousCompletedAt = step.completedAt;
          const optimistic = queryClient.setQueryData<ProgressView>(
            progressKey,
            applyUntick(snapshot, stepId, timeZone),
          );
          if (announce && previousCompletedAt) {
            feedbackRef.current.unticked({ stepId, stepNumber, previousCompletedAt });
          }
          return {
            snapshot,
            optimistic,
            inverse: previousCompletedAt
              ? (view: ProgressView) => applyTick(view, stepId, previousCompletedAt, timeZone)
              : undefined,
          };
        },
        onError: (_error, { action, stepId, completedAt, fromHome }, context) => {
          feedbackRef.current.failed({
            action,
            stepId,
            ...(completedAt !== undefined ? { completedAt } : {}),
            ...(fromHome ? { fromHome: true } : {}),
          });

          const onlyPending = queryClient.isMutating({ mutationKey: COMPLETION_MUTATION_KEY }) <= 1;

          if (context) {
            const current = queryClient.getQueryData<ProgressView>(progressKey);
            if (onlyPending && current === context.optimistic) {
              queryClient.setQueryData<ProgressView>(progressKey, context.snapshot);
            } else if (context.inverse && current) {
              queryClient.setQueryData<ProgressView>(progressKey, context.inverse(current));
            } else if (onlyPending) {
              queryClient.setQueryData<ProgressView>(progressKey, context.snapshot);
            }
          }

          if (onlyPending) {
            skippedSuccess.delete(queryClient);
            void queryClient.invalidateQueries({ queryKey: progressKey });
          } else {
            skippedSuccess.add(queryClient);
          }
        },
        onSuccess: (result, { action, stepId, announce, fromHome }) => {
          if (announce && fromHome && action === "tick" && result.newlyEarnedBadgeIds.length > 0) {
            feedbackRef.current.badgesUnlocked({ stepId, badgeIds: result.newlyEarnedBadgeIds });
          }
          if (queryClient.isMutating({ mutationKey: COMPLETION_MUTATION_KEY }) <= 1) {
            queryClient.setQueryData<ProgressView>(progressKey, result.view);
            if (skippedSuccess.delete(queryClient)) {
              void queryClient.invalidateQueries({ queryKey: progressKey });
            }
          } else {
            skippedSuccess.add(queryClient);
          }
        },
      });

      void observer
        .mutate(variables)
        .catch(() => undefined)
        .finally(() => {
          observer.reset();
        });
    },
    [queryClient],
  );

  const tick = React.useCallback(
    (stepId: string, options?: { completedAt?: string; fromHome?: boolean }) => {
      run({
        action: "tick",
        stepId,
        completedAt: options?.completedAt,
        fromHome: options?.fromHome,
        announce: true,
      });
    },
    [run],
  );

  const untick = React.useCallback(
    (stepId: string) => {
      run({ action: "untick", stepId, announce: true });
    },
    [run],
  );

  const undo = React.useCallback(() => {
    const pendingUndo = feedbackRef.current.hud?.undo;
    if (!pendingUndo) {
      return;
    }
    feedbackRef.current.dismissHud();
    feedbackRef.current.clearJust();
    if (pendingUndo.action === "tick") {
      run({
        action: "tick",
        stepId: pendingUndo.stepId,
        completedAt: pendingUndo.completedAt,
        announce: false,
      });
    } else {
      run({
        action: "untick",
        stepId: pendingUndo.stepId,
        announce: false,
      });
    }
  }, [run]);

  const retry = React.useCallback(() => {
    const currentFailure = feedbackRef.current.failure;
    if (!currentFailure) {
      return;
    }
    feedbackRef.current.clearFailure();
    run({
      action: currentFailure.action,
      stepId: currentFailure.stepId,
      completedAt: currentFailure.completedAt,
      fromHome: currentFailure.fromHome,
      announce: true,
    });
  }, [run]);

  return React.useMemo(() => ({ tick, untick, undo, retry }), [tick, untick, undo, retry]);
}

export function useIsStepSaving(stepId: string): boolean {
  return useIsMutating({ mutationKey: [...COMPLETION_MUTATION_KEY, stepId] }) > 0;
}

export function useIsAnyCompletionSaving(): boolean {
  return useIsMutating({ mutationKey: COMPLETION_MUTATION_KEY }) > 0;
}
