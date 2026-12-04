"use client";

import { Alert, Button, Stack } from "@mui/material";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/authClient";

/** "Login with Discord". After a revoked/expired Discord grant (`?reauth=1`) it says why. */
export function LoginButton() {
  const reauth = useSearchParams().has("reauth");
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
      <Button variant="contained" size="large" onClick={login} loading={pending}>
        Login with Discord
      </Button>
    </Stack>
  );
}
