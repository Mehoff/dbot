import { Events, type VoiceState } from "discord.js";
import type { IdleWatcher } from "../../player/IdleWatcher.ts";
import { DiscordEvent } from "./DiscordEvent.ts";

export class VoiceStateUpdateEvent extends DiscordEvent<Events.VoiceStateUpdate> {
  readonly name = Events.VoiceStateUpdate;

  constructor(private readonly idle: IdleWatcher) {
    super();
  }

  async execute(_oldState: VoiceState, newState: VoiceState): Promise<void> {
    this.idle.onVoiceStateUpdate(newState.guild.id);
  }
}
