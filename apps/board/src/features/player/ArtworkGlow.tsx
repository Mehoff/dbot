"use client";

import { Box } from "@mui/material";
import { keyframes } from "@mui/material/styles";

const fadeIn = keyframes`from { opacity: 0; }`;

/** The current cover, blurred behind the whole page: every song tints it. */
export function ArtworkGlow({ src }: { src: string }) {
  return (
    <Box
      key={src}
      aria-hidden
      sx={(theme) => ({
        position: "fixed",
        inset: 0,
        zIndex: -1,
        pointerEvents: "none",
        backgroundImage: `url("${src}")`,
        backgroundSize: "cover",
        backgroundPosition: "center",
        filter: "blur(90px) saturate(1.5)",
        opacity: 0.16,
        mask: "linear-gradient(#000 20%, transparent 95%)",
        animation: `${fadeIn} 1.2s ease-out`,
        // Darkened, so text straight on the page stays readable over a white cover.
        ...theme.applyStyles("dark", {
          filter: "blur(90px) saturate(1.6) brightness(0.6)",
          opacity: 0.45,
        }),
      })}
    />
  );
}
