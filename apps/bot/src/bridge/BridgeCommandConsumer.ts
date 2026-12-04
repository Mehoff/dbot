import { setTimeout as sleep } from "node:timers/promises";
import {
  BRIDGE_ERROR_MESSAGES,
  BRIDGE_PROTOCOL_VERSION,
  type BridgeCommand,
  BridgeCommandSchema,
  type BridgeErrorCode,
  type BridgeReply,
  COMMAND_STREAM_FIELD,
  keys,
} from "@hovorylka/shared";
import { z } from "zod";
import type { Startable, Stoppable } from "../core/Lifecycle.ts";
import type { Logger } from "../core/Logger.ts";
import type { ReadGroupOptions, StreamEntry } from "../core/RedisConnection.ts";
import { type BridgeController, dispatchCommand } from "./dispatchCommand.ts";

/** The RedisConnection calls this needs. The stream side must be its own connection (blocking reads). */
export interface CommandStream {
  ensureGroup(stream: string, group: string): Promise<void>;
  readGroup(stream: string, options: ReadGroupOptions): Promise<StreamEntry[]>;
  ack(stream: string, group: string, id: string): Promise<void>;
}

export interface ReplyPublisher {
  publish(channel: string, message: string): Promise<void>;
}

export interface BridgeCommandConsumerOptions {
  now?: () => number;
  blockMs?: number;
  retryDelayMs?: number;
}

const GROUP = "bot";
/** One bot instance for now. Per-shard consumers come with sharding. */
const CONSUMER = "bot-1";
const BATCH_SIZE = 50;
const BLOCK_MS = 5_000;
const RETRY_DELAY_MS = 1_000;

/** Enough of a broken command to still tell its sender. */
const EnvelopeSchema = z.object({ id: z.string(), replyTo: z.string().min(1) });

interface Outgoing {
  replyTo: string;
  reply: BridgeReply;
}

/**
 * Reads board commands from the Redis stream, runs them through PlayerController and publishes
 * each reply. At-least-once: an entry is acked only after it was handled, and entries left
 * pending by a restart are re-read on start, where the expiry check drops the stale ones.
 */
export class BridgeCommandConsumer implements Startable, Stoppable {
  private readonly stream = keys.commands();
  private readonly now: () => number;
  private readonly blockMs: number;
  private readonly retryDelayMs: number;
  private running = false;
  private loop: Promise<void> = Promise.resolve();
  private readonly inflight = new Set<Promise<void>>();

  constructor(
    private readonly commands: CommandStream,
    private readonly replies: ReplyPublisher,
    private readonly controller: BridgeController,
    private readonly logger: Logger,
    options: BridgeCommandConsumerOptions = {},
  ) {
    this.now = options.now ?? Date.now;
    this.blockMs = options.blockMs ?? BLOCK_MS;
    this.retryDelayMs = options.retryDelayMs ?? RETRY_DELAY_MS;
  }

  async start(): Promise<void> {
    await this.commands.ensureGroup(this.stream, GROUP);
    await this.handlePending();
    this.running = true;
    this.loop = this.run();
  }

  /** Waits for the current blocking read (up to `blockMs`) and the commands still running. */
  async stop(): Promise<void> {
    this.running = false;
    await this.loop;
    await Promise.all(this.inflight);
  }

  /** Pending entries stay in the pending list until acked, so each batch finishes before the next read. */
  private async handlePending(): Promise<void> {
    for (;;) {
      const entries = await this.read("0");
      if (entries.length === 0) return;
      this.logger.info({ count: entries.length }, "Handling pending bridge commands");
      await Promise.all(entries.map((entry) => this.handle(entry)));
    }
  }

  private async run(): Promise<void> {
    while (this.running) {
      let entries: StreamEntry[];
      try {
        entries = await this.read(">", this.blockMs);
      } catch (error) {
        if (!this.running) return;
        this.logger.error({ err: error }, "Reading bridge commands failed");
        await sleep(this.retryDelayMs);
        continue;
      }
      // Concurrent: a slow `play` in one guild must not hold up the others. GuildPlayer
      // serializes what runs inside one guild.
      for (const entry of entries) {
        const handling = this.handle(entry).finally(() => this.inflight.delete(handling));
        this.inflight.add(handling);
      }
    }
  }

  private read(fromId: ">" | "0", blockMs?: number): Promise<StreamEntry[]> {
    return this.commands.readGroup(this.stream, {
      group: GROUP,
      consumer: CONSUMER,
      count: BATCH_SIZE,
      fromId,
      blockMs,
    });
  }

  /** The edge catch for one stream entry. Never throws, and always acks. */
  private async handle(entry: StreamEntry): Promise<void> {
    try {
      const outgoing = await this.execute(entry);
      if (outgoing) {
        await this.replies.publish(keys.replies(outgoing.replyTo), JSON.stringify(outgoing.reply));
      }
    } catch (error) {
      this.logger.error({ err: error, entryId: entry.id }, "Bridge reply failed");
    }
    try {
      await this.commands.ack(this.stream, GROUP, entry.id);
    } catch (error) {
      // Stays pending: the next start re-reads it, and by then it has expired.
      this.logger.warn({ err: error, entryId: entry.id }, "Bridge command ack failed");
    }
  }

  private async execute(entry: StreamEntry): Promise<Outgoing | null> {
    const raw = entry.fields?.[COMMAND_STREAM_FIELD];
    if (raw === undefined) {
      this.logger.warn({ entryId: entry.id }, "Stream entry without a command");
      return null;
    }
    const json = parseJson(raw);
    const parsed = BridgeCommandSchema.safeParse(json);
    if (!parsed.success) {
      this.logger.warn(
        { entryId: entry.id, issues: z.prettifyError(parsed.error) },
        "Invalid bridge command",
      );
      const envelope = EnvelopeSchema.safeParse(json);
      return envelope.success ? failure(envelope.data, "invalid") : null;
    }

    const command = parsed.data;
    const log = this.logger.child({
      commandId: command.id,
      guildId: command.guildId,
      action: command.action.type,
    });
    if (this.now() > command.expiresAt) {
      log.info({ lateMs: this.now() - command.expiresAt }, "Dropped an expired bridge command");
      return failure(command, "expired");
    }
    try {
      const result = await dispatchCommand(this.controller, command);
      log.debug({ ok: result.ok }, "Bridge command handled");
      if (!result.ok) return failure(command, result.error.code, result.error.message);
      return {
        replyTo: command.replyTo,
        reply: { v: BRIDGE_PROTOCOL_VERSION, commandId: command.id, ok: true, data: result.value },
      };
    } catch (error) {
      log.error({ err: error }, "Bridge command failed");
      return failure(command, "internal");
    }
  }
}

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

function failure(
  command: Pick<BridgeCommand, "id" | "replyTo">,
  code: BridgeErrorCode,
  message = BRIDGE_ERROR_MESSAGES[code],
): Outgoing {
  return {
    replyTo: command.replyTo,
    reply: {
      v: BRIDGE_PROTOCOL_VERSION,
      commandId: command.id,
      ok: false,
      error: { code, message },
    },
  };
}
