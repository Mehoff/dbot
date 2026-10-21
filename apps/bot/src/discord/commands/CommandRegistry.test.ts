import { describe, expect, test } from "bun:test";
import { InteractionContextType, SlashCommandBuilder } from "discord.js";
import { CommandRegistry } from "./CommandRegistry.ts";
import { EightBallCommand } from "./fun/EightBallCommand.ts";
import { PingCommand } from "./fun/PingCommand.ts";
import { SlashCommand } from "./SlashCommand.ts";

class GuildCommand extends SlashCommand {
  readonly data = new SlashCommandBuilder().setName("guildy").setDescription("guild only");
  async execute(): Promise<void> {}
}

describe("CommandRegistry", () => {
  test("registers and looks up commands by name", () => {
    const ping = new PingCommand();
    const registry = new CommandRegistry().register(ping).register(new EightBallCommand());
    expect(registry.get("ping")).toBe(ping);
    expect(registry.get("8ball")).toBeInstanceOf(EightBallCommand);
    expect(registry.get("nope")).toBeUndefined();
  });

  test("rejects duplicate names", () => {
    const registry = new CommandRegistry().register(new PingCommand());
    expect(() => registry.register(new PingCommand())).toThrow(/already registered/);
  });

  test("toJSON restricts guild-only commands to guild contexts", () => {
    const json = new CommandRegistry().register(new PingCommand()).register(new GuildCommand());
    const [ping, guildy] = json.toJSON();
    expect(ping?.name).toBe("ping");
    expect(ping?.contexts).toBeUndefined();
    expect(guildy?.contexts).toEqual([InteractionContextType.Guild]);
  });
});

describe("EightBallCommand", () => {
  test("picks answers across the whole list", () => {
    expect(new EightBallCommand(() => 0).pickAnswer()).toBe("Yes.");
    expect(new EightBallCommand(() => 0.9999).pickAnswer()).toBe("I'm a Discord bot, not God.");
  });
});
