import type { Actor, GuildMeta, UserGuild } from "@hovorylka/shared";
import { ForbiddenError } from "./errors.ts";

/** The logged-in user as the server sees it. Only `id` / `name` / `image` ever reach the client. */
export interface SessionUser {
  /** Better Auth user id. */
  id: string;
  /** Discord user id (the bot's `Actor.userId`). */
  discordId: string;
  name: string;
  image: string | null;
}

export interface UserGuildsSource {
  list(userId: string, options?: { refresh?: boolean }): Promise<UserGuild[]>;
}

export interface GuildDirectory {
  getBotGuildIds(): Promise<string[]>;
  /** One MGET: `null` where the bot has no meta. */
  getGuildMetas(guildIds: string[]): Promise<(GuildMeta | null)[]>;
}

export interface GuildSummary {
  id: string;
  name: string;
  iconUrl: string | null;
}

/** A shared guild, with the bot's data about it (voice channels...) for callers that need more. */
export interface AccessibleGuild extends GuildSummary {
  meta: GuildMeta | null;
}

const ADMINISTRATOR = 1n << 3n;
const MANAGE_GUILD = 1n << 5n;

/**
 * The one access rule (F08): a user may see and control a guild if they are a member AND the bot
 * is in it. Every page, server action, route handler and SSE stream that touches a guild calls
 * `assertCanControl` first.
 */
export class GuildAccessService {
  constructor(
    private readonly userGuilds: UserGuildsSource,
    private readonly directory: GuildDirectory,
  ) {}

  async listAccessibleGuilds(
    user: SessionUser,
    options: { refresh?: boolean } = {},
  ): Promise<AccessibleGuild[]> {
    const [mine, botIds] = await Promise.all([
      this.userGuilds.list(user.id, options),
      this.directory.getBotGuildIds(),
    ]);
    const bot = new Set(botIds);
    const shared = mine.filter((guild) => bot.has(guild.id));
    // The bot's name/icon are fresher than the user's cached list.
    const metas = await this.directory.getGuildMetas(shared.map((guild) => guild.id));
    return shared
      .map((guild, i) => {
        const meta = metas[i] ?? null;
        return meta
          ? { id: guild.id, name: meta.name, iconUrl: meta.iconUrl, meta }
          : { id: guild.id, name: guild.name, iconUrl: guildIconUrl(guild), meta };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  /** Guilds the user could add the bot to: they can manage them and the bot isn't there (F09's CTA). */
  async listInvitableGuilds(user: SessionUser): Promise<GuildSummary[]> {
    const [mine, botIds] = await Promise.all([
      this.userGuilds.list(user.id),
      this.directory.getBotGuildIds(),
    ]);
    const bot = new Set(botIds);
    return mine
      .filter((guild) => !bot.has(guild.id) && canManage(guild))
      .map((guild) => ({ id: guild.id, name: guild.name, iconUrl: guildIconUrl(guild) }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  /** Throws `ForbiddenError` unless the user may control `guildId`. */
  async assertCanControl(user: SessionUser, guildId: string): Promise<void> {
    const [mine, botIds] = await Promise.all([
      this.userGuilds.list(user.id),
      this.directory.getBotGuildIds(),
    ]);
    if (!botIds.includes(guildId) || !mine.some((guild) => guild.id === guildId)) {
      throw new ForbiddenError();
    }
  }

  /** The bridge actor comes from the session, never from the client. */
  toActor(user: SessionUser): Actor {
    return {
      userId: user.discordId,
      displayName: user.name,
      ...(user.image ? { avatarUrl: user.image } : {}),
      origin: "dashboard",
    };
  }
}

export function canManage(guild: UserGuild): boolean {
  if (guild.owner) return true;
  const permissions = BigInt(guild.permissions);
  return (permissions & (ADMINISTRATOR | MANAGE_GUILD)) !== 0n;
}

export function guildIconUrl(guild: Pick<UserGuild, "id" | "icon">): string | null {
  if (!guild.icon) return null;
  const ext = guild.icon.startsWith("a_") ? "gif" : "png";
  return `https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.${ext}`;
}
