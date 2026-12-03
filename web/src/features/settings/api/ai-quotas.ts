import { defineContract, useEffectQuery } from "@/shared/api/contracts";
import { getGetApiV1AiQuotasQueryOptions } from "@/shared/api/generated/endpoints";
import { GetApiV1AiQuotas200Response } from "@/shared/api/generated/schemas";

export const getAiQuotasContract = defineContract({
  operation: "GetApiV1AiQuotas",
  path: "/api/v1/ai/quotas",
  dataSchema: GetApiV1AiQuotas200Response,
});

export function useAiQuotas() {
  return useEffectQuery(getGetApiV1AiQuotasQueryOptions(), getAiQuotasContract);
}
