import type { PlayerSnapshot } from "@hovorylka/shared";
import { botInviteUrl, type GuildOverview, toGuildCard } from "../features/guilds/model.ts";
import type {
  AccessibleGuild,
  GuildAccessService,
  GuildSummary,
  SessionUser,
} from "./GuildAccessService.ts";

export interface OverviewBridge {
  isBotOnline(): Promise<boolean>;
  getSnapshots(guildIds: string[]): Promise<(PlayerSnapshot | null)[]>;
}

type Access = Pick<GuildAccessService, "listAccessibleGuilds" | "listInvitableGuilds">;

/** F09: the `/guilds` page and `GET /api/guilds/summary` build the same DTO here. */
export class GuildOverviewService {
  constructor(
    private readonly access: Access,
    private readonly bridge: OverviewBridge,
    private readonly clientId: string,
    /** Where Discord returns to from a bot invite. */
    private readonly inviteReturnUrl: string,
  ) {}

  async load(user: SessionUser): Promise<GuildOverview> {
    // Accessible first: it fills the cache of the user's guilds, and invitable reuses it.
    const [guilds, botOnline] = await Promise.all([
      this.access.listAccessibleGuilds(user),
      this.bridge.isBotOnline(),
    ]);
    const [invitable, snapshots] = await Promise.all([
      this.access.listInvitableGuilds(user),
      this.bridge.getSnapshots(guilds.map((guild) => guild.id)),
    ]);
    return {
      botOnline,
      guilds: guilds.map((guild: AccessibleGuild, i) =>
        toGuildCard(guild, snapshots[i] ?? null, guild.meta, botOnline),
      ),
      invitable: invitable.map((guild: GuildSummary) => ({
        ...guild,
        inviteUrl: botInviteUrl(this.clientId, this.inviteReturnUrl, guild.id),
      })),
      inviteUrl: botInviteUrl(this.clientId, this.inviteReturnUrl),
    };
  }
}
