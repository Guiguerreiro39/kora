import { useQueryClient } from "@tanstack/react-query";
import { defineContract, useEffectMutation } from "@/shared/api/contracts";
import {
  deleteApiV1PathsPathId,
  getApiV1Paths,
  getGetApiV1HomeQueryKey,
  getGetApiV1PathsPathIdQueryKey,
  getGetApiV1PathsQueryKey,
  patchApiV1PathsPathId,
} from "@/shared/api/generated/endpoints";
import type { PathStatus } from "@/shared/api/generated/models/pathStatus";
import {
  DeleteApiV1PathsPathId200Response,
  PatchApiV1PathsPathId200Response,
} from "@/shared/api/generated/schemas";

export const patchPathStatusContract = defineContract({
  operation: "PatchApiV1PathsPathId",
  path: "/api/v1/paths/{pathId}",
  dataSchema: PatchApiV1PathsPathId200Response,
});

export const deleteActivePathContract = defineContract({
  operation: "DeleteApiV1PathsPathId",
  path: "/api/v1/paths/{pathId}",
  dataSchema: DeleteApiV1PathsPathId200Response,
});

async function refreshActivePathIds(
  queryClient: ReturnType<typeof useQueryClient>,
): Promise<string[]> {
  const activeList = await queryClient.fetchQuery({
    queryKey: getGetApiV1PathsQueryKey(),
    queryFn: () => getApiV1Paths(),
  });
  return activeList.paths.map((item) => item.id);
}

async function syncUpdatedPathCaches(
  queryClient: ReturnType<typeof useQueryClient>,
  pathId: string,
  updated: Awaited<ReturnType<typeof patchApiV1PathsPathId>>,
) {
  queryClient.setQueryData(getGetApiV1PathsPathIdQueryKey(pathId), updated);
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: getGetApiV1PathsQueryKey() }),
    queryClient.invalidateQueries({ queryKey: getGetApiV1HomeQueryKey() }),
    queryClient.invalidateQueries({
      predicate: (query) =>
        typeof query.queryKey[0] === "string" &&
        query.queryKey[0].startsWith("/api/v1/paths/") &&
        query.queryKey[0] !== `/api/v1/paths/${pathId}`,
    }),
  ]);
}

function isPathSubtreeQuery(queryKey: readonly unknown[], pathId: string): boolean {
  const key = queryKey[0];
  return (
    typeof key === "string" &&
    (key === `/api/v1/paths/${pathId}` || key.startsWith(`/api/v1/paths/${pathId}/`))
  );
}

/**
 * Restores an archived Path back to active status using QueryClient directly so HUD Undo
 * continues to work cleanly even after PathLifecycleActions unmounts on navigation.
 */
export async function restoreArchivedPath(
  queryClient: ReturnType<typeof useQueryClient>,
  pathId: string,
) {
  const updated = await patchApiV1PathsPathId(pathId, { status: "active" });
  await syncUpdatedPathCaches(queryClient, pathId, updated);
  return updated;
}

export function useUpdatePathStatus() {
  const queryClient = useQueryClient();

  const mutation = useEffectMutation(
    {
      mutationFn: ({ pathId, status }: { pathId: string; status: PathStatus }) =>
        patchApiV1PathsPathId(pathId, { status }),
      onSuccess: async (updated, { pathId }) => {
        await syncUpdatedPathCaches(queryClient, pathId, updated);
      },
    },
    patchPathStatusContract,
  );

  return {
    ...mutation,
    refreshActivePathIds: () => refreshActivePathIds(queryClient),
  };
}

export function useDeletePath() {
  const queryClient = useQueryClient();

  const mutation = useEffectMutation(
    {
      mutationFn: (pathId: string) => deleteApiV1PathsPathId(pathId),
      onSuccess: async (_result, pathId) => {
        await queryClient.cancelQueries({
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
    deleteActivePathContract,
  );

  return {
    ...mutation,
    refreshActivePathIds: () => refreshActivePathIds(queryClient),
    removeDeletedPathQueries: (pathId: string) => {
      queryClient.removeQueries({
        predicate: (query) => isPathSubtreeQuery(query.queryKey, pathId),
      });
    },
  };
}
