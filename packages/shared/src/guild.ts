import { z } from "zod";
import { SnowflakeSchema } from "./actor.ts";
import { EpochMsSchema } from "./player.ts";
import { BRIDGE_PROTOCOL_VERSION } from "./protocol.ts";

export const VoiceChannelDtoSchema = z.object({
  id: SnowflakeSchema,
  name: z.string(),
  /** Discord's sort position within the guild. */
  position: z.number().int(),
  /** 0 = no limit. */
  userLimit: z.number().int().nonnegative(),
  /** The bot has Connect + Speak there and the channel isn't full. */
  canJoin: z.boolean(),
  /** Non-bot members in the channel right now. */
  members: z.number().int().nonnegative(),
});
export type VoiceChannelDto = z.infer<typeof VoiceChannelDtoSchema>;

/** What the dashboard needs to know about a guild the bot is in (the channel picker). */
export const GuildMetaSchema = z.object({
  v: z.literal(BRIDGE_PROTOCOL_VERSION),
  guildId: SnowflakeSchema,
  name: z.string(),
  iconUrl: z.url().nullable(),
  /** Sorted by `position`. */
  voiceChannels: z.array(VoiceChannelDtoSchema),
  updatedAt: EpochMsSchema,
});
export type GuildMeta = z.infer<typeof GuildMetaSchema>;

export const BotHeartbeatSchema = z.object({
  v: z.literal(BRIDGE_PROTOCOL_VERSION),
  startedAt: EpochMsSchema,
  at: EpochMsSchema,
  /** The bot's package version. */
  version: z.string(),
});
export type BotHeartbeat = z.infer<typeof BotHeartbeatSchema>;

/**
 * One of a dashboard user's Discord guilds, from `GET /users/@me/guilds` (board-only, F08: cached at
 * `keys.userGuilds`). `permissions` is Discord's bitfield as a decimal string.
 */
export const UserGuildSchema = z.object({
  id: SnowflakeSchema,
  name: z.string(),
  icon: z.string().nullable(),
  owner: z.boolean(),
  permissions: z.string().regex(/^\d+$/),
});
export type UserGuild = z.infer<typeof UserGuildSchema>;
