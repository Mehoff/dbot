import { ChannelType, SlashCommandBuilder } from "discord.js";
import { playerError } from "../../../player/playerError.ts";
import { joinedCard } from "../../cards/playerCards.ts";
import { UserFacingError, unwrap } from "../../UserFacingError.ts";
import type { CommandContext } from "../CommandContext.ts";
import { MusicCommand } from "./MusicCommand.ts";

export class JoinCommand extends MusicCommand {
  readonly data = new SlashCommandBuilder()
    .setName("join")
    .setDescription("Join, or move to, a voice channel")
    .addChannelOption((option) =>
      option
        .setName("channel")
        .setDescription("Voice channel (default: yours)")
        .addChannelTypes(ChannelType.GuildVoice, ChannelType.GuildStageVoice),
    );

  async execute(ctx: CommandContext): Promise<void> {
    const channelId = ctx.options.getChannel("channel")?.id ?? ctx.memberVoiceChannel()?.id;
    if (!channelId) throw new UserFacingError(playerError("no_voice_channel").message);
    unwrap(await this.controller.join(ctx.actor, this.guildId(ctx), channelId));
    await ctx.reply(joinedCard(channelId), { ephemeral: true });
  }
}
