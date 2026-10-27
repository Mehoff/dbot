import { heading, quote, SlashCommandBuilder, subtext } from "discord.js";
import { type Card, container, textDisplay } from "../../cards/card.ts";
import type { CommandContext } from "../CommandContext.ts";
import { SlashCommand } from "../SlashCommand.ts";

export const EIGHT_BALL_ANSWERS = [
  // Regular
  "Yes.",
  "No.",
  "Absolutely.",
  "Definitely not.",
  "Most likely.",
  "Very likely.",
  "Signs point to yes.",
  "Signs point to no.",
  "Ask again later.",
  "I'm not sure.",
  "Without a doubt.",
  "It is certain.",

  // Sarcastic / edgy
  "Lol. No.",
  "You already know the answer.",
  "That's a terrible idea.",
  "Do it. Make it everyone else's problem.",
  "Probably. What could possibly go wrong?",
  "The prophecy says yes.",
  "The prophecy says you're fucked.",
  "Not even the gods know.",
  "I consulted the void. The void said no.",
  "The void has seen your browser history and refuses to comment.",
  "Your ancestors are disappointed.",
  "A random chance generator says yes. Congratulations.",
  "I rolled a 1. You're cooked.",
  "I rolled a 20. You're unbelievably lucky.",
  "God has left the server.",
  "The universe has muted you.",
  "You should probably not ask questions you don't want answered.",
  "This is between you and your therapist.",
  "Absolutely not. Have some self-respect.",
  "Yes, but it will be funny for everyone else.",
  "No, but please try anyway.",
  "I have bad news.",
  "I have worse news.",
  "The answer is yes. Unfortunately.",
  "The answer is no. Fortunately.",
  "Your odds are somewhere between 'lol' and 'lmao'.",
  "I checked the statistics. They're not looking good.",
  "Who told you I know?",
  "I'm a Discord bot, not God.",
] as const;

export function eightBallCard(question: string, answer: string): Card {
  return [
    container("brand").addTextDisplayComponents(
      textDisplay([subtext("🎱 Magic 8-ball"), quote(question), heading(answer, 3)].join("\n")),
    ),
  ];
}

export class EightBallCommand extends SlashCommand {
  readonly data = new SlashCommandBuilder()
    .setName("8ball")
    .setDescription("Ask the 8-ball a question")
    .addStringOption((option) =>
      option.setName("question").setDescription("What do you want to know?").setRequired(true),
    );
  override readonly guildOnly = false;

  constructor(private readonly random: () => number = Math.random) {
    super();
  }

  async execute(ctx: CommandContext): Promise<void> {
    const question = ctx.options.getString("question", true);
    await ctx.reply(eightBallCard(question, this.pickAnswer()));
  }

  pickAnswer(): string {
    const index = Math.floor(this.random() * EIGHT_BALL_ANSWERS.length);
    return EIGHT_BALL_ANSWERS[index] ?? EIGHT_BALL_ANSWERS[0];
  }
}
