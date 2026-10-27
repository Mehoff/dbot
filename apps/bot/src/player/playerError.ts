import { PLAYER_ERROR_MESSAGES, type PlayerErrorCode } from "@hovorylka/shared";

/** An expected failure of a player operation, with the user-facing text from the shared map. */
export interface PlayerError {
  readonly code: PlayerErrorCode;
  readonly message: string;
}

export function playerError(code: PlayerErrorCode): PlayerError {
  return { code, message: PLAYER_ERROR_MESSAGES[code] };
}
