"use client";

import ErrorIcon from "@mui/icons-material/ErrorOutlined";
import HistoryIcon from "@mui/icons-material/History";
import LibraryMusicIcon from "@mui/icons-material/LibraryMusic";
import PlayCircleIcon from "@mui/icons-material/PlayCircle";
import QueueMusicIcon from "@mui/icons-material/QueueMusic";
import SearchIcon from "@mui/icons-material/Search";
import {
  Alert,
  BottomNavigation,
  BottomNavigationAction,
  Box,
  Chip,
  Paper,
  Stack,
  Tab,
  Tabs,
  Typography,
  useMediaQuery,
} from "@mui/material";
import { useTheme } from "@mui/material/styles";
import { type ReactNode, useCallback, useState } from "react";
import { ErrorList } from "../errors/ErrorList";
import { HistoryList } from "../history/HistoryList";
import { NowPlayingCard } from "./NowPlayingCard";
import { isInVoice, type PlayerView } from "./playerState";
import { QueueList } from "./QueueList";
import { type EnqueueHandler, SearchPanel } from "./SearchPanel";
import { ToastProvider, useToast } from "./Toaster";
import { TransportControls } from "./TransportControls";
import { usePlayerActions } from "./usePlayerActions";
import { usePlayerStream } from "./usePlayerStream";
import { VoiceChannelPicker } from "./VoiceChannelPicker";
import { VolumeSlider } from "./VolumeSlider";

type SideTab = "queue" | "search" | "history" | "errors";
type Panel = "player" | SideTab;

export function PlayerPage(props: { guildId: string; initial: PlayerView; initialTab?: SideTab }) {
  return (
    <ToastProvider>
      <Player {...props} />
    </ToastProvider>
  );
}

function Player({
  guildId,
  initial,
  initialTab,
}: {
  guildId: string;
  initial: PlayerView;
  initialTab?: SideTab;
}) {
  const notify = useToast();
  const onNotice = useCallback(
    (event: { level: "info" | "error"; message: string }) => notify(event.message, event.level),
    [notify],
  );
  const { view, connection } = usePlayerStream(guildId, initial, onNotice);
  const actions = usePlayerActions(guildId);
  const { run } = actions;
  const mobile = useMediaQuery(useTheme().breakpoints.down("md"));
  const [panel, setPanel] = useState<Panel>(initialTab ?? "player");
  const [tab, setTab] = useState<SideTab>(
    initialTab ?? (view.snapshot?.current ? "queue" : "search"),
  );
  const [picker, setPicker] = useState<{
    title: string;
    proceed: (channelId: string) => void;
  } | null>(null);

  /** In voice: run now. Otherwise ask for a channel first (F10's picker flow). */
  const withChannel = (title: string, then: (voiceChannelId: string | undefined) => void) => {
    if (isInVoice(view.snapshot)) then(undefined);
    else setPicker({ title, proceed: then });
  };

  const onEnqueue: EnqueueHandler = (target, position) =>
    withChannel("Play in…", async (voiceChannelId) => {
      const ok = await run({
        type: "play",
        input:
          "track" in target
            ? { track: { source: target.track.source, sourceId: target.track.sourceId } }
            : { query: target.url },
        position,
        ...(voiceChannelId ? { voiceChannelId } : {}),
        ...("playlist" in target && target.playlist !== undefined
          ? { playlist: target.playlist }
          : {}),
      });
      if (ok) notify(position === "next" ? "Playing next" : "Added to the queue", "success");
    });

  const offline = !view.botOnline;
  const nowPlaying = (
    <NowPlayingCard view={view}>
      <TransportControls
        view={view}
        actions={actions}
        withChannel={withChannel}
        onMove={() =>
          setPicker({
            title: "Move to…",
            proceed: (id) => void run({ type: "join", voiceChannelId: id }),
          })
        }
      />
      <VolumeSlider view={view} run={run} />
    </NowPlayingCard>
  );
  const lists: Record<SideTab, ReactNode> = {
    queue: <QueueList view={view} run={run} />,
    search: <SearchPanel guildId={guildId} disabled={offline} onEnqueue={onEnqueue} />,
    history: (
      <HistoryList
        guildId={guildId}
        playKey={
          view.snapshot?.current
            ? `${view.snapshot.current.id}:${view.snapshot.currentStartedAt}`
            : null
        }
        disabled={offline}
        onRequeue={(entry) => onEnqueue({ track: entry.track }, "end")}
      />
    ),
    errors: <ErrorList guildId={guildId} lastErrorAt={view.snapshot?.lastError?.at ?? null} />,
  };

  return (
    <Stack spacing={2} sx={{ pb: mobile ? 8 : 0 }}>
      <Stack
        direction="row"
        spacing={1}
        sx={{ alignItems: "center", justifyContent: "space-between" }}
      >
        <Typography variant="h5" component="h1" noWrap>
          {view.meta?.name ?? "Player"}
        </Typography>
        <Chip
          size="small"
          variant="outlined"
          color={connection === "live" ? "success" : "warning"}
          label={
            connection === "live"
              ? "Live"
              : connection === "connecting"
                ? "Connecting…"
                : "Reconnecting…"
          }
        />
      </Stack>
      {offline && (
        <Alert severity="error">The bot is offline. Controls come back when it does.</Alert>
      )}

      {mobile ? (
        <>
          {panel === "player" ? nowPlaying : lists[panel]}
          <Paper sx={{ position: "fixed", bottom: 0, left: 0, right: 0, zIndex: 2 }} elevation={3}>
            <BottomNavigation
              value={panel}
              onChange={(_, value: Panel) => setPanel(value)}
              showLabels
            >
              <BottomNavigationAction value="player" label="Player" icon={<PlayCircleIcon />} />
              <BottomNavigationAction value="queue" label="Queue" icon={<QueueMusicIcon />} />
              <BottomNavigationAction value="search" label="Search" icon={<SearchIcon />} />
              <BottomNavigationAction value="history" label="History" icon={<HistoryIcon />} />
              <BottomNavigationAction value="errors" label="Errors" icon={<ErrorIcon />} />
            </BottomNavigation>
          </Paper>
        </>
      ) : (
        // The deck in the middle, the lists under it.
        <Stack spacing={4} sx={{ alignItems: "center" }}>
          <Box sx={{ width: "100%", maxWidth: 560 }}>{nowPlaying}</Box>
          <Box sx={{ width: "100%", maxWidth: 760 }}>
            <Tabs
              value={tab}
              onChange={(_, value: SideTab) => setTab(value)}
              centered
              sx={{ mb: 2 }}
            >
              <Tab value="queue" label="Queue" icon={<LibraryMusicIcon />} iconPosition="start" />
              <Tab value="search" label="Search" icon={<SearchIcon />} iconPosition="start" />
              <Tab value="history" label="History" icon={<HistoryIcon />} iconPosition="start" />
              <Tab value="errors" label="Errors" icon={<ErrorIcon />} iconPosition="start" />
            </Tabs>
            <Box>{lists[tab]}</Box>
          </Box>
        </Stack>
      )}

      <VoiceChannelPicker
        meta={view.meta}
        open={picker !== null}
        title={picker?.title ?? ""}
        onClose={() => setPicker(null)}
        onPick={(channelId) => {
          picker?.proceed(channelId);
          setPicker(null);
        }}
      />
    </Stack>
  );
}
