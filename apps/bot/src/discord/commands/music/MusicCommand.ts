import type { PlayerController } from "../../../player/PlayerController.ts";
import type { CommandContext } from "../CommandContext.ts";
import { SlashCommand } from "../SlashCommand.ts";

/** Base for player commands: they all need the controller and the guild they run in. */
export abstract class MusicCommand extends SlashCommand {
  constructor(protected readonly controller: PlayerController) {
    super();
  }

  protected guildId(ctx: CommandContext): string {
    return ctx.requireGuild().id;
  }
}
