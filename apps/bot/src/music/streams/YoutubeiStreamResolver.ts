import type { Types } from "youtubei.js";
import type { Logger } from "../../core/Logger.ts";
import type { InnertubeProvider } from "../sources/youtube/InnertubeProvider.ts";
import type { Track } from "../Track.ts";
import {
  classifyUnavailableReason,
  mostSpecific,
  type ResolvedStream,
  type StreamResolver,
  StreamUnavailableError,
  toStreamUnavailable,
} from "./StreamResolver.ts";

export interface AudioFormatLike {
  itag: number;
  has_audio: boolean;
  has_video: boolean;
  bitrate: number;
}

/** Opus in WebM first (251 → 250 → 249: ffmpeg decodes it with no resampling surprises), then AAC 140. */
const PREFERRED_ITAGS = [251, 250, 249, 140];

export function pickAudioFormat<T extends AudioFormatLike>(formats: T[]): T | undefined {
  const audioOnly = formats.filter((format) => format.has_audio && !format.has_video);
  for (const itag of PREFERRED_ITAGS) {
    const match = audioOnly.find((format) => format.itag === itag);
    if (match) return match;
  }
  return [...audioOnly].sort((a, b) => b.bitrate - a.bitrate)[0];
}

/** googlevideo URLs carry `expire=<epoch seconds>`. */
export function streamUrlExpiry(url: string): number | undefined {
  const expire = Number(new URL(url).searchParams.get("expire"));
  return Number.isFinite(expire) && expire > 0 ? expire * 1000 : undefined;
}

const PROBE_TIMEOUT_MS = 3_000;
const PROBE_BYTES = 1024;

/**
 * The Range header for the probe: the *last* KB. googlevideo serves the first ~KB of a file to
 * almost any client but 403s every other range when it wants a PO token, so probing offset 0
 * proves nothing.
 */
export function probeRange(contentLength: number | undefined): string {
  if (!contentLength || contentLength <= PROBE_BYTES) return "bytes=0-";
  return `bytes=${contentLength - PROBE_BYTES}-${contentLength - 1}`;
}

/**
 * Primary resolver. Tries the configured youtubei.js clients in order. As of 2026-10 only
 * VISIONOS serves whole files without a PO token; ANDROID_VR/IOS/YTMUSIC/TV get 403 after the
 * first KB (they become useful once YOUTUBE_PO_TOKEN is set). YTMUSIC/WEB-family URLs need
 * deciphering, which runs in the sandboxed evaluator (see InnertubeProvider).
 * Each candidate URL is probed (see `probeRange`), so a blocked client falls through to the next
 * one here instead of failing later inside ffmpeg.
 */
export class YoutubeiStreamResolver implements StreamResolver {
  readonly name = "youtubei";

  constructor(
    private readonly innertube: InnertubeProvider,
    private readonly clients: readonly string[],
    private readonly logger: Logger,
  ) {}

  supports(track: Track): boolean {
    return track.source === "youtube";
  }

  async resolveStream(track: Track, signal: AbortSignal): Promise<ResolvedStream> {
    const yt = await this.innertube.get();
    const { proxyUrl } = this.innertube;
    const errors: StreamUnavailableError[] = [];
    // Logged per client: the chain only sees the most specific error, and none if a later client works.
    const fail = (client: string, error: StreamUnavailableError) => {
      errors.push(error);
      this.logger.warn(
        { client, sourceId: track.sourceId, reason: error.reason, err: error.message },
        "youtubei client failed",
      );
    };

    for (const client of this.clients) {
      signal.throwIfAborted();
      try {
        const info = await yt.getBasicInfo(track.sourceId, {
          client: client as Types.InnerTubeClient,
        });
        const status = info.playability_status;
        if (status && status.status !== "OK") {
          const message = `${client}: ${status.reason || status.status}`;
          fail(client, new StreamUnavailableError(classifyUnavailableReason(message), message));
          continue;
        }

        if (info.basic_info.is_live || track.isLive) {
          const hls = info.streaming_data?.hls_manifest_url;
          if (hls) return { kind: "url", url: hls, proxyUrl };
          fail(
            client,
            new StreamUnavailableError("live_unsupported", `${client}: no HLS manifest`),
          );
          continue;
        }

        const format = pickAudioFormat(info.streaming_data?.adaptive_formats ?? []);
        if (!format) {
          fail(client, new StreamUnavailableError("unknown", `${client}: no audio-only formats`));
          continue;
        }
        const url = await format.decipher(yt.session.player);
        await this.probe(url, format.content_length, signal);
        this.logger.debug(
          { client, itag: format.itag, sourceId: track.sourceId },
          "youtubei URL ok",
        );
        const expiresAt = streamUrlExpiry(url);
        return { kind: "url", url, proxyUrl, ...(expiresAt ? { expiresAt } : {}) };
      } catch (error) {
        if (signal.aborted) throw signal.reason;
        const unavailable = toStreamUnavailable(error);
        fail(
          client,
          new StreamUnavailableError(unavailable.reason, `${client}: ${unavailable.message}`, {
            cause: error,
          }),
        );
      }
    }
    throw mostSpecific(errors);
  }

  private async probe(
    url: string,
    contentLength: number | undefined,
    signal: AbortSignal,
  ): Promise<void> {
    const response = await this.innertube.fetch(url, {
      headers: { Range: probeRange(contentLength) },
      signal: AbortSignal.any([signal, AbortSignal.timeout(PROBE_TIMEOUT_MS)]),
    });
    await response.body?.cancel();
    if (!response.ok) {
      throw new StreamUnavailableError("unknown", `probe got HTTP ${response.status}`);
    }
  }
}
