"use client";

import { Box, Card, CardActionArea, Typography } from "@mui/material";
import NextLink from "next/link";
import { colors } from "../../theme/theme";

/** The last card in the server list: where the bot can go next. */
export function AddServerCard() {
  return (
    <Card
      variant="outlined"
      sx={{
        height: "100%",
        borderStyle: "dashed",
        borderColor: "text.disabled",
        transition: "border-color 200ms",
        "&:hover": { borderColor: "primary.main" },
        "& .plus": { transformOrigin: "160px 64px", transition: "transform 200ms" },
        "&:hover .plus": { transform: "scale(1.12)" },
        "@media (prefers-reduced-motion: reduce)": { "& .plus": { transition: "none" } },
      }}
    >
      <CardActionArea
        component={NextLink}
        href="/guilds/add"
        sx={{
          height: "100%",
          minHeight: 194,
          p: 2,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 1,
        }}
      >
        <InviteIllustration />
        <Typography variant="subtitle1">Add Hovorylka to a server</Typography>
      </CardActionArea>
    </Card>
  );
}

/** The bot (a record in headphones) on its way through the plus into a server's channel list. */
function InviteIllustration() {
  return (
    <Box
      component="svg"
      viewBox="0 0 320 128"
      aria-hidden
      sx={(theme) => {
        const { palette } = theme.vars ?? theme;
        return {
          width: "100%",
          maxWidth: 300,
          "& .line": { stroke: palette.text.disabled, fill: "none", strokeLinecap: "round" },
          "& .surface": { fill: palette.background.default, stroke: palette.text.disabled },
          "& .muted": { fill: palette.text.disabled },
          "& .accent": { fill: palette.primary.main },
          "& .accentLine": { stroke: palette.primary.main, fill: "none", strokeLinecap: "round" },
          "& .onAccent": { stroke: palette.primary.contrastText, strokeLinecap: "round" },
          "& .second": { fill: palette.secondary.main },
        };
      }}
    >
      {/* The way in. */}
      <path className="line" d="M92 50 Q112 34 130 50" strokeWidth="2" strokeDasharray="1 7" />
      <path className="line" d="M190 78 Q208 94 226 78" strokeWidth="2" strokeDasharray="1 7" />

      {/* The bot. */}
      <g transform="rotate(-8 54 66)">
        <circle cx="54" cy="68" r="32" fill="#17151D" stroke="#6F6880" strokeWidth="1.5" />
        <circle cx="54" cy="68" r="27" fill="none" stroke="#3A3547" />
        <circle cx="54" cy="68" r="23" fill="none" stroke="#3A3547" />
        <circle cx="54" cy="68" r="18" fill={colors.amber} />
        <circle cx="48" cy="65" r="2.6" fill="#17151D" />
        <circle cx="60" cy="65" r="2.6" fill="#17151D" />
        <path
          d="M48 73 Q54 79 60 73"
          fill="none"
          stroke="#17151D"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <path d="M20 66 A34 34 0 0 1 88 66" fill="none" stroke="#A49DB0" strokeWidth="5" />
        <rect className="second" x="13" y="58" width="12" height="22" rx="6" />
        <rect className="second" x="83" y="58" width="12" height="22" rx="6" />
      </g>

      {/* The server: its channels, with the voice one about to get the bot. */}
      <rect className="surface" x="232" y="26" width="76" height="80" rx="12" strokeWidth="1.5" />
      <circle className="second" cx="246" cy="41" r="6" />
      <rect className="muted" x="257" y="38" width="36" height="6" rx="3" />
      <rect className="muted" x="242" y="57" width="6" height="6" rx="2" opacity="0.6" />
      <rect className="muted" x="254" y="57" width="42" height="6" rx="3" opacity="0.6" />
      <rect className="accent" x="238" y="69" width="64" height="14" rx="5" opacity="0.25" />
      <circle className="accent" cx="245" cy="76" r="3.5" />
      <rect className="accent" x="254" y="73" width="32" height="6" rx="3" />
      <rect className="muted" x="242" y="90" width="6" height="6" rx="2" opacity="0.6" />
      <rect className="muted" x="254" y="90" width="28" height="6" rx="3" opacity="0.6" />

      {/* Notes and sparks around the plus. */}
      <path className="accentLine" d="M118 100 V84 L129 81 V97" strokeWidth="2.4" />
      <ellipse className="accent" cx="114.5" cy="100.5" rx="4.5" ry="3.5" />
      <ellipse className="accent" cx="125.5" cy="97.5" rx="4.5" ry="3.5" />
      <path className="line" d="M204 24 V12" strokeWidth="2.4" />
      <path className="line" d="M204 12 Q212 13 211 20" strokeWidth="2.4" />
      <ellipse className="muted" cx="200.5" cy="24.5" rx="4.5" ry="3.5" />
      <circle className="second" cx="122" cy="18" r="3" />
      <circle className="second" cx="200" cy="112" r="2.5" />
      <circle className="muted" cx="146" cy="116" r="2" />

      <g className="plus">
        <circle className="accent" cx="160" cy="64" r="36" opacity="0.18" />
        <circle className="accent" cx="160" cy="64" r="26" />
        <path className="onAccent" d="M160 53 V75 M149 64 H171" strokeWidth="4.5" />
      </g>
    </Box>
  );
}
