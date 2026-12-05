import { SlashCommandBuilder } from "discord.js";
import type { PlayerController } from "../../../player/PlayerController.ts";
import { playerError } from "../../../player/playerError.ts";
import { panelMovedCard } from "../../cards/playerCards.ts";
import type { PanelControl } from "../../panel/NowPlayingPanelManager.ts";
import { UserFacingError } from "../../UserFacingError.ts";
import type { CommandContext } from "../CommandContext.ts";
import { MusicCommand } from "./MusicCommand.ts";

export class NowPlayingCommand extends MusicCommand {
  readonly data = new SlashCommandBuilder()
    .setName("nowplaying")
    .setDescription("Move the player panel to this channel");

  constructor(
    controller: PlayerController,
    private readonly panels: PanelControl,
  ) {
    super(controller);
  }

  async execute(ctx: CommandContext): Promise<void> {
    const guildId = this.guildId(ctx);
    if (this.controller.getSnapshot(guildId).status === "idle") {
      throw new UserFacingError(playerError("not_connected").message);
    }
    this.panels.bump(guildId, ctx.interaction.channelId);
    await ctx.reply(panelMovedCard(), { ephemeral: true });
  }
}
