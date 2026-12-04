import {
  Avatar,
  Box,
  Container,
  List,
  ListItem,
  ListItemAvatar,
  ListItemText,
  Skeleton,
  Stack,
  Typography,
} from "@mui/material";
import { Suspense } from "react";
import { UserMenu } from "@/features/auth/UserMenu";
import { requireSession, withDiscordLogin } from "@/server/auth/session";
import { services } from "@/server/services";

/** F08's minimal guild list; F09 replaces it with the real picker. */
export default function GuildsPage() {
  return (
    <Container maxWidth="sm" sx={{ py: 4 }}>
      <Suspense fallback={<Skeleton variant="rounded" height={240} />}>
        <Guilds />
      </Suspense>
    </Container>
  );
}

async function Guilds() {
  const user = await requireSession();
  const guilds = await withDiscordLogin(() => services().guildAccess.listAccessibleGuilds(user));
  return (
    <Stack spacing={2}>
      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <Typography variant="h5" component="h1">
          Your servers
        </Typography>
        <UserMenu user={{ name: user.name, image: user.image }} />
      </Box>
      {guilds.length === 0 ? (
        <Typography color="text.secondary">None of your servers has the bot yet.</Typography>
      ) : (
        <List>
          {guilds.map((guild) => (
            <ListItem key={guild.id}>
              <ListItemAvatar>
                <Avatar src={guild.iconUrl ?? undefined}>{guild.name.slice(0, 1)}</Avatar>
              </ListItemAvatar>
              <ListItemText primary={guild.name} />
            </ListItem>
          ))}
        </List>
      )}
    </Stack>
  );
}
