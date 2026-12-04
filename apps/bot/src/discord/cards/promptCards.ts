import { ActionRowBuilder, ButtonBuilder, ButtonStyle, subtext } from "discord.js";
import type { UrlShape } from "../../music/sources/MusicSource.ts";
import { buildCustomId } from "../components/customId.ts";
import { type Card, container, noticeCard, textDisplay } from "./card.ts";

export const PROMPT_PREFIX = "play";

/** F14: "whole playlist or just this video?" for a link that carries a playlist. */
export function playlistPromptCard(promptId: string, shape: UrlShape): Card {
  // A bare playlist link has no video of its own: "just one" means its first track.
  const single = shape === "playlist" ? "Just the first track" : "Just this video";
  return [
    container("brand")
      .addTextDisplayComponents(
        textDisplay(
          `📃 This link is part of a playlist. Add the whole playlist?\n${subtext("Only you can see this. It expires in a minute.")}`,
        ),
      )
      .addActionRowComponents(
        new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder()
            .setCustomId(buildCustomId(PROMPT_PREFIX, "all", promptId))
            .setLabel("Whole playlist")
            .setEmoji("📃")
            .setStyle(ButtonStyle.Primary),
          new ButtonBuilder()
            .setCustomId(buildCustomId(PROMPT_PREFIX, "single", promptId))
            .setLabel(single)
            .setEmoji("🎵")
            .setStyle(ButtonStyle.Secondary),
        ),
      ),
  ];
}

export const addingCard = (): Card => noticeCard("brand", "⏳ Adding…");
export const promptExpiredCard = (): Card =>
  noticeCard("warning", "⌛ No choice made, nothing was added.");
