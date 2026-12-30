"use client";

import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { QueueItemDto } from "@hovorylka/shared";
import ClearAllIcon from "@mui/icons-material/ClearAll";
import DeleteIcon from "@mui/icons-material/Delete";
import DragIndicatorIcon from "@mui/icons-material/DragIndicator";
import ShuffleIcon from "@mui/icons-material/Shuffle";
import {
  Avatar,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogTitle,
  IconButton,
  ListItemText,
  Stack,
  Typography,
} from "@mui/material";
import { useVirtualizer } from "@tanstack/react-virtual";
import { memo, useRef, useState } from "react";
import { Artwork } from "./Artwork";
import { formatTime, moveItem, type PlayerView } from "./playerState";
import type { RunAction } from "./usePlayerActions";

const ROW_HEIGHT = 56;

/** The queue: drag to reorder (optimistic), remove, shuffle, clear. Virtualized for long queues. */
export function QueueList({ view, run }: { view: PlayerView; run: RunAction }) {
  const queue = view.snapshot?.queue ?? [];
  const disabled = !view.botOnline;
  const [confirmClear, setConfirmClear] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({
    count: queue.length,
    getScrollElement: () => scroller.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 8,
  });
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const itemId = String(active.id);
    const toIndex = queue.findIndex((item) => item.id === over.id);
    if (toIndex < 0) return;
    void run({ type: "queueMove", itemId, toIndex }, (v) =>
      v.snapshot
        ? { ...v, snapshot: { ...v.snapshot, queue: moveItem(v.snapshot.queue, itemId, toIndex) } }
        : v,
    );
  };

  // Live tracks count as 0, like the bot.
  const totalMs = queue.reduce((sum, item) => sum + (item.track.durationMs ?? 0), 0);

  return (
    <Stack spacing={1}>
      <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between" }}>
        <Typography variant="body2" color="textSecondary">
          {queue.length === 0
            ? "The queue is empty."
            : `${queue.length} tracks · ${formatTime(totalMs)}`}
        </Typography>
        <Stack direction="row">
          <IconButton
            aria-label="Shuffle"
            disabled={disabled || queue.length < 2}
            onClick={() => void run({ type: "queueShuffle" })}
          >
            <ShuffleIcon />
          </IconButton>
          <IconButton
            aria-label="Clear the queue"
            disabled={disabled || queue.length === 0}
            onClick={() => setConfirmClear(true)}
          >
            <ClearAllIcon />
          </IconButton>
        </Stack>
      </Stack>

      <Box
        ref={scroller}
        sx={{ maxHeight: { xs: "60vh", md: "max(320px, calc(100vh - 480px))" }, overflow: "auto" }}
      >
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext
            items={queue.map((item) => item.id)}
            strategy={verticalListSortingStrategy}
          >
            <Box sx={{ height: virtualizer.getTotalSize(), position: "relative" }}>
              {virtualizer.getVirtualItems().map((row) => {
                const item = queue[row.index];
                return item ? (
                  <QueueRow
                    key={item.id}
                    item={item}
                    index={row.index}
                    top={row.start}
                    disabled={disabled}
                    onRemove={() => void run({ type: "queueRemove", itemId: item.id })}
                  />
                ) : null;
              })}
            </Box>
          </SortableContext>
        </DndContext>
      </Box>

      <Dialog open={confirmClear} onClose={() => setConfirmClear(false)}>
        <DialogTitle>Clear all {queue.length} tracks from the queue?</DialogTitle>
        <DialogActions>
          <Button onClick={() => setConfirmClear(false)}>Cancel</Button>
          <Button
            color="error"
            variant="contained"
            onClick={() => {
              setConfirmClear(false);
              void run({ type: "queueClear" });
            }}
          >
            Clear
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}

const QueueRow = memo(function QueueRow({
  item,
  index,
  top,
  disabled,
  onRemove,
}: {
  item: QueueItemDto;
  index: number;
  top: number;
  disabled: boolean;
  onRemove: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id,
    disabled,
  });
  const { track, requestedBy } = item;
  return (
    <Stack
      ref={setNodeRef}
      direction="row"
      spacing={1}
      sx={{
        position: "absolute",
        top,
        left: 0,
        right: 0,
        height: ROW_HEIGHT,
        alignItems: "center",
        px: 0.5,
        bgcolor: isDragging ? "action.selected" : "transparent",
        zIndex: isDragging ? 1 : 0,
        borderRadius: 1,
      }}
      style={{ transform: CSS.Translate.toString(transform), transition }}
    >
      <IconButton
        size="small"
        aria-label="Drag to reorder"
        // Without touch-action a finger scrolls the list instead of dragging the row.
        sx={{ cursor: "grab", touchAction: "none" }}
        disabled={disabled}
        {...attributes}
        {...listeners}
      >
        <DragIndicatorIcon fontSize="small" />
      </IconButton>
      <Typography variant="caption" color="textSecondary" sx={{ width: 24, textAlign: "right" }}>
        {index + 1}
      </Typography>
      <Artwork src={track.artworkUrl} size={40} />
      <ListItemText
        primary={track.title}
        secondary={track.artists.join(", ")}
        slotProps={{ primary: { noWrap: true, variant: "body2" }, secondary: { noWrap: true } }}
        sx={{ minWidth: 0, flex: 1 }}
      />
      <Typography variant="caption" color="textSecondary">
        {track.durationMs === null ? "LIVE" : formatTime(track.durationMs)}
      </Typography>
      <Avatar
        src={requestedBy.avatarUrl}
        alt={requestedBy.displayName}
        sx={{ width: 20, height: 20, fontSize: 11 }}
      >
        {requestedBy.displayName.slice(0, 1)}
      </Avatar>
      <IconButton size="small" aria-label="Remove" disabled={disabled} onClick={onRemove}>
        <DeleteIcon fontSize="small" />
      </IconButton>
    </Stack>
  );
});
