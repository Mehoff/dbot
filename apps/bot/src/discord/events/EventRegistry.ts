import type { Client, ClientEvents } from "discord.js";
import type { Logger } from "../../core/Logger.ts";
import type { DiscordEvent } from "./DiscordEvent.ts";

export class EventRegistry {
  private readonly events: DiscordEvent[] = [];

  constructor(private readonly logger: Logger) {}

  register(event: DiscordEvent): this {
    this.events.push(event);
    return this;
  }

  /** Attaches every event to the client. A throwing handler is logged, never rethrown. */
  bind(client: Client): void {
    for (const event of this.events) {
      const listener = (...args: ClientEvents[keyof ClientEvents]) => {
        event.execute(...args).catch((error: unknown) => {
          this.logger.error({ err: error, event: event.name }, "Event handler failed");
        });
      };
      if (event.once) {
        client.once(event.name, listener);
      } else {
        client.on(event.name, listener);
      }
    }
  }
}
