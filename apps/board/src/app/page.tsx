import { Box, Container, Stack, Typography } from "@mui/material";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { LoginButton } from "@/features/auth/LoginButton";
import { SpinningRecord } from "@/features/auth/SpinningRecord";
import { Garland } from "@/features/holidays/Garland";
import { HolidayToggle } from "@/features/holidays/HolidayToggle";
import { getPageUser } from "@/server/auth/session";

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <Container maxWidth="sm">
      <Garland top={0} />
      <Stack
        spacing={3}
        sx={{
          minHeight: "100vh",
          justifyContent: "center",
          alignItems: "center",
          textAlign: "center",
        }}
      >
        <SpinningRecord />
        <Typography variant="h3" component="h1">
          Hovorylka
        </Typography>
        <Typography color="textSecondary">
          Music for your Discord server. Pick songs, build the queue and run the deck together.
        </Typography>
        <Suspense>
          <Login searchParams={searchParams} />
        </Suspense>
        <Typography variant="caption" color="textSecondary">
          Discord shares your name, avatar, email and server list. Never your messages.
        </Typography>
      </Stack>
      <Box sx={{ position: "fixed", right: 16, bottom: 16 }}>
        <HolidayToggle />
      </Box>
    </Container>
  );
}

/** Skips the login for a user who still has a session. */
async function Login({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  const reauth = (await searchParams).reauth !== undefined;
  // With ?reauth the session is fine but Discord rejected the token: /guilds would bounce right back.
  if (!reauth && (await getPageUser())) redirect("/guilds");
  return <LoginButton reauth={reauth} />;
}
