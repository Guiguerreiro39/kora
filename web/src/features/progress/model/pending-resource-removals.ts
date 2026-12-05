import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import * as React from "react";

const EMPTY_SET: ReadonlySet<string> = new Set();

interface PendingRemovalStore {
  byStep: Map<string, ReadonlySet<string>>;
  listeners: Set<() => void>;
}

const stores = new WeakMap<QueryClient, PendingRemovalStore>();

function notifyListeners(store: PendingRemovalStore): void {
  for (const listener of store.listeners) {
    listener();
  }
}

function getStore(queryClient: QueryClient): PendingRemovalStore {
  let store = stores.get(queryClient);
  if (!store) {
    store = {
      byStep: new Map(),
      listeners: new Set(),
    };
    const createdStore = store;
    queryClient.getQueryCache().subscribe((event) => {
      if (event.type === "removed" && queryClient.getQueryCache().getAll().length === 0) {
        if (createdStore.byStep.size > 0) {
          createdStore.byStep.clear();
          notifyListeners(createdStore);
        }
      }
    });
    stores.set(queryClient, store);
  }
  return store;
}

export function isResourcePendingRemoval(
  queryClient: QueryClient,
  stepId: string,
  resourceId: string,
): boolean {
  return getStore(queryClient).byStep.get(stepId)?.has(resourceId) ?? false;
}

/**
 * Records a Resource as optimistically removed for a Step during the 5s Undo window.
 * Returns false if it is already marked pending so callers never issue duplicate DELETEs.
 */
export function markResourcePendingRemoval(
  queryClient: QueryClient,
  stepId: string,
  resourceId: string,
): boolean {
  const store = getStore(queryClient);
  const current = store.byStep.get(stepId);
  if (current?.has(resourceId)) {
    return false;
  }
  const next = new Set(current);
  next.add(resourceId);
  store.byStep.set(stepId, next);
  notifyListeners(store);
  return true;
}

export function clearResourcePendingRemoval(
  queryClient: QueryClient,
  stepId: string,
  resourceId: string,
): void {
  const store = getStore(queryClient);
  const current = store.byStep.get(stepId);
  if (!current?.has(resourceId)) {
    return;
  }
  const next = new Set(current);
  next.delete(resourceId);
  if (next.size === 0) {
    store.byStep.delete(stepId);
  } else {
    store.byStep.set(stepId, next);
  }
  notifyListeners(store);
}

export function usePendingRemovedResourceIds(stepId: string): ReadonlySet<string> {
  const queryClient = useQueryClient();

  const subscribe = React.useCallback(
    (onStoreChange: () => void) => {
      const store = getStore(queryClient);
      store.listeners.add(onStoreChange);
      return () => {
        store.listeners.delete(onStoreChange);
      };
    },
    [queryClient],
  );

  const getSnapshot = React.useCallback(
    () => getStore(queryClient).byStep.get(stepId) ?? EMPTY_SET,
    [queryClient, stepId],
  );

  return React.useSyncExternalStore(subscribe, getSnapshot, () => EMPTY_SET);
}
