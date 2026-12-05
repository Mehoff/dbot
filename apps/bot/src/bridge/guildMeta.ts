import { BRIDGE_PROTOCOL_VERSION, type GuildMeta, type VoiceChannelDto } from "@hovorylka/shared";
import type { Guild } from "discord.js";
import { canSpeakIn } from "../player/voicePermissions.ts";

/** What the dashboard's channel picker shows for `guild`, from the gateway cache. */
export function toGuildMeta(guild: Guild, now: number): GuildMeta {
  const me = guild.members.me;
  const voiceChannels = [...guild.channels.cache.values()]
    .filter((channel) => channel.isVoiceBased())
    .map(
      (channel): VoiceChannelDto => ({
        id: channel.id,
        name: channel.name,
        position: channel.position,
        userLimit: channel.userLimit,
        // `joinable` covers Connect and a full channel (unless the bot may move members).
        canJoin: channel.joinable && canSpeakIn(channel, me),
        members: channel.members.filter((member) => !member.user.bot).size,
      }),
    )
    .sort((a, b) => a.position - b.position);
  return {
    v: BRIDGE_PROTOCOL_VERSION,
    guildId: guild.id,
    name: guild.name,
    iconUrl: guild.iconURL(),
    voiceChannels,
    updatedAt: now,
  };
}
