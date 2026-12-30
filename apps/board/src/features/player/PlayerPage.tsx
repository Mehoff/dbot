"use client";

import HistoryIcon from "@mui/icons-material/History";
import PlayCircleIcon from "@mui/icons-material/PlayCircle";
import QueueMusicIcon from "@mui/icons-material/QueueMusic";
import SearchIcon from "@mui/icons-material/Search";
import {
  BottomNavigation,
  BottomNavigationAction,
  Box,
  Chip,
  Paper,
  Stack,
  Tab,
  Tabs,
  useMediaQuery,
} from "@mui/material";
import { useTheme } from "@mui/material/styles";
import { type ReactNode, useCallback, useState } from "react";
import { PageHeading } from "../guilds/PageHeading";
import { HistoryList } from "../history/HistoryList";
import { ArtworkGlow } from "./ArtworkGlow";
import { MiniPlayer } from "./MiniPlayer";
import { NowPlayingCard } from "./NowPlayingCard";
import { isInVoice, type PlayerView } from "./playerState";
import { QueueList } from "./QueueList";
import { RelatedList } from "./RelatedList";
import { type EnqueueHandler, SearchPanel } from "./SearchPanel";
import { SessionControls } from "./SessionControls";
import { ToastProvider, useToast } from "./Toaster";
import { TransportControls } from "./TransportControls";
import type { WithChannel } from "./togglePlay";
import { usePlayerActions } from "./usePlayerActions";
import { usePlayerStream } from "./usePlayerStream";
import { VoiceChannelPicker } from "./VoiceChannelPicker";
import { VolumeSlider } from "./VolumeSlider";

type SideTab = "queue" | "search" | "history";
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
  const [searchOpened, setSearchOpened] = useState(false);
  const open = (next: Panel) => {
    setSearchOpened(next === "search");
    setPanel(next);
    if (next !== "player") setTab(next);
  };
  const [picker, setPicker] = useState<{
    title: string;
    proceed: (channelId: string) => void;
  } | null>(null);

  /** In voice: run now. Otherwise ask for a channel first (F10's picker flow). */
  const withChannel: WithChannel = (title, then) => {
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
      <TransportControls view={view} actions={actions} withChannel={withChannel} />
      <VolumeSlider view={view} run={run} />
      <SessionControls
        view={view}
        actions={actions}
        onMove={() =>
          setPicker({
            title: "Move to…",
            proceed: (id) => void run({ type: "join", voiceChannelId: id }),
          })
        }
      />
    </NowPlayingCard>
  );
  const lists: Record<SideTab, ReactNode> = {
    queue: (
      <Stack spacing={3}>
        <QueueList view={view} run={run} />
        <RelatedList guildId={guildId} view={view} onEnqueue={onEnqueue} />
      </Stack>
    ),
    search: (
      <SearchPanel
        guildId={guildId}
        disabled={offline}
        focus={searchOpened}
        onEnqueue={onEnqueue}
      />
    ),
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
  };

  const artwork = view.snapshot?.current?.track.artworkUrl;

  return (
    <Stack spacing={2} sx={{ pb: mobile ? 16 : 0 }}>
      {artwork && <ArtworkGlow src={artwork} />}
      <PageHeading title={view.meta?.name ?? "Player"} />
      {connection !== "live" && (
        <Chip
          size="small"
          variant="outlined"
          color="warning"
          label={connection === "connecting" ? "Connecting…" : "Reconnecting…"}
          sx={{ alignSelf: "center" }}
        />
      )}

      {mobile ? (
        <>
          {panel === "player" ? nowPlaying : lists[panel]}
          <Paper sx={{ position: "fixed", bottom: 0, left: 0, right: 0, zIndex: 2 }} elevation={3}>
            {panel !== "player" && (
              <MiniPlayer
                view={view}
                actions={actions}
                withChannel={withChannel}
                onOpen={() => open("player")}
              />
            )}
            <BottomNavigation value={panel} onChange={(_, value: Panel) => open(value)} showLabels>
              <BottomNavigationAction value="player" label="Player" icon={<PlayCircleIcon />} />
              <BottomNavigationAction value="queue" label="Queue" icon={<QueueMusicIcon />} />
              <BottomNavigationAction value="search" label="Search" icon={<SearchIcon />} />
              <BottomNavigationAction value="history" label="History" icon={<HistoryIcon />} />
            </BottomNavigation>
          </Paper>
        </>
      ) : (
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: "minmax(0, 5fr) minmax(0, 6fr)",
            gap: 4,
            alignItems: "start",
          }}
        >
          {/* The deck stays in view while a long history scrolls. */}
          <Box sx={{ position: "sticky", top: 104 }}>{nowPlaying}</Box>
          <Box>
            <Tabs
              value={tab}
              onChange={(_, value: SideTab) => open(value)}
              variant="fullWidth"
              sx={{ mb: 2 }}
            >
              <Tab value="queue" label="Queue" icon={<QueueMusicIcon />} iconPosition="start" />
              <Tab value="search" label="Search" icon={<SearchIcon />} iconPosition="start" />
              <Tab value="history" label="History" icon={<HistoryIcon />} iconPosition="start" />
            </Tabs>
            {lists[tab]}
          </Box>
        </Box>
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
