import {
  Client,
  GatewayIntentBits,
  REST,
  Routes,
  SlashCommandBuilder,
} from "discord.js";

const token = process.env.DISCORD_TOKEN;
const clientId = process.env.CLIENT_ID;
const guildId = process.env.GUILD_ID;

if (!token || !clientId || !guildId) {
  throw new Error("Missing DISCORD_TOKEN, GUILD_ID or CLIENT_ID");
}

const commands = [
  new SlashCommandBuilder()
    .setName("ping")
    .setDescription("Replies with Pong!"),

  new SlashCommandBuilder()
    .setName("8ball")
    .setDescription("Ask the 8-ball a question")
    .addStringOption((option) =>
      option
        .setName("question")
        .setDescription("What do you want to know?")
        .setRequired(true),
    ),
].map((command) => command.toJSON());

const eightBallAnswers = [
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
];

function getRandomAnswer() {
  return eightBallAnswers[Math.floor(Math.random() * eightBallAnswers.length)];
}

// Register slash commands
const rest = new REST({ version: "10" }).setToken(token);

await rest.put(Routes.applicationCommands(clientId), {
  body: commands,
});

await rest.put(Routes.applicationGuildCommands(clientId, guildId), {
  body: commands,
});

console.log("Slash commands registered");

// Create Discord client
const client = new Client({
  intents: [GatewayIntentBits.Guilds],
});

// Handle interactions
client.on("interactionCreate", async (interaction) => {
  if (!interaction.isChatInputCommand()) {
    return;
  }

  if (interaction.commandName === "ping") {
    await interaction.reply("Гена пидорас");
  }

  if (interaction.commandName === "8ball") {
    const question = interaction.options.getString("question", true);
    const answer = getRandomAnswer();

    await interaction.reply(
      `🎱 **Question:** ${question}\n**Answer:** ${answer}`,
    );
  }
});

client.once("clientReady", (client) => {
  console.log(`Logged in as ${client.user.username}!`);
});

await client.login(token);
