/** Why a track's stream couldn't be played. Classified by the bot's stream resolvers. */
export const UNAVAILABLE_REASONS = [
  "age_restricted",
  "region_blocked",
  "private",
  "removed",
  "live_unsupported",
  /** "Sign in to confirm you're not a bot": needs cookies / a PO token / another IP. */
  "bot_check",
  /** F13: an age-restricted video still failed with the cookies: they need re-exporting. Set only by yt-dlp. */
  "cookies_rejected",
  "unknown",
] as const;
export type UnavailableReason = (typeof UNAVAILABLE_REASONS)[number];

/** Expected failures of a player operation. Track failures use their `UnavailableReason`. */
export const PLAYER_ERROR_CODES = [
  "not_in_guild",
  "no_voice_channel",
  "voice_channel_invalid",
  "missing_voice_permissions",
  "voice_connect_failed",
  "not_connected",
  "nothing_playing",
  "already_paused",
  "not_paused",
  "no_results",
  "queue_full",
  "item_not_found",
  "invalid_volume",
  "too_many_errors",
  ...UNAVAILABLE_REASONS,
] as const;
export type PlayerErrorCode = (typeof PLAYER_ERROR_CODES)[number];

/** The one place user-facing error text lives. Discord and the dashboard both show these. */
export const PLAYER_ERROR_MESSAGES: Record<PlayerErrorCode, string> = {
  not_in_guild: "The bot isn't in that server.",
  no_voice_channel: "Join a voice channel first, or pick one for the bot.",
  voice_channel_invalid: "That isn't a voice channel in this server.",
  missing_voice_permissions: "The bot needs Connect and Speak permissions in that voice channel.",
  voice_connect_failed: "Couldn't connect to the voice channel. Try again in a moment.",
  not_connected: "The bot isn't in a voice channel.",
  nothing_playing: "Nothing is playing.",
  already_paused: "Already paused.",
  not_paused: "Already playing.",
  no_results: "Nothing found for that.",
  queue_full: "The queue is full.",
  item_not_found: "That track is no longer in the queue.",
  invalid_volume: "Volume must be a whole number from 0 to 150.",
  too_many_errors: "Stopped after several tracks in a row failed to play.",
  age_restricted: "This video is age-restricted and the bot isn't logged in to YouTube.",
  region_blocked: "This track isn't available in the bot's region.",
  private: "This video is private.",
  removed: "This track has been removed or is unavailable.",
  live_unsupported: "Live streams aren't supported.",
  bot_check: "YouTube is blocking the bot right now. Try again later.",
  cookies_rejected:
    "This video is age-restricted and the bot's YouTube login has expired. Ask the bot owner to refresh the cookies.",
  unknown: "Couldn't play this track.",
};
