import type { PlayerSnapshot } from "@hovorylka/shared";
import { newId } from "../../core/ids.ts";
import type { Stoppable } from "../../core/Lifecycle.ts";
import type { Logger } from "../../core/Logger.ts";
import {
  PLAYLIST_CHOICES,
  type PlaylistChoice,
  type UrlShape,
} from "../../music/sources/MusicSource.ts";
import { QUEUE_MODES, type QueueMode } from "../../player/GuildPlayer.ts";
import { realTimers, type Timers } from "../../player/IdleWatcher.ts";
import type { PlayOptions } from "../../player/PlayerController.ts";

/** Questions `/play` can ask before it enqueues, in the order they are asked. */
export const PLAY_QUESTIONS = ["kept_queue", "playlist"] as const;
export type PlayQuestion = (typeof PLAY_QUESTIONS)[number];

export interface PlayPrompt {
  guildId: string;
  /** Only the user who ran `/play` may answer. */
  userId: string;
  query: string;
  /** Where `/play` ran: the panel follows it once the answer is in. */
  textChannelId: string;
  options: PlayOptions;
  /** Still to answer, in order. The first one is on screen. */
  pending: PlayQuestion[];
  /** Edits the prompt when nobody answers in time. */
  onExpire: () => Promise<void>;
}

export interface PlayPromptsOptions {
  ttlMs?: number;
  timers?: Timers;
  newId?: () => string;
}

const TTL_MS = 60_000;

interface Entry {
  prompt: PlayPrompt;
  cancel: () => void;
}

/**
 * `/play` questions waiting for a button press, keyed by a random id (the query itself can be
 * longer than a customId allows). In memory only: after a restart the buttons are just inactive.
 */
export class PlayPrompts implements Stoppable {
  private readonly entries = new Map<string, Entry>();
  private readonly ttlMs: number;
  private readonly timers: Timers;
  private readonly newId: () => string;

  constructor(
    private readonly logger: Logger,
    options: PlayPromptsOptions = {},
  ) {
    this.ttlMs = options.ttlMs ?? TTL_MS;
    this.timers = options.timers ?? realTimers;
    this.newId = options.newId ?? newId;
  }

  /** Stores the prompt and returns its id for the buttons. Expires after the TTL. */
  open(prompt: PlayPrompt): string {
    const id = this.newId();
    this.entries.set(id, { prompt, cancel: this.expireLater(id, prompt) });
    return id;
  }

  /** Stores an answered prompt again under the same id, for its next question (a fresh TTL). */
  reopen(id: string, prompt: PlayPrompt): void {
    this.entries.set(id, { prompt, cancel: this.expireLater(id, prompt) });
  }

  /** The prompt, once: a second click (or someone else's) gets null. */
  take(id: string, userId: string): PlayPrompt | null {
    const entry = this.entries.get(id);
    if (!entry || entry.prompt.userId !== userId) return null;
    this.entries.delete(id);
    entry.cancel();
    return entry.prompt;
  }

  async stop(): Promise<void> {
    for (const entry of this.entries.values()) entry.cancel();
    this.entries.clear();
  }

  private expireLater(id: string, prompt: PlayPrompt): () => void {
    return this.timers.schedule(() => {
      this.entries.delete(id);
      prompt.onExpire().catch((error: unknown) => {
        this.logger.warn({ err: error, guildId: prompt.guildId }, "Expiring a /play prompt failed");
      });
    }, this.ttlMs);
  }
}

/** Applies a button's answer to the question on screen. Null if it doesn't answer that question. */
export function applyAnswer(prompt: PlayPrompt, answer: string): PlayPrompt | null {
  const [question, ...rest] = prompt.pending;
  switch (question) {
    case "kept_queue":
      if (!isQueueMode(answer)) return null;
      return { ...prompt, options: { ...prompt.options, queueMode: answer }, pending: rest };
    case "playlist":
      if (!isPlaylistChoice(answer)) return null;
      return { ...prompt, options: { ...prompt.options, playlist: answer }, pending: rest };
    default:
      return null;
  }
}

function isQueueMode(answer: string): answer is QueueMode {
  return (QUEUE_MODES as readonly string[]).includes(answer);
}

function isPlaylistChoice(answer: string): answer is PlaylistChoice {
  return (PLAYLIST_CHOICES as readonly string[]).includes(answer);
}

/** F15: nothing is playing, but songs are left from before. */
export function hasKeptQueue({ status, queue }: PlayerSnapshot): boolean {
  return (status === "idle" || status === "connected") && queue.length > 0;
}

/** Which questions `/play` asks before enqueuing, in order. Explicit options skip theirs. */
export function questionsFor(
  snapshot: PlayerSnapshot,
  shape: UrlShape | null,
  options: PlayOptions,
): PlayQuestion[] {
  const questions: PlayQuestion[] = [];
  if (!options.queueMode && hasKeptQueue(snapshot)) questions.push("kept_queue");
  if (!options.playlist && (shape === "track_in_playlist" || shape === "playlist")) {
    questions.push("playlist");
  }
  return questions;
}

/** Songs queued while nothing plays (after "add, don't start"), for the result's hint. */
export function waitingCount(snapshot: PlayerSnapshot): number | undefined {
  return hasKeptQueue(snapshot) ? snapshot.queue.length : undefined;
}
