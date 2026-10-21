import { Client, GatewayIntentBits } from "discord.js";
import type { Startable, Stoppable } from "./Lifecycle.ts";

/** The discord.js client with Hovorylka's intents. No privileged intents. */
export class HovorylkaClient extends Client implements Startable, Stoppable {
  constructor(private readonly botToken: string) {
    super({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates] });
  }

  async start(): Promise<void> {
    await this.login(this.botToken);
  }

  async stop(): Promise<void> {
    await this.destroy();
  }
}
