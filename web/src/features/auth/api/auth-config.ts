import { defineContract, useEffectQuery } from "@/shared/api/contracts";
import { getGetApiAuthConfigQueryOptions } from "@/shared/api/generated/endpoints";
import { GetApiAuthConfig200Response } from "@/shared/api/generated/schemas";

export const authConfigContract = defineContract({
  operation: "GetApiAuthConfig",
  path: "/api/auth/config",
  dataSchema: GetApiAuthConfig200Response,
});

export function useAuthConfig() {
  return useEffectQuery(
    {
      ...getGetApiAuthConfigQueryOptions(),
      staleTime: 5 * 60 * 1000,
    },
    authConfigContract,
  );
}
