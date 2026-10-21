/**
 * F03 step 0: Bun voice gate. Joins a voice channel in DEV_GUILD_ID and plays audio, logging the
 * negotiated encryption mode, DAVE protocol version and the voice dependency report.
 *
 *   bun scripts/voice-spike.ts                 # generated tone, needs no ffmpeg
 *   bun scripts/voice-spike.ts --file song.mp3 # decoded by ffmpeg (FFMPEG_PATH or PATH)
 *   bun scripts/voice-spike.ts --channel <id>  # default: the voice channel with the most members
 *
 * Throwaway: F03's VoiceSession/AudioPipeline replace it.
 */
import { Readable } from "node:stream";
import {
  AudioPlayerStatus,
  createAudioPlayer,
  createAudioResource,
  entersState,
  generateDependencyReport,
  joinVoiceChannel,
  NoSubscriberBehavior,
  StreamType,
  VoiceConnectionStatus,
} from "@discordjs/voice";
import { ChannelType, Client, Events, GatewayIntentBits, type VoiceBasedChannel } from "discord.js";

const SAMPLE_RATE = 48_000;
const CHANNELS = 2;
const TONE_SECONDS = 12;

const arg = (name: string) => {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? undefined : process.argv[index + 1];
};

const token = process.env.DISCORD_TOKEN;
const guildId = process.env.DEV_GUILD_ID;
if (!token || !guildId) throw new Error("DISCORD_TOKEN and DEV_GUILD_ID are required");

console.log(generateDependencyReport());
console.log(`Bun ${Bun.version}`);

/** A little C-major arpeggio so it's obviously the bot and not noise. */
function toneStream(seconds: number): Readable {
  const notes = [261.63, 329.63, 392.0, 523.25];
  const frameSamples = SAMPLE_RATE / 50; // 20ms
  const totalFrames = seconds * 50;
  let frame = 0;
  return new Readable({
    read() {
      if (frame >= totalFrames) return void this.push(null);
      const buffer = Buffer.alloc(frameSamples * CHANNELS * 2);
      for (let i = 0; i < frameSamples; i++) {
        const t = (frame * frameSamples + i) / SAMPLE_RATE;
        const freq = notes[Math.floor(t * 2) % notes.length] ?? 440;
        const sample = Math.round(Math.sin(2 * Math.PI * freq * t) * 0.25 * 32767);
        buffer.writeInt16LE(sample, i * 4);
        buffer.writeInt16LE(sample, i * 4 + 2);
      }
      frame++;
      this.push(buffer);
    },
  });
}

function ffmpegStream(file: string): Readable {
  const ffmpeg = Bun.spawn(
    [process.env.FFMPEG_PATH ?? "ffmpeg", "-loglevel", "error", "-i", file, "-vn"].concat([
      "-f",
      "s16le",
      "-ar",
      String(SAMPLE_RATE),
      "-ac",
      String(CHANNELS),
      "pipe:1",
    ]),
    { stdout: "pipe", stderr: "inherit" },
  );
  return Readable.fromWeb(ffmpeg.stdout as import("node:stream/web").ReadableStream);
}

function pickChannel(client: Client<true>): VoiceBasedChannel {
  const guild = client.guilds.cache.get(guildId as string);
  if (!guild) throw new Error(`Bot is not in DEV_GUILD_ID ${guildId}`);
  const wanted = arg("channel");
  const channels = guild.channels.cache.filter(
    (c): c is VoiceBasedChannel =>
      c.type === ChannelType.GuildVoice || c.type === ChannelType.GuildStageVoice,
  );
  const channel = wanted
    ? channels.get(wanted)
    : channels.sort((a, b) => b.members.size - a.members.size).first();
  if (!channel) throw new Error("No voice channel found");
  return channel;
}

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates],
});

client.once(Events.ClientReady, async (ready) => {
  const channel = pickChannel(ready);
  console.log(`Joining #${channel.name} (${channel.id}), ${channel.members.size} member(s) there`);

  const connection = joinVoiceChannel({
    guildId: channel.guild.id,
    channelId: channel.id,
    adapterCreator: channel.guild.voiceAdapterCreator,
    selfDeaf: true,
    debug: process.argv.includes("--debug"),
  });
  connection.on("stateChange", (from, to) => console.log(`[voice] ${from.status} -> ${to.status}`));
  connection.on("debug", (message) => console.log(`[voice:debug] ${message}`));
  connection.on("error", (error) => console.error("[voice:error]", error));

  const started = performance.now();
  try {
    await entersState(connection, VoiceConnectionStatus.Ready, 20_000);
  } catch (error) {
    console.error("GATE FAIL: connection never reached Ready", error);
    return shutdown(1);
  }
  console.log(`Ready in ${Math.round(performance.now() - started)}ms`);

  // Not in the public types: peek at what was negotiated.
  const networking = (connection.state as { networking?: { state?: Record<string, unknown> } })
    .networking?.state as
    | {
        connectionData?: { encryptionMode?: string };
        dave?: { protocolVersion?: number };
      }
    | undefined;
  console.log(`Encryption mode: ${networking?.connectionData?.encryptionMode ?? "unknown"}`);
  console.log(`DAVE protocol version: ${networking?.dave?.protocolVersion ?? "none (no session)"}`);

  const player = createAudioPlayer({ behaviors: { noSubscriber: NoSubscriberBehavior.Pause } });
  player.on("stateChange", (from, to) => console.log(`[player] ${from.status} -> ${to.status}`));
  player.on("error", (error) => console.error("[player:error]", error));
  connection.subscribe(player);

  const file = arg("file");
  const input = file ? ffmpegStream(file) : toneStream(TONE_SECONDS);
  const resource = createAudioResource(input, { inputType: StreamType.Raw, inlineVolume: true });
  resource.volume?.setVolumeLogarithmic(0.8);
  player.play(resource);

  // Halfway through, drop the volume to check that inline volume applies without a restart.
  setTimeout(() => {
    resource.volume?.setVolumeLogarithmic(0.3);
    console.log("Volume -> 30% (should get quieter without a gap)");
  }, 6_000);

  await entersState(player, AudioPlayerStatus.Playing, 5_000).catch(() => {
    console.error("GATE FAIL: player never started playing");
  });
  await entersState(player, AudioPlayerStatus.Idle, 10 * 60_000);
  console.log(
    `Played ${Math.round(resource.playbackDuration / 1000)}s. GATE PASS if you heard it.`,
  );
  shutdown(0);

  function shutdown(code: number) {
    connection.destroy();
    void client.destroy().then(() => process.exit(code));
  }
});

await client.login(token);
