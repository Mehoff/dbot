/**
 * TEMPORARY dev-only commands (F03), registered only when DEV_GUILD_ID is set.
 * F04/F07 replace them with /play, /volume, /stop.
 */
import { SlashCommandBuilder } from "discord.js";
import { PlaybackError } from "../../../music/audio/AudioPipeline.ts";
import { StreamUnavailableError } from "../../../music/streams/StreamResolver.ts";
import { formatTrack } from "../../../music/Track.ts";
import { VoiceConnectError } from "../../../music/voice/VoiceSession.ts";
import { UserFacingError } from "../../UserFacingError.ts";
import type { CommandContext } from "../CommandContext.ts";
import { SlashCommand } from "../SlashCommand.ts";
import type { DebugPlayback } from "./DebugPlayback.ts";

export class DebugPlayCommand extends SlashCommand {
  readonly data = new SlashCommandBuilder()
    .setName("debugplay")
    .setDescription("[dev] Play the first result for a query or URL")
    .addStringOption((option) =>
      option.setName("query").setDescription("Search text or YouTube URL").setRequired(true),
    );

  constructor(private readonly playback: DebugPlayback) {
    super();
  }

  async execute(ctx: CommandContext): Promise<void> {
    const guild = ctx.requireGuild();
    const channel = ctx.memberVoiceChannel();
    if (!channel) throw new UserFacingError("Join a voice channel first.");

    await ctx.defer();
    const started = performance.now();
    try {
      const { track, resolver } = await this.playback.play(
        guild,
        channel.id,
        ctx.options.getString("query", true),
      );
      const ms = Math.round(performance.now() - started);
      await ctx.reply(`▶️ **${formatTrack(track)}** · via \`${resolver}\` · ${ms}ms`);
    } catch (error) {
      if (error instanceof StreamUnavailableError) {
        ctx.logger.info({ reason: error.reason, err: error.message }, "Stream unavailable");
        throw new UserFacingError(`Can't play that (\`${error.reason}\`): ${error.message}`);
      }
      if (error instanceof VoiceConnectError) throw new UserFacingError(error.message);
      if (error instanceof PlaybackError) throw new UserFacingError("Replaced by a newer request.");
      throw error;
    }
  }
}

export class DebugVolumeCommand extends SlashCommand {
  readonly data = new SlashCommandBuilder()
    .setName("debugvolume")
    .setDescription("[dev] Set the volume")
    .addIntegerOption((option) =>
      option
        .setName("percent")
        .setDescription("0–200")
        .setRequired(true)
        .setMinValue(0)
        .setMaxValue(200),
    );

  constructor(private readonly playback: DebugPlayback) {
    super();
  }

  async execute(ctx: CommandContext): Promise<void> {
    const guild = ctx.requireGuild();
    const percent = ctx.options.getInteger("percent", true);
    const playing = this.playback.setVolume(guild.id, percent);
    await ctx.reply(playing ? `🔊 ${percent}%` : `🔊 ${percent}% (nothing playing)`);
  }
}

export class DebugStopCommand extends SlashCommand {
  readonly data = new SlashCommandBuilder()
    .setName("debugstop")
    .setDescription("[dev] Stop and leave the voice channel");

  constructor(private readonly playback: DebugPlayback) {
    super();
  }

  async execute(ctx: CommandContext): Promise<void> {
    this.playback.stopGuild(ctx.requireGuild().id);
    await ctx.reply("⏹️ Stopped.");
  }
}
