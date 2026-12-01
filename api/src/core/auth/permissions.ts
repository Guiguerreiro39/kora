export const RBAC_STATEMENTS = {
  user: [
    "create",
    "list",
    "set-role",
    "ban",
    "impersonate",
    "impersonate-admins",
    "delete",
    "set-password",
    "set-email",
    "get",
    "update",
  ],
  session: ["list", "revoke", "delete"],
} as const;

export const ROLE_STATEMENTS = {
  user: {
    user: [],
    session: [],
  },
  admin: {
    user: [
      "create",
      "list",
      "set-role",
      "ban",
      "impersonate",
      "delete",
      "set-password",
      "set-email",
      "get",
      "update",
    ],
    session: ["list", "revoke", "delete"],
  },
} as const;

export type AppRole = keyof typeof ROLE_STATEMENTS;
export type RbacResource = keyof typeof RBAC_STATEMENTS;
export type RbacPermissionMap = {
  [K in RbacResource]?: Array<(typeof RBAC_STATEMENTS)[K][number]>;
};
