"use client";

import { Avatar, Box, Card, CardContent, LinearProgress, Stack, Typography } from "@mui/material";
import type { ReactNode } from "react";
import type { PlayerView } from "./playerState";
import { formatTime } from "./playerState";
import { Turntable } from "./Turntable";
import { usePlaybackPosition } from "./usePlaybackPosition";

/**
 * The record deck, then title, a read-only progress bar (no seeking in iteration 1), requester,
 * and the controls passed as `children`.
 */
export function NowPlayingCard({ view, children }: { view: PlayerView; children: ReactNode }) {
  const { snapshot } = view;
  const position = usePlaybackPosition(snapshot, view.clockOffsetMs);
  const item = snapshot?.current ?? null;
  const duration = item?.track.durationMs ?? null;
  const live = item !== null && (item.track.isLive || duration === null);
  const progress = duration && !live ? position / duration : null;

  return (
    <Card variant="outlined" sx={{ borderRadius: 4 }}>
      <CardContent sx={{ p: { xs: 1.5, sm: 2.5 }, "&:last-child": { pb: { xs: 2, sm: 3 } } }}>
        <Stack spacing={2.5}>
          <Turntable current={item} status={snapshot?.status ?? "idle"} progress={progress} />

          {item ? (
            <Box sx={{ minWidth: 0, textAlign: "center" }}>
              <Typography
                variant="h6"
                component="a"
                href={item.track.url}
                target="_blank"
                rel="noopener"
                sx={{
                  color: "inherit",
                  textDecoration: "none",
                  "&:hover": { color: "primary.main" },
                }}
              >
                {item.track.title}
              </Typography>
              <Typography color="text.secondary" noWrap>
                {[item.track.artists.join(", "), item.track.album].filter(Boolean).join(" · ")}
              </Typography>
            </Box>
          ) : (
            <Box sx={{ textAlign: "center" }}>
              <Typography variant="h6">Nothing playing</Typography>
              <Typography variant="body2" color="text.secondary">
                {(snapshot?.queue.length ?? 0) > 0
                  ? `${snapshot?.queue.length} songs are waiting in the queue.`
                  : "Search for a song to start."}
              </Typography>
            </Box>
          )}

          {item &&
            (live || duration === null ? (
              <Typography variant="caption" color="error" sx={{ textAlign: "center" }}>
                ● LIVE
              </Typography>
            ) : (
              <Box>
                <LinearProgress
                  variant="determinate"
                  value={duration > 0 ? (position / duration) * 100 : 0}
                  aria-label="Progress"
                  sx={{ height: 6, borderRadius: 3 }}
                />
                <Stack direction="row" sx={{ justifyContent: "space-between", mt: 0.5 }}>
                  <Typography variant="caption">{formatTime(position)}</Typography>
                  <Typography variant="caption">
                    -{formatTime(Math.max(0, duration - position))}
                  </Typography>
                </Stack>
              </Box>
            ))}

          {children}

          {item && (
            <Stack
              direction="row"
              spacing={1}
              sx={{ alignItems: "center", justifyContent: "center" }}
            >
              <Avatar src={item.requestedBy.avatarUrl} sx={{ width: 24, height: 24 }}>
                {item.requestedBy.displayName.slice(0, 1)}
              </Avatar>
              <Typography variant="caption" color="text.secondary">
                Requested by {item.requestedBy.displayName}
              </Typography>
            </Stack>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}
