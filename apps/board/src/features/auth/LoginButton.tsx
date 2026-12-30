"use client";

import { Alert, Button, Stack } from "@mui/material";
import { useState } from "react";
import { authClient } from "@/lib/authClient";
import { DiscordIcon } from "./DiscordIcon";

/** Discord's brand color ("Blurple") and a darker shade for hover. */
const BLURPLE = "#5865F2";
const BLURPLE_HOVER = "#4752C4";

/** "Login with Discord". `reauth`: after a revoked/expired Discord grant, it says why. */
export function LoginButton({ reauth }: { reauth: boolean }) {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function login() {
    setPending(true);
    setFailed(false);
    const { error } = await authClient.signIn.social({
      provider: "discord",
      callbackURL: "/guilds",
    });
    // On success the browser is already navigating to Discord.
    if (error) {
      setFailed(true);
      setPending(false);
    }
  }

  return (
    <Stack spacing={2} sx={{ alignItems: "center" }}>
      {reauth && <Alert severity="info">Your Discord login has expired. Log in again.</Alert>}
      {failed && <Alert severity="error">Couldn't start the Discord login. Try again.</Alert>}
      <Button
        variant="contained"
        size="large"
        disableElevation
        startIcon={<DiscordIcon />}
        onClick={login}
        loading={pending}
        loadingPosition="start"
        sx={{
          px: 3,
          py: 1.25,
          bgcolor: BLURPLE,
          color: "#fff",
          fontSize: "1rem",
          fontWeight: 600,
          textTransform: "none",
          "&:hover": { bgcolor: BLURPLE_HOVER },
          // Stays on brand while the redirect to Discord loads.
          "&.Mui-disabled": { bgcolor: BLURPLE_HOVER, color: "#fff" },
        }}
      >
        Login with Discord
      </Button>
    </Stack>
  );
}
