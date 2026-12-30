"use client";

import { Avatar, IconButton, ListItemText, Menu, MenuItem } from "@mui/material";
import { useState } from "react";
import { logout } from "./logout";

/** Only what the client may see: name and avatar (never ids or tokens). */
export interface PublicUser {
  name: string;
  image: string | null;
}

export function UserMenu({ user }: { user: PublicUser }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return (
    <>
      <IconButton onClick={(event) => setAnchor(event.currentTarget)} aria-label="Account">
        <Avatar
          src={user.image ?? undefined}
          alt={user.name}
          sx={{ width: { xs: 32, sm: 40 }, height: { xs: 32, sm: 40 } }}
        >
          {user.name.slice(0, 1)}
        </Avatar>
      </IconButton>
      <Menu anchorEl={anchor} open={anchor !== null} onClose={() => setAnchor(null)}>
        <MenuItem disabled>
          <ListItemText primary={user.name} />
        </MenuItem>
        <MenuItem onClick={() => void logout()}>Log out</MenuItem>
      </Menu>
    </>
  );
}
