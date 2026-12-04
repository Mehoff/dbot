import { z } from "zod";

const EnvSchema = z.object({
  /** 32+ random bytes: `openssl rand -base64 32`. Signs session cookies. */
  BETTER_AUTH_SECRET: z.string().min(32),
  /** The board's public origin, e.g. http://localhost:3000. */
  BETTER_AUTH_URL: z.url(),
  /** Same Discord application as the bot. */
  DISCORD_CLIENT_ID: z.string().regex(/^\d{17,20}$/),
  /** Board-only: never give it to the bot or the browser. */
  DISCORD_CLIENT_SECRET: z.string().min(1),
  DATABASE_URL: z.url(),
  REDIS_URL: z.url(),
  /** F09's "Add bot" button. */
  NEXT_PUBLIC_BOT_INVITE_URL: z.url().optional(),
});
export type Env = z.infer<typeof EnvSchema>;

/** Throws one error that lists every bad variable (names only, never values). */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = EnvSchema.safeParse(
    // Empty strings from .env.example mean "not set".
    Object.fromEntries(Object.entries(source).filter(([, value]) => value !== "")),
  );
  if (result.success) return result.data;
  const problems = result.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`);
  throw new Error(`Invalid board env (see apps/board/.env.example):\n  ${problems.join("\n  ")}`);
}

let cached: Env | undefined;

/** Read lazily so `next build` works without secrets; `instrumentation.ts` calls it at boot to fail fast. */
export function env(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}
