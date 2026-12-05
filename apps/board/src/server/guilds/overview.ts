import "server-only";
import { cache } from "react";
import { requireSession, withDiscordLogin } from "../auth/session.ts";
import { services } from "../services.ts";

/** The logged-in user and their overview, once per request (the shell and the page both need it). */
export const loadOverview = cache(async () => {
  const user = await requireSession();
  const overview = await withDiscordLogin(() => services().overview.load(user));
  return { user, overview };
});
