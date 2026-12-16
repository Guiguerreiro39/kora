import type { Schema } from "effect";
import { defineContract, useEffectQuery } from "@/shared/api/contracts";
import { getGetApiV1HomeQueryOptions } from "@/shared/api/generated/endpoints";
import { GetApiV1Home200Response } from "@/shared/api/generated/schemas";

export type HomeData = Schema.Schema.Type<typeof GetApiV1Home200Response>;
export type HomeContinueStudyingData = NonNullable<HomeData["continueStudying"]>;
export type HomeClosestBadgeData = NonNullable<HomeData["closestBadge"]>;
export type HomePathSummaryData = HomeData["paths"][number];
export type HomeAttentionData = HomeData["attention"];
export type HomeFailedQuizAttentionData = HomeAttentionData["failedQuizzes"][number];
export type HomePendingChapterSummaryAttentionData =
  HomeAttentionData["pendingChapterSummaries"][number];
export type HomeRecentActivityItemData = HomeData["recentActivity"][number];

export const getHomeContract = defineContract({
  operation: "GetApiV1Home",
  path: "/api/v1/home",
  dataSchema: GetApiV1Home200Response,
});

export function useLearnerHome() {
  return useEffectQuery(getGetApiV1HomeQueryOptions(), getHomeContract);
}
