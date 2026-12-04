import { Container, Stack, Typography } from "@mui/material";
import { Suspense } from "react";
import { LoginButton } from "@/features/auth/LoginButton";

export default function Home() {
  return (
    <Container maxWidth="sm">
      <Stack
        spacing={3}
        sx={{
          minHeight: "100vh",
          justifyContent: "center",
          alignItems: "center",
          textAlign: "center",
        }}
      >
        <Typography variant="h3" component="h1">
          Hovorylka
        </Typography>
        <Typography color="text.secondary">
          Control the music bot in every server you share with it.
        </Typography>
        {/* Reads ?reauth on the client. */}
        <Suspense>
          <LoginButton />
        </Suspense>
      </Stack>
    </Container>
  );
}
