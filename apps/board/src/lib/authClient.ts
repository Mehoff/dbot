import { createAuthClient } from "better-auth/react";

/** Browser side of Better Auth (same origin, so no baseURL). */
export const authClient = createAuthClient();
