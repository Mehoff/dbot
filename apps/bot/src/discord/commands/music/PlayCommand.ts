import { setTimeout as sleep } from "node:timers/promises";
import { type AutocompleteInteraction, ChannelType, SlashCommandBuilder } from "discord.js";
import type { PlayerController, PlayOptions } from "../../../player/PlayerController.ts";
import { actorOf } from "../../actor.ts";
import { cardEdit } from "../../cards/card.ts";
import { playResultCard } from "../../cards/playerCards.ts";
import { playlistPromptCard, promptExpiredCard } from "../../cards/promptCards.ts";
import type { PanelControl } from "../../panel/NowPlayingPanelManager.ts";
import type { PlayPrompts } from "../../prompts/PlayPrompts.ts";
import { unwrap } from "../../UserFacingError.ts";
import type { CommandContext } from "../CommandContext.ts";
import { searchChoices, toPlayInput, wantsSearch } from "./autocompleteChoices.ts";
import { MusicCommand } from "./MusicCommand.ts";

/** Discord drops an autocomplete answer after 3s. */
const AUTOCOMPLETE_TIMEOUT_MS = 2_500;
const AUTOCOMPLETE_RESULTS = 10;

export class PlayCommand extends MusicCommand {
  readonly data = new SlashCommandBuilder()
    .setName("play")
    .setDescription("Play a song, or add it to the queue")
    .addStringOption((option) =>
      option
        .setName("query")
        .setDescription("Search text or a YouTube / YouTube Music URL")
        .setRequired(true)
        .setAutocomplete(true),
    )
    .addBooleanOption((option) =>
      option.setName("next").setDescription("Put it at the front of the queue"),
    )
    .addBooleanOption((option) =>
      option
        .setName("playlist")
        .setDescription(
          "Playlist link: true = whole playlist, false = just the video (skips the question)",
        ),
    )
    .addChannelOption((option) =>
      option
        .setName("channel")
        .setDescription("Voice channel to play in (default: yours)")
        .addChannelTypes(ChannelType.GuildVoice, ChannelType.GuildStageVoice),
    );

  constructor(
    controller: PlayerController,
    private readonly panels: PanelControl,
    private readonly prompts: PlayPrompts,
  ) {
    super(controller);
  }

  async execute(ctx: CommandContext): Promise<void> {
    const guildId = this.guildId(ctx);
    const query = ctx.options.getString("query", true);
    const textChannelId = ctx.interaction.channelId;
    const playlist = ctx.options.getBoolean("playlist");
    const options: PlayOptions = {
      textChannelId,
      voiceChannelId: ctx.options.getChannel("channel")?.id,
      position: ctx.options.getBoolean("next") ? "next" : "end",
      playlist: playlist === null ? undefined : playlist ? "all" : "single",
    };

    // F14: a link that carries a playlist asks first, unless the option already says.
    const shape = this.controller.inspectQuery(query);
    if (!options.playlist && (shape === "track_in_playlist" || shape === "playlist")) {
      const promptId = this.prompts.open({
        guildId,
        userId: ctx.actor.userId,
        query,
        textChannelId,
        options,
        pending: ["playlist"],
        // The command's token lasts 15 minutes, well past the prompt's minute.
        onExpire: async () => {
          await ctx.interaction.editReply(cardEdit(promptExpiredCard()));
        },
      });
      await ctx.reply(playlistPromptCard(promptId, shape), { ephemeral: true });
      return;
    }

    // Resolving the query (and joining voice) can take a few seconds.
    await ctx.defer();
    const result = await this.controller.play(ctx.actor, guildId, toPlayInput(query), options);
    const enqueued = unwrap(result);
    // Only a successful /play moves the panel. This runs before the panel's render timer fires,
    // so the render for this change already goes to this channel.
    this.panels.follow(guildId, ctx.interaction.channelId);
    await ctx.reply(playResultCard(enqueued));
  }

  override async autocomplete(interaction: AutocompleteInteraction): Promise<void> {
    const query = interaction.options.getFocused();
    if (!interaction.guildId || !wantsSearch(query)) {
      await interaction.respond([]);
      return;
    }
    const search = this.controller
      .search(actorOf(interaction), interaction.guildId, query, AUTOCOMPLETE_RESULTS)
      .then((result) => (result.ok ? searchChoices(result.value) : []));
    // A slow search still finishes in the background and fills the cache for the next keystroke.
    const timeout = sleep(AUTOCOMPLETE_TIMEOUT_MS).then(() => []);
    await interaction.respond(await Promise.race([search, timeout]));
  }
}
