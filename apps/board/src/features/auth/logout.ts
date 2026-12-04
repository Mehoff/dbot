"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/server/auth/auth";
import { getSessionUser } from "@/server/auth/session";
import { services } from "@/server/services";

/** Ends the session and drops the cached guild list. */
export async function logout(): Promise<void> {
  const user = await getSessionUser();
  if (user) await services().userGuilds.forget(user.id);
  await auth().api.signOut({ headers: await headers() });
  redirect("/");
}
