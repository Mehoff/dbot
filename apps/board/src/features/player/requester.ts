import type { Actor } from "@hovorylka/shared";

/** Who to show for a queue item. Autoplay's songs (F22) carry the person whose song they follow. */
export function requester({ origin, displayName, avatarUrl }: Actor): {
  name: string;
  avatarUrl?: string;
} {
  return origin === "autoplay" ? { name: "Autoplay" } : { name: displayName, avatarUrl };
}
