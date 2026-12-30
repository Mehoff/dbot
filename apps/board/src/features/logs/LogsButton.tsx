"use client";

import ReceiptLongIcon from "@mui/icons-material/ReceiptLong";
import { IconButton, Tooltip } from "@mui/material";
import NextLink from "next/link";
import { useParams } from "next/navigation";

/** The top bar's way to the logs. They belong to one server, so it only shows inside one. */
export function LogsButton() {
  const { guildId } = useParams<{ guildId?: string }>();
  if (!guildId) return null;
  return (
    <Tooltip title="Logs">
      <IconButton component={NextLink} href={`/guilds/${guildId}/logs`} aria-label="Logs">
        <ReceiptLongIcon />
      </IconButton>
    </Tooltip>
  );
}
