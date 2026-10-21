import { type Client, Events } from "discord.js";
import type { Logger } from "../../core/Logger.ts";
import { DiscordEvent } from "./DiscordEvent.ts";

export class ReadyEvent extends DiscordEvent<Events.ClientReady> {
  readonly name = Events.ClientReady;
  override readonly once = true;

  constructor(private readonly logger: Logger) {
    super();
  }

  async execute(client: Client<true>): Promise<void> {
    this.logger.info(
      { user: client.user.tag, guilds: client.guilds.cache.size },
      `Logged in as ${client.user.username}!`,
    );
  }
}
