import type { PlayerSnapshot } from "@hovorylka/shared";
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, bold, subtext } from "discord.js";
import type { UrlShape } from "../../music/sources/MusicSource.ts";
import { formatTrack } from "../../music/Track.ts";
import { buildCustomId } from "../components/customId.ts";
import type { PlayQuestion } from "../prompts/PlayPrompts.ts";
import { type Card, container, noticeCard, textDisplay } from "./card.ts";
import { countLabel, escapeText, formatDuration } from "./format.ts";

export const PROMPT_PREFIX = "play";

const EXPIRY_NOTE = subtext("Only you can see this. It expires in a minute.");

/** What the questions show, all read without I/O. */
export interface QuestionContext {
  snapshot: PlayerSnapshot;
  shape: UrlShape | null;
}

/** The card for the question on screen. */
export function questionCard(question: PlayQuestion, promptId: string, ctx: QuestionContext): Card {
  return question === "kept_queue"
    ? keptQueuePromptCard(promptId, ctx.snapshot)
    : playlistPromptCard(promptId, ctx.shape);
}

/** F15: songs are left from before. Resume them, replace them, or just add? */
export function keptQueuePromptCard(promptId: string, { queue, resumeAtMs }: PlayerSnapshot): Card {
  const [head] = queue;
  const stoppedAt = resumeAtMs ? ` (stopped at ${formatDuration(resumeAtMs)})` : "";
  const rest = queue.length > 1 ? ` and ${queue.length - 1} more` : "";
  const summary = head
    ? `${bold(escapeText(formatTrack(head.track)))}${stoppedAt}${rest}`
    : "nothing any more";
  const text = `📜 There ${queue.length === 1 ? "is" : "are"} ${countLabel(queue.length, "song")} left from before: ${summary}.`;
  return [
    container("brand")
      .addTextDisplayComponents(textDisplay(`${text}\n${EXPIRY_NOTE}`))
      .addActionRowComponents(
        new ActionRowBuilder<ButtonBuilder>().addComponents(
          answerButton(promptId, "resume", "▶️", "Resume queue + add").setStyle(ButtonStyle.Primary),
          answerButton(promptId, "replace", "🧹", "Clear queue + play this"),
          answerButton(promptId, "add", "➕", "Add to queue, don't start"),
        ),
      ),
  ];
}

/** F14: "whole playlist or just this video?" for a link that carries a playlist. */
export function playlistPromptCard(promptId: string, shape: UrlShape | null): Card {
  // A bare playlist link has no video of its own: "just one" means its first track.
  const single = shape === "playlist" ? "Just the first track" : "Just this video";
  return [
    container("brand")
      .addTextDisplayComponents(
        textDisplay(`📃 This link is part of a playlist. Add the whole playlist?\n${EXPIRY_NOTE}`),
      )
      .addActionRowComponents(
        new ActionRowBuilder<ButtonBuilder>().addComponents(
          answerButton(promptId, "all", "📃", "Whole playlist").setStyle(ButtonStyle.Primary),
          answerButton(promptId, "single", "🎵", single),
        ),
      ),
  ];
}

function answerButton(promptId: string, answer: string, emoji: string, label: string) {
  return new ButtonBuilder()
    .setCustomId(buildCustomId(PROMPT_PREFIX, answer, promptId))
    .setLabel(label)
    .setEmoji(emoji)
    .setStyle(ButtonStyle.Secondary);
}

export const addingCard = (): Card => noticeCard("brand", "⏳ Adding…");
export const promptExpiredCard = (): Card =>
  noticeCard("warning", "⌛ No choice made, nothing was added.");
