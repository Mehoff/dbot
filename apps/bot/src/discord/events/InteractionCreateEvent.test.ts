import { describe, expect, test } from "bun:test";
import { type Interaction, SlashCommandBuilder } from "discord.js";
import pino from "pino";
import { cardReply, errorCard, noticeCard } from "../cards/card.ts";
import type { CommandContext } from "../commands/CommandContext.ts";
import { CommandRegistry } from "../commands/CommandRegistry.ts";
import { SlashCommand } from "../commands/SlashCommand.ts";
import { ComponentRegistry } from "../components/ComponentRegistry.ts";
import { UserFacingError } from "../UserFacingError.ts";
import { InteractionCreateEvent } from "./InteractionCreateEvent.ts";

const logger = pino({ level: "silent" });

class FnCommand extends SlashCommand {
  readonly data: SlashCommandBuilder;
  constructor(
    name: string,
    private readonly fn: (ctx: CommandContext) => Promise<void>,
    override readonly guildOnly = true,
  ) {
    super();
    this.data = new SlashCommandBuilder().setName(name).setDescription(name);
  }
  execute(ctx: CommandContext): Promise<void> {
    return this.fn(ctx);
  }
}

/** Just enough of a ChatInputCommandInteraction for the dispatcher. */
function fakeCommandInteraction(commandName: string, opts: { inGuild?: boolean } = {}) {
  const replies: unknown[] = [];
  const followUps: unknown[] = [];
  const interaction = {
    commandName,
    guildId: opts.inGuild === false ? null : "111111111111111111",
    user: { id: "222222222222222222" },
    deferred: false,
    replied: false,
    isChatInputCommand: () => true,
    isAutocomplete: () => false,
    isButton: () => false,
    inGuild: () => opts.inGuild !== false,
    async reply(options: unknown) {
      replies.push(options);
      interaction.replied = true;
    },
    async followUp(options: unknown) {
      followUps.push(options);
    },
  };
  return { interaction, replies, followUps, asInteraction: interaction as unknown as Interaction };
}

function eventWith(...commands: SlashCommand[]) {
  const registry = new CommandRegistry();
  for (const command of commands) registry.register(command);
  return new InteractionCreateEvent(registry, new ComponentRegistry(), logger);
}

const ephemeral = (content: string) => cardReply(errorCard(content), { ephemeral: true });

describe("InteractionCreateEvent", () => {
  test("runs the matching command", async () => {
    let ran = false;
    const event = eventWith(
      new FnCommand("ok", async () => {
        ran = true;
      }),
    );
    await event.execute(fakeCommandInteraction("ok").asInteraction);
    expect(ran).toBe(true);
  });

  test("a throwing command gets a generic ephemeral error", async () => {
    const event = eventWith(
      new FnCommand("bad", async () => {
        throw new Error("secret internals");
      }),
    );
    const fake = fakeCommandInteraction("bad");
    await event.execute(fake.asInteraction);
    expect(fake.replies).toEqual([ephemeral("Something went wrong. Try again in a moment.")]);
  });

  test("a UserFacingError message is shown as-is", async () => {
    const event = eventWith(
      new FnCommand("uf", async () => {
        throw new UserFacingError("Join a voice channel first.");
      }),
    );
    const fake = fakeCommandInteraction("uf");
    await event.execute(fake.asInteraction);
    expect(fake.replies).toEqual([ephemeral("Join a voice channel first.")]);
  });

  test("an error after replying is sent as a follow-up", async () => {
    const event = eventWith(
      new FnCommand("late", async (ctx) => {
        await ctx.reply(noticeCard("brand", "working..."));
        throw new Error("boom");
      }),
    );
    const fake = fakeCommandInteraction("late");
    await event.execute(fake.asInteraction);
    expect(fake.replies).toEqual([cardReply(noticeCard("brand", "working..."))]);
    expect(fake.followUps).toEqual([ephemeral("Something went wrong. Try again in a moment.")]);
  });

  test("a guild-only command is refused in DMs", async () => {
    let ran = false;
    const event = eventWith(
      new FnCommand("g", async () => {
        ran = true;
      }),
    );
    const fake = fakeCommandInteraction("g", { inGuild: false });
    await event.execute(fake.asInteraction);
    expect(ran).toBe(false);
    expect(fake.replies).toEqual([ephemeral("This command only works in a server.")]);
  });

  test("an unknown command gets an ephemeral notice", async () => {
    const fake = fakeCommandInteraction("ghost");
    await eventWith().execute(fake.asInteraction);
    expect(fake.replies).toEqual([ephemeral("This command no longer exists.")]);
  });

  test("a failing error reply does not throw", async () => {
    const event = eventWith(
      new FnCommand("bad", async () => {
        throw new Error("boom");
      }),
    );
    const fake = fakeCommandInteraction("bad");
    fake.interaction.reply = async () => {
      throw new Error("Unknown interaction");
    };
    expect(event.execute(fake.asInteraction)).resolves.toBeUndefined();
  });
});
