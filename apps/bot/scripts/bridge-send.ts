/**
 * Dev CLI: talks to a running bot over the Redis bridge (F06) the way the board will.
 *
 *   bun scripts/bridge-send.ts <action> <guildId> [args] [--user <id>] [--channel <id>]
 *   bun scripts/bridge-send.ts watch <guildId>     # print the guild's player events
 *
 * Actions: play <query...> | pause | resume | skip | stop | leave | join <channelId>
 *          | setVolume <0-150> | setLoop <off|track|queue> | queueRemove <itemId>
 *          | queueMove <itemId> <toIndex> | queueShuffle | queueClear | search <query...>
 *
 * `--user` is who the bot thinks sent it (play joins that user's voice channel), `--channel`
 * picks the voice channel for play explicitly. Reads REDIS_URL (default redis://localhost:6379).
 */
import { randomUUID } from "node:crypto";
import { parseArgs } from "node:util";
import {
  BRIDGE_PROTOCOL_VERSION,
  BridgeActionSchema,
  type BridgeCommand,
  BridgeReplySchema,
  COMMAND_STREAM_FIELD,
  COMMAND_STREAM_MAX_LEN,
  COMMAND_TTL_MS,
  keys,
  PlayerEventSchema,
} from "@hovorylka/shared";
import pino from "pino";
import { RedisConnection } from "../src/core/RedisConnection.ts";

const REPLY_TIMEOUT_MS = 10_000;
/** Same cap the board's producer uses. */
/** Not a real user: `play` then needs `--channel`. */
const CLI_USER_ID = "100000000000000000";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { user: { type: "string" }, channel: { type: "string" } },
});
const [name, guildId, ...rest] = positionals;
if (!name || !guildId) {
  console.error("usage: bun scripts/bridge-send.ts <action|watch> <guildId> [args]");
  process.exit(2);
}

const url = process.env.REDIS_URL ?? "redis://localhost:6379";
const logger = pino({ level: "warn" });
const main = new RedisConnection(url, logger);
const subscriber = new RedisConnection(url, logger);
await Promise.all([main.start(), subscriber.start()]);

if (name === "watch") {
  console.log(`Watching ${keys.playerEvents(guildId)} (Ctrl+C to stop)`);
  await subscriber.subscribe(keys.playerEvents(guildId), (message) => {
    const event = PlayerEventSchema.safeParse(JSON.parse(message));
    if (!event.success) return console.log("invalid event:", message);
    if (event.data.type === "notice") return console.log(`notice ${event.data.code}`);
    const { version, status, current, queue, volume, loop } = event.data.snapshot;
    const title = current?.track.title ?? "-";
    console.log(
      `v${version} ${status} "${title}" queue=${queue.length} vol=${volume} loop=${loop}`,
    );
  });
} else {
  const action = BridgeActionSchema.safeParse(toAction(name, rest, values.channel));
  if (!action.success) {
    console.error(`bad action: ${action.error.message}`);
    process.exit(2);
  }
  const replyTo = `cli-${randomUUID()}`;
  const now = Date.now();
  const command: BridgeCommand = {
    v: BRIDGE_PROTOCOL_VERSION,
    id: randomUUID(),
    guildId,
    actor: { userId: values.user ?? CLI_USER_ID, displayName: "bridge-send" },
    issuedAt: now,
    expiresAt: now + COMMAND_TTL_MS,
    replyTo,
    action: action.data,
  };

  const timer = setTimeout(() => {
    console.log(`no reply after ${REPLY_TIMEOUT_MS}ms (bot_unavailable)`);
    process.exit(1);
  }, REPLY_TIMEOUT_MS);
  // Subscribed before sending, so a fast reply can't be missed.
  await subscriber.subscribe(keys.replies(replyTo), (message) => {
    const reply = BridgeReplySchema.parse(JSON.parse(message));
    if (reply.commandId !== command.id) return;
    clearTimeout(timer);
    console.log(`${Date.now() - now}ms`, JSON.stringify(reply, null, 2));
    process.exit(reply.ok ? 0 : 1);
  });
  await main.xadd(
    keys.commands(),
    { [COMMAND_STREAM_FIELD]: JSON.stringify(command) },
    COMMAND_STREAM_MAX_LEN,
  );
}

/** Loose on purpose: BridgeActionSchema does the real validation. */
function toAction(type: string, args: string[], channel: string | undefined): unknown {
  const [first, second] = args;
  switch (type) {
    case "play":
      return { type, input: { query: args.join(" ") }, voiceChannelId: channel };
    case "search":
      return { type, query: args.join(" "), limit: 5 };
    case "related":
      return { type, track: { source: "youtube", sourceId: first } };
    case "join":
      return { type, voiceChannelId: first };
    case "setVolume":
      return { type, volume: Number(first) };
    case "setLoop":
      return { type, mode: first };
    case "setAutoplay":
      return { type, enabled: first === "on" };
    case "queueRemove":
      return { type, itemId: first };
    case "queueMove":
      return { type, itemId: first, toIndex: Number(second) };
    default:
      return { type };
  }
}
