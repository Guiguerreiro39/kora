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
  getGetApiV1HomeQueryKey,
  getGetApiV1PathsPathIdQueryKey,
  getGetApiV1PathsPathIdStepsStepIdQueryKey,
  getGetApiV1PathsQueryKey,
  putApiV1CompletionsStepId,
} from "@/shared/api/generated/endpoints";
import type { CompletionResult } from "@/shared/api/generated/models/completionResult";
import type { PathProgressView } from "@/shared/api/generated/models/pathProgressView";
import type { StepDetailView } from "@/shared/api/generated/models/stepDetailView";
import type { StepView } from "@/shared/api/generated/models/stepView";
import { DEFAULT_TIME_ZONE } from "@/shared/lib/format";

const COMPLETION_MUTATION_KEY = ["completion"] as const;
const skippedSuccess = new WeakSet<QueryClient>();

export interface CompletionActions {
  tick: (
    stepId: string,
    options?: { completedAt?: string; fromHome?: boolean; override?: boolean },
  ) => void;
  untick: (stepId: string) => void;
  undo: () => void;
  retry: () => void;
}

interface CompletionMutationVariables {
  action: "tick" | "untick";
  pathId: string;
  stepId: string;
  completedAt?: string;
  override?: boolean;
  fromHome?: boolean;
  announce: boolean;
}

interface CompletionMutationContext {
  snapshot?: PathProgressView;
  optimistic?: PathProgressView;
  inverse?: (view: PathProgressView) => PathProgressView;
  stepSnapshot?: StepDetailView;
}

function findStepInView(
  view: PathProgressView,
  stepId: string,
): { step: StepView; stepNumber: number } | undefined {
  for (const chapter of view.chapters) {
    const index = chapter.steps.findIndex((entry) => entry.id === stepId);
    if (index >= 0) {
      const step = chapter.steps[index];
      if (step) {
        return { step, stepNumber: index + 1 };
      }
    }
  }
  return undefined;
}

function updateStepDetailOptimistically(
  detail: StepDetailView,
  action: "tick" | "untick",
  at: string | null,
  override: boolean,
): StepDetailView {
  const step = detail.step;
  if (action === "tick") {
    if (step.completedAt !== null || step.lockState === "locked") {
      return detail;
    }
    if (step.completionMode === "quiz" && !override) {
      return detail;
    }
    return {
      ...detail,
      chapter: {
        ...detail.chapter,
        done: detail.chapter.done + 1,
      },
      step: {
        ...step,
        completedAt: at,
        completionMethod: step.completionMode === "quiz" ? "override" : "manual",
        lockState: "unlocked",
      },
    };
  }

  if (step.completedAt === null || step.completionMethod === "quiz") {
    return detail;
  }
  return {
    ...detail,
    chapter: {
      ...detail.chapter,
      done: Math.max(0, detail.chapter.done - 1),
    },
    step: {
      ...step,
      completedAt: null,
      completionMethod: null,
    },
  };
}

function invalidateRelatedPathQueries(queryClient: QueryClient, currentPathId: string) {
  const currentPathKey = `/api/v1/paths/${currentPathId}`;
  void queryClient.invalidateQueries({
    predicate: (query) => {
      if (!Array.isArray(query.queryKey) || typeof query.queryKey[0] !== "string") {
        return false;
      }
      const key = query.queryKey[0];
      return key.startsWith("/api/v1/paths/") && key !== currentPathKey;
    },
  });
}

export function useCompletionActions(pathId?: string): CompletionActions {
  const queryClient = useQueryClient();
  const feedback = useSessionFeedback();
  const feedbackRef = React.useRef(feedback);

  React.useEffect(() => {
    feedbackRef.current = feedback;
  }, [feedback]);

  const run = React.useCallback(
    (variables: CompletionMutationVariables) => {
      const pathKey = getGetApiV1PathsPathIdQueryKey(variables.pathId);
      const stepDetailKey = getGetApiV1PathsPathIdStepsStepIdQueryKey(
        variables.pathId,
        variables.stepId,
      );
      const listKey = getGetApiV1PathsQueryKey();
      const observer = new MutationObserver<
        CompletionResult,
        unknown,
        CompletionMutationVariables,
        CompletionMutationContext | undefined
      >(queryClient, {
        mutationKey: [...COMPLETION_MUTATION_KEY, variables.stepId],
        scope: { id: variables.stepId },
        gcTime: 0,
        mutationFn: ({ action, stepId, completedAt, override }) => {
          if (action === "tick") {
            return putApiV1CompletionsStepId(stepId, {
              ...(completedAt !== undefined ? { completedAt } : {}),
              ...(override ? { override: true } : {}),
            });
          }
          return deleteApiV1CompletionsStepId(stepId);
        },
        onMutate: async ({
          action,
          pathId: targetPathId,
          stepId,
          completedAt,
          override,
          announce,
        }) => {
          await queryClient.cancelQueries({ queryKey: pathKey });
          await queryClient.cancelQueries({ queryKey: stepDetailKey });

          const snapshot = queryClient.getQueryData<PathProgressView>(pathKey);
          const stepSnapshot = queryClient.getQueryData<StepDetailView>(stepDetailKey);
          const foundInPath = snapshot ? findStepInView(snapshot, stepId) : undefined;
          const step = foundInPath?.step ?? stepSnapshot?.step;
          const stepNumber = foundInPath?.stepNumber ?? stepSnapshot?.step.number;

          if (!step || stepNumber === undefined) {
            return undefined;
          }

          const timeZone =
            queryClient.getQueryData<AuthEnvelope | null>(["auth", "session"])?.user.timezone ??
            DEFAULT_TIME_ZONE;

          if (action === "tick") {
            const at = completedAt ?? new Date().toISOString();
            let optimistic: PathProgressView | undefined;
            let streakCurrent: number | undefined;

            if (snapshot) {
              const next = applyTick(snapshot, stepId, at, timeZone, Boolean(override));
              optimistic = queryClient.setQueryData<PathProgressView>(pathKey, next);
              const streakChanged =
                next.streak.current !== snapshot.streak.current ||
                next.streak.thisWeekCounted !== snapshot.streak.thisWeekCounted;
              if (streakChanged) {
                streakCurrent = next.streak.current;
              }
            }

            if (stepSnapshot) {
              queryClient.setQueryData<StepDetailView>(
                stepDetailKey,
                updateStepDetailOptimistically(stepSnapshot, "tick", at, Boolean(override)),
              );
            }

            if (announce) {
              feedbackRef.current.ticked(
                streakCurrent !== undefined
                  ? {
                      pathId: targetPathId,
                      stepId,
                      stepNumber,
                      xp: step.xp,
                      streakCurrent,
                    }
                  : { pathId: targetPathId, stepId, stepNumber, xp: step.xp },
              );
            }

            return {
              snapshot,
              optimistic,
              stepSnapshot,
              inverse: (view: PathProgressView) => applyUntick(view, stepId, timeZone),
            };
          }

          const previousCompletedAt = step.completedAt;
          const needsOverrideOnUndo =
            step.completionMethod === "override" || step.completionMode === "quiz";
          let optimistic: PathProgressView | undefined;

          if (snapshot) {
            optimistic = queryClient.setQueryData<PathProgressView>(
              pathKey,
              applyUntick(snapshot, stepId, timeZone),
            );
          }

          if (stepSnapshot) {
            queryClient.setQueryData<StepDetailView>(
              stepDetailKey,
              updateStepDetailOptimistically(stepSnapshot, "untick", null, false),
            );
          }

          if (announce && previousCompletedAt) {
            feedbackRef.current.unticked({
              pathId: targetPathId,
              stepId,
              stepNumber,
              previousCompletedAt,
              ...(needsOverrideOnUndo ? { override: true } : {}),
            });
          }

          return {
            snapshot,
            optimistic,
            stepSnapshot,
            inverse: previousCompletedAt
              ? (view: PathProgressView) =>
                  applyTick(view, stepId, previousCompletedAt, timeZone, needsOverrideOnUndo)
              : undefined,
          };
        },
        onError: (
          _error,
          { action, pathId: targetPathId, stepId, completedAt, override, fromHome },
          context,
        ) => {
          feedbackRef.current.failed({
            action,
            pathId: targetPathId,
            stepId,
            ...(completedAt !== undefined ? { completedAt } : {}),
            ...(override ? { override: true } : {}),
            ...(fromHome ? { fromHome: true } : {}),
          });

          const onlyPending = queryClient.isMutating({ mutationKey: COMPLETION_MUTATION_KEY }) <= 1;
          const onlyPendingForStep =
            queryClient.isMutating({ mutationKey: [...COMPLETION_MUTATION_KEY, stepId] }) <= 1;

          if (context) {
            if (context.snapshot) {
              const current = queryClient.getQueryData<PathProgressView>(pathKey);
              if (onlyPending && current === context.optimistic) {
                queryClient.setQueryData<PathProgressView>(pathKey, context.snapshot);
              } else if (context.inverse && current) {
                queryClient.setQueryData<PathProgressView>(pathKey, context.inverse(current));
              } else if (onlyPending) {
                queryClient.setQueryData<PathProgressView>(pathKey, context.snapshot);
              }
            }
            if (context.stepSnapshot && onlyPendingForStep) {
              queryClient.setQueryData<StepDetailView>(stepDetailKey, context.stepSnapshot);
            }
          }

          if (onlyPending) {
            skippedSuccess.delete(queryClient);
            void queryClient.invalidateQueries({ queryKey: pathKey });
            void queryClient.invalidateQueries({ queryKey: listKey });
            void queryClient.invalidateQueries({ queryKey: getGetApiV1HomeQueryKey() });
            invalidateRelatedPathQueries(queryClient, targetPathId);
          } else {
            skippedSuccess.add(queryClient);
          }
        },
        onSuccess: (result, { action, pathId: targetPathId, stepId, announce, fromHome }) => {
          if (announce && fromHome && action === "tick" && result.newlyEarnedBadgeIds.length > 0) {
            feedbackRef.current.badgesUnlocked({ stepId, badgeIds: result.newlyEarnedBadgeIds });
          }
          if (queryClient.isMutating({ mutationKey: COMPLETION_MUTATION_KEY }) <= 1) {
            const hadConcurrentSettlement = skippedSuccess.delete(queryClient);
            if (hadConcurrentSettlement) {
              void queryClient.invalidateQueries({ queryKey: pathKey });
            } else {
              queryClient.setQueryData<PathProgressView>(pathKey, result.view);
            }
            void queryClient.invalidateQueries({ queryKey: listKey });
            void queryClient.invalidateQueries({ queryKey: getGetApiV1HomeQueryKey() });
            invalidateRelatedPathQueries(queryClient, targetPathId);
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
    (
      stepId: string,
      options?: { completedAt?: string; fromHome?: boolean; override?: boolean },
    ) => {
      if (!pathId) return;
      run({
        action: "tick",
        pathId,
        stepId,
        completedAt: options?.completedAt,
        override: options?.override,
        fromHome: options?.fromHome,
        announce: true,
      });
    },
    [pathId, run],
  );

  const untick = React.useCallback(
    (stepId: string) => {
      if (!pathId) return;
      run({ action: "untick", pathId, stepId, announce: true });
    },
    [pathId, run],
  );

  const undo = React.useCallback(() => {
    const pendingUndo = feedbackRef.current.hud?.undo;
    if (!pendingUndo || pendingUndo.action === "custom") {
      return;
    }
    feedbackRef.current.dismissHud();
    feedbackRef.current.clearJust();
    if (pendingUndo.action === "tick") {
      run({
        action: "tick",
        pathId: pendingUndo.pathId,
        stepId: pendingUndo.stepId,
        completedAt: pendingUndo.completedAt,
        override: pendingUndo.override,
        announce: false,
      });
    } else {
      run({
        action: "untick",
        pathId: pendingUndo.pathId,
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
      pathId: currentFailure.pathId,
      stepId: currentFailure.stepId,
      completedAt: currentFailure.completedAt,
      override: currentFailure.override,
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
