"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { applyStreamEvent, type PlayerView, playerQueryKey } from "./playerState";
import { STREAM_EVENT_TYPES, type StreamEvent, StreamEventSchema } from "./streamEvents";

export type ConnectionState = "connecting" | "live" | "reconnecting";

const MAX_BACKOFF_MS = 10_000;

/**
 * The player's cached state, kept live by the guild's SSE stream. Reconnects with exponential
 * backoff (max 10s); each reconnect's `hello` resyncs everything.
 */
export function usePlayerStream(
  guildId: string,
  initial: PlayerView,
  onNotice: (event: Extract<StreamEvent, { type: "notice" }>) => void,
) {
  const queryClient = useQueryClient();
  const key = playerQueryKey(guildId);
  const { data } = useQuery({
    queryKey: key,
    // Never fetched: the stream writes it.
    queryFn: () => initial,
    initialData: initial,
    staleTime: Number.POSITIVE_INFINITY,
  });
  const [connection, setConnection] = useState<ConnectionState>("connecting");
  // Latest values without reconnecting the stream when they change.
  const latest = useRef({ initial, onNotice });
  latest.current = { initial, onNotice };

  useEffect(() => {
    let source: EventSource | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;
    let stopped = false;

    const handle = (message: MessageEvent<string>) => {
      const parsed = StreamEventSchema.safeParse(JSON.parse(message.data));
      if (!parsed.success) return;
      const event = parsed.data;
      if (event.type === "hello") {
        attempt = 0;
        setConnection("live");
      }
      if (event.type === "notice") latest.current.onNotice(event);
      queryClient.setQueryData<PlayerView>(playerQueryKey(guildId), (view) =>
        applyStreamEvent(view ?? latest.current.initial, event, Date.now()),
      );
    };

    const connect = () => {
      source = new EventSource(`/api/guilds/${guildId}/events`);
      for (const type of STREAM_EVENT_TYPES) source.addEventListener(type, handle);
      source.onerror = () => {
        // Our own backoff instead of EventSource's fixed retry (and a 401/403 isn't retried by it).
        source?.close();
        if (stopped) return;
        setConnection("reconnecting");
        const delay = Math.min(MAX_BACKOFF_MS, 500 * 2 ** attempt++);
        retry = setTimeout(connect, delay);
      };
    };
    connect();
    return () => {
      stopped = true;
      clearTimeout(retry);
      source?.close();
    };
  }, [guildId, queryClient]);

  return { view: data, connection };
}
