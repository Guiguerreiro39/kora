import { useQueryClient } from "@tanstack/react-query";
import { defineContract, useEffectMutation, useEffectQuery } from "@/shared/api/contracts";
import {
  deleteApiV1PathsPathId,
  getGetApiV1HomeQueryKey,
  getGetApiV1PathsPathIdQueryKey,
  getGetApiV1PathsQueryKey,
  getGetApiV1PathsQueryOptions,
  patchApiV1PathsPathId,
} from "@/shared/api/generated/endpoints";
import {
  DeleteApiV1PathsPathId200Response,
  GetApiV1Paths200Response,
  PatchApiV1PathsPathId200Response,
} from "@/shared/api/generated/schemas";

export const getArchivedPathsContract = defineContract({
  operation: "GetApiV1Paths",
  path: "/api/v1/paths?status=archived",
  dataSchema: GetApiV1Paths200Response,
});

export const unarchivePathContract = defineContract({
  operation: "PatchApiV1PathsPathId",
  path: "/api/v1/paths/{pathId}",
  dataSchema: PatchApiV1PathsPathId200Response,
});

export const deleteArchivedPathContract = defineContract({
  operation: "DeleteApiV1PathsPathId",
  path: "/api/v1/paths/{pathId}",
  dataSchema: DeleteApiV1PathsPathId200Response,
});

export function useArchivedPaths() {
  return useEffectQuery(
    getGetApiV1PathsQueryOptions({ status: "archived" }),
    getArchivedPathsContract,
  );
}

export function useUnarchivePath() {
  const queryClient = useQueryClient();

  return useEffectMutation(
    {
      mutationFn: (pathId: string) => patchApiV1PathsPathId(pathId, { status: "active" }),
      onSuccess: async (updated, pathId) => {
        queryClient.setQueryData(getGetApiV1PathsPathIdQueryKey(pathId), updated);
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: getGetApiV1PathsQueryKey() }),
          queryClient.invalidateQueries({ queryKey: getGetApiV1HomeQueryKey() }),
        ]);
      },
    },
    unarchivePathContract,
  );
}

function isPathSubtreeQuery(queryKey: readonly unknown[], pathId: string): boolean {
  const key = queryKey[0];
  return (
    typeof key === "string" &&
    (key === `/api/v1/paths/${pathId}` || key.startsWith(`/api/v1/paths/${pathId}/`))
  );
}

export function useDeleteArchivedPath() {
  const queryClient = useQueryClient();

  return useEffectMutation(
    {
      mutationFn: (pathId: string) => deleteApiV1PathsPathId(pathId),
      onSuccess: async (_result, pathId) => {
        await queryClient.cancelQueries({
          predicate: (query) => isPathSubtreeQuery(query.queryKey, pathId),
        });
        queryClient.removeQueries({
          predicate: (query) => isPathSubtreeQuery(query.queryKey, pathId),
        });
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: getGetApiV1PathsQueryKey() }),
          queryClient.invalidateQueries({ queryKey: getGetApiV1HomeQueryKey() }),
          queryClient.invalidateQueries({
            predicate: (query) =>
              typeof query.queryKey[0] === "string" &&
              query.queryKey[0].startsWith("/api/v1/paths/") &&
              !isPathSubtreeQuery(query.queryKey, pathId),
          }),
        ]);
      },
    },
    deleteArchivedPathContract,
  );
}
