/**
 * @hovorylka/shared: the bot <-> board contract.
 *
 * Must stay runtime-agnostic (no Bun- or Node-only APIs): it is imported by the bot (Bun)
 * and by the board (Next.js on Node). Schemas and Redis key builders land here in F06.
 */
export const BRIDGE_PROTOCOL_VERSION = 1 as const;
export type BridgeProtocolVersion = typeof BRIDGE_PROTOCOL_VERSION;

export { type Actor, ActorSchema, SnowflakeSchema } from "./actor.ts";
export { keys } from "./keys.ts";
