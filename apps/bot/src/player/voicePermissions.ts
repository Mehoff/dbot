import { type GuildMember, PermissionFlagsBits, type VoiceBasedChannel } from "discord.js";

const REQUIRED = [PermissionFlagsBits.Connect, PermissionFlagsBits.Speak];

/**
 * Checked up front (by PlayerController and the dashboard's channel list): without Connect and
 * Speak a join only fails after a 20s timeout.
 */
export function canSpeakIn(channel: VoiceBasedChannel, me: GuildMember | null): boolean {
  return me !== null && channel.permissionsFor(me).has(REQUIRED);
}
