import { z } from "zod";

export const SnowflakeSchema = z.string().regex(/^\d{17,20}$/, "must be a Discord snowflake");

/**
 * Who triggered an action. Built by the bot from a Discord interaction, or by the board from
 * the session (never from client input). PlayerController gets the same shape from both.
 */
export const ActorSchema = z.object({
  userId: SnowflakeSchema,
  displayName: z.string().min(1),
  avatarUrl: z.url().optional(),
});
export type Actor = z.infer<typeof ActorSchema>;
