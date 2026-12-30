import type { GuildMeta, PlayerSnapshot } from "@hovorylka/shared";
import { z } from "zod";

/** What a card's chip says. "connected" (in voice, nothing playing) reads as idle. */
export const CARD_STATUSES = ["offline", "idle", "playing", "paused"] as const;
export type CardStatus = (typeof CARD_STATUSES)[number];

export const GuildCardSchema = z.object({
  id: z.string(),
  name: z.string(),
  iconUrl: z.string().nullable(),
  status: z.enum(CARD_STATUSES),
  track: z
    .object({ title: z.string(), artists: z.array(z.string()), artworkUrl: z.string().nullable() })
    .nullable(),
  voiceChannelName: z.string().nullable(),
  queueLength: z.number().int().nonnegative(),
});
export type GuildCard = z.infer<typeof GuildCardSchema>;

export const InvitableGuildSchema = z.object({
  id: z.string(),
  name: z.string(),
  iconUrl: z.string().nullable(),
  inviteUrl: z.string(),
});
export type InvitableGuild = z.infer<typeof InvitableGuildSchema>;

/** `GET /api/guilds/summary` and the RSC's initial data: the same shape. */
export const GuildOverviewSchema = z.object({
  botOnline: z.boolean(),
  guilds: z.array(GuildCardSchema),
  invitable: z.array(InvitableGuildSchema),
  /** Invite without a preselected guild (Discord asks which one). */
  inviteUrl: z.string(),
});
export type GuildOverview = z.infer<typeof GuildOverviewSchema>;

export interface CardSource {
  id: string;
  name: string;
  iconUrl: string | null;
}

/** A shared guild + the bot's data about it → the card. */
export function toGuildCard(
  guild: CardSource,
  snapshot: PlayerSnapshot | null,
  meta: GuildMeta | null,
  botOnline: boolean,
): GuildCard {
  const base = { id: guild.id, name: guild.name, iconUrl: guild.iconUrl };
  if (!botOnline) {
    return { ...base, status: "offline", track: null, voiceChannelName: null, queueLength: 0 };
  }
  if (!snapshot) {
    return { ...base, status: "idle", track: null, voiceChannelName: null, queueLength: 0 };
  }
  const status: CardStatus =
    snapshot.status === "playing" || snapshot.status === "paused" ? snapshot.status : "idle";
  const current = status === "idle" ? undefined : snapshot.current?.track;
  const voiceChannelName =
    snapshot.voiceChannelId === null
      ? null
      : (meta?.voiceChannels.find((channel) => channel.id === snapshot.voiceChannelId)?.name ??
        null);
  return {
    ...base,
    status,
    track: current
      ? { title: current.title, artists: current.artists, artworkUrl: current.artworkUrl ?? null }
      : null,
    voiceChannelName,
    queueLength: snapshot.queue.length,
  };
}

const ACTIVITY_ORDER: Record<CardStatus, number> = { playing: 0, paused: 1, idle: 2, offline: 2 };

/** Where the music is comes first; the rest keep their (alphabetical) order. */
export function byActivity(guilds: GuildCard[]): GuildCard[] {
  return guilds.toSorted((a, b) => ACTIVITY_ORDER[a.status] - ACTIVITY_ORDER[b.status]);
}

/** View Channels, Send Messages, Embed Links, Connect, Speak. */
export const BOT_PERMISSIONS = (1n << 10n) | (1n << 11n) | (1n << 14n) | (1n << 20n) | (1n << 21n);

/**
 * The bot's OAuth2 invite, optionally locked to one guild. Discord sends the user on to `returnUrl`
 * after adding or cancelling, but only if it is one of the application's registered redirects.
 */
export function botInviteUrl(clientId: string, returnUrl: string, guildId?: string): string {
  const url = new URL("https://discord.com/oauth2/authorize");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("scope", "bot applications.commands");
  url.searchParams.set("permissions", BOT_PERMISSIONS.toString());
  url.searchParams.set("response_type", "code");
  url.searchParams.set("redirect_uri", returnUrl);
  if (guildId) {
    url.searchParams.set("guild_id", guildId);
    url.searchParams.set("disable_guild_select", "true");
  }
  return url.toString();
}
