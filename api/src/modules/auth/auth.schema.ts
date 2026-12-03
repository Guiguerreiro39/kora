import { z } from "@hono/zod-openapi";

import { isValidIanaTimeZone } from "@/core/timezone";

export const AuthConfigSchema = z.object({
  inviteCodeRequired: z.boolean(),
});

export const MeSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.email(),
  emailVerified: z.boolean(),
  image: z.string().nullable(),
  timezone: z.string(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const PatchMeSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  image: z.string().trim().min(1).max(2048).nullable().optional(),
  timezone: z.string().trim().refine(isValidIanaTimeZone, {
    message: "Must be a valid IANA timezone",
  }).optional(),
}).refine(
  data => data.name !== undefined || data.image !== undefined || data.timezone !== undefined,
  { message: "At least one field must be provided" },
);

export type AuthConfigDto = z.infer<typeof AuthConfigSchema>;
export type MeDto = z.infer<typeof MeSchema>;
export type PatchMeDto = z.infer<typeof PatchMeSchema>;
