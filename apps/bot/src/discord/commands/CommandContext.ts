import type { Actor } from "@hovorylka/shared";
import {
  type ChatInputCommandInteraction,
  type Guild,
  MessageFlags,
  type VoiceBasedChannel,
} from "discord.js";
import type { Logger } from "../../core/Logger.ts";
import { type Card, cardEdit, cardReply } from "../cards/card.ts";
import { UserFacingError } from "../UserFacingError.ts";

/** What a `SlashCommand` gets: the interaction plus helpers that hide discord.js details. */
export class CommandContext {
  constructor(
    readonly interaction: ChatInputCommandInteraction,
    /** Child logger bound to guildId, userId and command. */
    readonly logger: Logger,
  ) {}

  get options(): ChatInputCommandInteraction["options"] {
    return this.interaction.options;
  }

  get guildId(): string | null {
    return this.interaction.guildId;
  }

  /** The same `Actor` shape the bridge sends, so PlayerController sees one input type. */
  get actor(): Actor {
    const { user, member } = this.interaction;
    const displayName =
      (member && "displayName" in member ? member.displayName : null) ?? user.displayName;
    return { userId: user.id, displayName, avatarUrl: user.displayAvatarURL() };
  }

  requireGuild(): Guild {
    if (!this.interaction.inCachedGuild()) {
      throw new UserFacingError("This command only works in a server.");
    }
    return this.interaction.guild;
  }

  /** The voice channel the invoking member is in, or null. */
  memberVoiceChannel(): VoiceBasedChannel | null {
    const guild = this.requireGuild();
    return guild.voiceStates.cache.get(this.interaction.user.id)?.channel ?? null;
  }

  /** Replies with a card; fills in a deferred reply; follows up if already replied to. */
  async reply(card: Card, options: { ephemeral?: boolean } = {}): Promise<void> {
    if (this.interaction.replied) {
      await this.interaction.followUp(cardReply(card, options));
    } else if (this.interaction.deferred) {
      await this.interaction.editReply(cardEdit(card));
    } else {
      await this.interaction.reply(cardReply(card, options));
    }
  }

  async defer(options: { ephemeral?: boolean } = {}): Promise<void> {
    await this.interaction.deferReply(
      options.ephemeral ? { flags: MessageFlags.Ephemeral } : undefined,
    );
  }
}
