export const PCM_SAMPLE_RATE = 48_000;
export const PCM_CHANNELS = 2;

export type FfmpegInput =
  | { kind: "url"; url: string; headers?: Record<string, string>; proxyUrl?: string | undefined }
  | { kind: "pipe" };

export interface FfmpegArgsOptions {
  input: FfmpegInput;
  /** Seek before decoding (resume / mid-track recovery). */
  startAtMs?: number;
}

/** stream → raw PCM s16le 48kHz stereo on stdout, which @discordjs/voice encodes to opus. */
export function buildFfmpegArgs({ input, startAtMs = 0 }: FfmpegArgsOptions): string[] {
  const args = ["-hide_banner", "-nostdin", "-loglevel", "error"];

  if (input.kind === "url") {
    if (/^https?:/i.test(input.url)) {
      args.push(
        ...["-reconnect", "1", "-reconnect_streamed", "1", "-reconnect_on_network_error", "1"],
        ...["-reconnect_delay_max", "5"],
      );
    }
    if (input.proxyUrl) args.push("-http_proxy", input.proxyUrl);
    const { "User-Agent": userAgent, ...headers } = input.headers ?? {};
    if (userAgent) args.push("-user_agent", userAgent);
    const headerLines = Object.entries(headers).map(([name, value]) => `${name}: ${value}\r\n`);
    if (headerLines.length > 0) args.push("-headers", headerLines.join(""));
  }

  // Before -i: fast input seeking.
  if (startAtMs > 0) args.push("-ss", (startAtMs / 1000).toFixed(3));
  args.push("-i", input.kind === "url" ? input.url : "pipe:0");

  args.push(
    ...["-vn", "-f", "s16le", "-ar", String(PCM_SAMPLE_RATE), "-ac", String(PCM_CHANNELS)],
    "pipe:1",
  );
  return args;
}
