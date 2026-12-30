import type { PlayerSnapshot } from "@hovorylka/shared";
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  type ContainerBuilder,
  subtext,
  TimestampStyles,
  time,
} from "discord.js";
import { formatTrack } from "../../music/Track.ts";
import { buildCustomId } from "../components/customId.ts";
import { type Card, container, divider, textDisplay } from "./card.ts";
import { countLabel, durationLabel, escapeText, formatDuration } from "./format.ts";
import { LOOP_LABELS } from "./playerCards.ts";
import { trackCard } from "./trackCards.ts";

export const PANEL_PREFIX = "player";
export const QUEUE_PREFIX = "queue";
export const PANEL_ACTIONS = [
  "toggle",
  "skip",
  "stop",
  "vol",
  "loop",
  "autoplay",
  "queue",
] as const;
export type PanelAction = (typeof PANEL_ACTIONS)[number];
/** Volume buttons' step, as the `vol` button's arg. */
export const VOLUME_STEP = 10;

const UP_NEXT_SIZE = 3;
export const QUEUE_PAGE_SIZE = 10;

export interface PanelOptions {
  /** The dashboard's base URL. No link button without it. */
  boardUrl?: string;
}

/** The guild's Now Playing panel: one message, edited in place on every state change. */
export function nowPlayingCard(snapshot: PlayerSnapshot, options: PanelOptions = {}): Card {
  const { current } = snapshot;
  const card = current
    ? trackCard({
        tone: "brand",
        heading: panelHeading(snapshot),
        item: current,
        meta: endsAt(snapshot),
      })
    : container("brand").addTextDisplayComponents(textDisplay(emptyBody(snapshot)));

  if (snapshot.status !== "idle") {
    card
      .addSeparatorComponents(divider())
      .addTextDisplayComponents(textDisplay(playerLine(snapshot)));
    const upNext = upNextBlock(snapshot);
    if (upNext) card.addTextDisplayComponents(textDisplay(upNext));
  }
  if (snapshot.lastError) {
    card.addTextDisplayComponents(textDisplay(subtext(`⚠️ ${snapshot.lastError.message}`)));
  }
  return [addPanelButtons(card, snapshot, options)];
}

function panelHeading(snapshot: PlayerSnapshot): string {
  if (snapshot.status !== "paused") return "▶️ Now playing";
  return snapshot.pausedReason === "alone" ? "⏸️ Paused: nobody is listening" : "⏸️ Paused";
}

/** A Discord timestamp counts down on its own, so the panel never needs a progress edit. */
function endsAt({ status, current, positionMs, positionUpdatedAt }: PlayerSnapshot): string[] {
  const durationMs = current?.track.durationMs;
  if (status !== "playing" || durationMs === null || durationMs === undefined) return [];
  const endMs = positionUpdatedAt + Math.max(0, durationMs - positionMs);
  return [`ends ${time(Math.round(endMs / 1000), TimestampStyles.RelativeTime)}`];
}

function emptyBody({ status, queue }: PlayerSnapshot): string {
  const kept = queue.length > 0 ? `${countLabel(queue.length, "track")} kept in the queue` : null;
  if (status === "idle") {
    return [
      subtext("⏹️ Not playing"),
      "### Nothing playing",
      subtext(kept ?? "Use /play to start"),
    ].join("\n");
  }
  const hint = kept ? `${kept}: press ▶️ to start` : "Use /play to add a song";
  return [subtext("🔈 In voice"), "### Nothing playing", subtext(hint)].join("\n");
}

function playerLine({ volume, loop, autoplay, queue }: PlayerSnapshot): string {
  const totalMs = queue.reduce((sum, item) => sum + (item.track.durationMs ?? 0), 0);
  const queued =
    queue.length > 0
      ? `📜 ${countLabel(queue.length, "track")} · ${formatDuration(totalMs)}`
      : "📜 Queue empty";
  return subtext(
    [
      `${volume === 0 ? "🔇" : "🔊"} ${volume}%`,
      LOOP_LABELS[loop],
      ...(autoplay ? ["♾️ Autoplay"] : []),
      queued,
    ].join(" · "),
  );
}

function upNextBlock({ current, queue }: PlayerSnapshot): string | null {
  if (!current || queue.length === 0) return null;
  const lines = queue
    .slice(0, UP_NEXT_SIZE)
    .map(
      (item, i) =>
        `${i + 1}. ${escapeText(formatTrack(item.track))} · ${durationLabel(item.track)}`,
    );
  if (queue.length > UP_NEXT_SIZE) lines.push(subtext(`…and ${queue.length - UP_NEXT_SIZE} more`));
  return ["**Up next**", ...lines].join("\n");
}

function addPanelButtons(
  card: ContainerBuilder,
  snapshot: PlayerSnapshot,
  options: PanelOptions,
): ContainerBuilder {
  const disabled = snapshot.status === "idle";
  const button = (action: PanelAction, emoji: string, label: string, arg?: string) =>
    new ButtonBuilder()
      .setCustomId(buildCustomId(PANEL_PREFIX, action, arg))
      .setEmoji(emoji)
      .setLabel(label)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(disabled);

  const playing = snapshot.status === "playing";
  const controls = new ActionRowBuilder<ButtonBuilder>().addComponents(
    button("toggle", playing ? "⏸️" : "▶️", playing ? "Pause" : "Play").setStyle(ButtonStyle.Primary),
    button("skip", "⏭️", "Skip").setDisabled(disabled || !snapshot.current),
    button("stop", "⏹️", "Stop"),
    button("loop", "🔁", "Loop"),
    button("queue", "📜", "Queue"),
  );
  const extras = new ActionRowBuilder<ButtonBuilder>().addComponents(
    button("vol", "🔉", `-${VOLUME_STEP}`, `-${VOLUME_STEP}`),
    button("vol", "🔊", `+${VOLUME_STEP}`, `+${VOLUME_STEP}`),
    button("autoplay", "♾️", `Autoplay: ${snapshot.autoplay ? "on" : "off"}`),
  );
  if (options.boardUrl) {
    extras.addComponents(
      new ButtonBuilder()
        .setStyle(ButtonStyle.Link)
        .setLabel("Open dashboard")
        .setURL(`${options.boardUrl.replace(/\/+$/, "")}/guilds/${snapshot.guildId}`),
    );
  }
  return card.addSeparatorComponents(divider()).addActionRowComponents(controls, extras);
}

/** `/queue` and the panel's 📜 button: one page of the queue, with prev/next buttons. */
export function queueCard(snapshot: PlayerSnapshot, page: number): Card {
  const { current, queue } = snapshot;
  const pages = Math.max(1, Math.ceil(queue.length / QUEUE_PAGE_SIZE));
  const shown = Math.min(Math.max(1, Math.trunc(page)), pages);
  const start = (shown - 1) * QUEUE_PAGE_SIZE;

  const nowPlaying = current
    ? `▶️ ${escapeText(formatTrack(current.track))} · ${durationLabel(current.track)}`
    : "Nothing playing";
  const lines =
    queue.length === 0
      ? [subtext("The queue is empty")]
      : queue
          .slice(start, start + QUEUE_PAGE_SIZE)
          .map(
            (item, i) =>
              `${start + i + 1}. ${escapeText(formatTrack(item.track))} · ${durationLabel(item.track)}`,
          );
  const totalMs = queue.reduce((sum, item) => sum + (item.track.durationMs ?? 0), 0);
  const footer = [
    countLabel(queue.length, "track"),
    `${formatDuration(totalMs)} total`,
    ...(pages > 1 ? [`page ${shown}/${pages}`] : []),
  ].join(" · ");

  const card = container("brand").addTextDisplayComponents(
    textDisplay([subtext("📜 Queue"), nowPlaying].join("\n")),
  );
  card
    .addSeparatorComponents(divider())
    .addTextDisplayComponents(textDisplay(lines.join("\n")), textDisplay(subtext(footer)));
  if (pages > 1) {
    const pageButton = (target: number, emoji: string, label: string) =>
      new ButtonBuilder()
        .setCustomId(buildCustomId(QUEUE_PREFIX, "page", String(target)))
        .setEmoji(emoji)
        .setLabel(label)
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(target < 1 || target > pages);
    card.addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        pageButton(shown - 1, "◀️", "Previous"),
        pageButton(shown + 1, "▶️", "Next"),
      ),
    );
  }
  return [card];
}
