"use client";

import { type TrackDto, type UrlShape, youTubeUrlShape } from "@hovorylka/shared";
import LinkIcon from "@mui/icons-material/Link";
import PlaylistAddIcon from "@mui/icons-material/PlaylistAdd";
import QueuePlayNextIcon from "@mui/icons-material/QueuePlayNext";
import SearchIcon from "@mui/icons-material/Search";
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  InputAdornment,
  LinearProgress,
  List,
  ListItem,
  ListItemAvatar,
  ListItemText,
  Stack,
  TextField,
  Tooltip,
} from "@mui/material";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Artwork } from "./Artwork";
import { searchTracks } from "./actions";
import { formatTime } from "./playerState";

const DEBOUNCE_MS = 300;

/** A known track (search result, history row): only its source id is sent. Or a pasted link. */
export type EnqueueTarget =
  | { track: Pick<TrackDto, "source" | "sourceId"> }
  | { url: string; playlist?: boolean };
export type EnqueueHandler = (target: EnqueueTarget, position: "next" | "end") => void;

/** Search YouTube Music through the bot, or paste a link. */
export function SearchPanel({
  guildId,
  disabled,
  focus,
  onEnqueue,
}: {
  guildId: string;
  disabled: boolean;
  /** Opened by the user. On page load, focusing would scroll the deck away. */
  focus: boolean;
  onEnqueue: EnqueueHandler;
}) {
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  const [playlistAsk, setPlaylistAsk] = useState<{
    url: string;
    shape: UrlShape;
    position: "next" | "end";
  } | null>(null);
  const shape = youTubeUrlShape(input);

  useEffect(() => {
    const timer = setTimeout(() => setQuery(shape ? "" : input.trim()), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [input, shape]);

  const results = useQuery({
    queryKey: ["search", guildId, query],
    queryFn: async () => {
      const result = await searchTracks(guildId, query);
      if (!result.ok) throw new Error(result.message);
      return result.data;
    },
    enabled: query.length > 0 && !disabled,
    staleTime: 5 * 60_000,
  });

  const addUrl = (position: "next" | "end") => {
    const url = input.trim();
    // F14 parity: a link with a playlist asks first.
    if (shape === "playlist" || shape === "track_in_playlist")
      setPlaylistAsk({ url, shape, position });
    else onEnqueue({ url }, position);
  };

  return (
    <Stack spacing={2}>
      <TextField
        autoFocus={focus}
        fullWidth
        placeholder="Search YouTube Music or paste a link"
        value={input}
        onChange={(event) => setInput(event.target.value)}
        disabled={disabled}
        slotProps={{
          input: {
            startAdornment: (
              <InputAdornment position="start">
                {shape ? <LinkIcon /> : <SearchIcon />}
              </InputAdornment>
            ),
          },
        }}
      />
      {shape && (
        <Stack direction="row" spacing={1}>
          <Button variant="contained" onClick={() => addUrl("end")} disabled={disabled}>
            Add to queue
          </Button>
          <Button onClick={() => addUrl("next")} disabled={disabled}>
            Play next
          </Button>
        </Stack>
      )}
      {results.isFetching && <LinearProgress />}
      {results.isError && <Alert severity="error">{results.error.message}</Alert>}
      {results.data && results.data.length === 0 && <Alert severity="info">Nothing found.</Alert>}
      {results.data && results.data.length > 0 && !shape && (
        <List dense>
          {results.data.map((track) => (
            <ListItem
              key={track.sourceId}
              secondaryAction={
                <Stack direction="row">
                  <Tooltip title="Play next">
                    <IconButton
                      aria-label="Play next"
                      onClick={() => onEnqueue({ track }, "next")}
                      disabled={disabled}
                    >
                      <QueuePlayNextIcon />
                    </IconButton>
                  </Tooltip>
                  <Tooltip title="Add to queue">
                    <IconButton
                      aria-label="Add to queue"
                      onClick={() => onEnqueue({ track }, "end")}
                      disabled={disabled}
                    >
                      <PlaylistAddIcon />
                    </IconButton>
                  </Tooltip>
                </Stack>
              }
            >
              <ListItemAvatar>
                <Artwork src={track.artworkUrl} size={40} />
              </ListItemAvatar>
              <ListItemText
                primary={track.title}
                secondary={[
                  track.artists.join(", "),
                  track.durationMs === null ? "LIVE" : formatTime(track.durationMs),
                ].join(" · ")}
                slotProps={{ primary: { noWrap: true }, secondary: { noWrap: true } }}
                sx={{ pr: 10 }}
              />
            </ListItem>
          ))}
        </List>
      )}

      <Dialog open={playlistAsk !== null} onClose={() => setPlaylistAsk(null)}>
        <DialogTitle>
          Whole playlist or just this {playlistAsk?.shape === "playlist" ? "first track" : "video"}?
        </DialogTitle>
        <DialogContent />
        <DialogActions>
          <Button
            onClick={() => {
              if (playlistAsk)
                onEnqueue({ url: playlistAsk.url, playlist: false }, playlistAsk.position);
              setPlaylistAsk(null);
            }}
          >
            {playlistAsk?.shape === "playlist" ? "Just the first track" : "Just this video"}
          </Button>
          <Button
            variant="contained"
            onClick={() => {
              if (playlistAsk)
                onEnqueue({ url: playlistAsk.url, playlist: true }, playlistAsk.position);
              setPlaylistAsk(null);
            }}
          >
            Whole playlist
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
