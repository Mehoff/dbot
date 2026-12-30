"use client";

import MusicNoteIcon from "@mui/icons-material/MusicNote";
import { Box } from "@mui/material";
import { artworkZoom } from "./artworkZoom";

/** A square cover, or a note when the track has none. */
export function Artwork({ src, size }: { src: string | null | undefined; size: number }) {
  return (
    <Box
      sx={{
        width: size,
        height: size,
        flexShrink: 0,
        display: "grid",
        placeItems: "center",
        overflow: "hidden",
        borderRadius: 0.8,
        bgcolor: "action.selected",
        color: "text.disabled",
      }}
    >
      {src ? (
        <Box
          component="img"
          src={src}
          alt=""
          loading="lazy"
          sx={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            transform: `scale(${artworkZoom(src)})`,
          }}
        />
      ) : (
        <MusicNoteIcon fontSize="small" />
      )}
    </Box>
  );
}
