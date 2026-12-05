import type { Actor } from "@hovorylka/shared";
import type { Interaction } from "discord.js";

/** The same `Actor` shape the bridge sends, so PlayerController sees one input type. */
export function actorOf(interaction: Interaction): Actor {
  const { user, member } = interaction;
  const displayName =
    (member && "displayName" in member ? member.displayName : null) ?? user.displayName;
  return { userId: user.id, displayName, avatarUrl: user.displayAvatarURL(), origin: "discord" };
}
