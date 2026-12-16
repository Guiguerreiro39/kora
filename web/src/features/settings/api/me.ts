import { useQueryClient } from "@tanstack/react-query";
import { invalidateAuthSession } from "@/features/auth/api/session";
import { defineContract, useEffectMutation, useEffectQuery } from "@/shared/api/contracts";
import {
  getGetApiV1HomeQueryKey,
  getGetApiV1MeQueryKey,
  getGetApiV1MeQueryOptions,
  getGetApiV1PathsQueryKey,
  patchApiV1Me,
} from "@/shared/api/generated/endpoints";
import { GetApiV1Me200Response, PatchApiV1Me200Response } from "@/shared/api/generated/schemas";

export const getMeContract = defineContract({
  operation: "GetApiV1Me",
  path: "/api/v1/me",
  dataSchema: GetApiV1Me200Response,
});

export const patchMeContract = defineContract({
  operation: "PatchApiV1Me",
  path: "/api/v1/me",
  dataSchema: PatchApiV1Me200Response,
});

export function useLearnerProfile() {
  return useEffectQuery(getGetApiV1MeQueryOptions(), getMeContract);
}

export function useUpdateLearnerTimezone() {
  const queryClient = useQueryClient();

  return useEffectMutation(
    {
      mutationFn: (timezone: string) => patchApiV1Me({ timezone }),
      onSuccess: async (updated) => {
        queryClient.setQueryData(getGetApiV1MeQueryKey(), updated);
        await Promise.all([
          invalidateAuthSession(queryClient),
          queryClient.invalidateQueries({ queryKey: getGetApiV1PathsQueryKey() }),
          queryClient.invalidateQueries({ queryKey: getGetApiV1HomeQueryKey() }),
          queryClient.invalidateQueries({
            predicate: (query) =>
              typeof query.queryKey[0] === "string" &&
              query.queryKey[0].startsWith("/api/v1/paths/"),
          }),
        ]);
      },
    },
    patchMeContract,
  );
}
