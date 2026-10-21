import { describe, expect, test } from "bun:test";
import { ActorSchema } from "./actor.ts";

describe("ActorSchema", () => {
  test("accepts a minimal actor", () => {
    const actor = { userId: "123456789012345678", displayName: "Illia" };
    expect(ActorSchema.parse(actor)).toEqual(actor);
  });

  test("accepts an avatar url", () => {
    const actor = {
      userId: "123456789012345678",
      displayName: "Illia",
      avatarUrl: "https://cdn.discordapp.com/avatars/1/a.png",
    };
    expect(ActorSchema.parse(actor)).toEqual(actor);
  });

  test("rejects a non-snowflake user id", () => {
    expect(ActorSchema.safeParse({ userId: "abc", displayName: "x" }).success).toBe(false);
  });

  test("rejects an empty display name", () => {
    expect(ActorSchema.safeParse({ userId: "123456789012345678", displayName: "" }).success).toBe(
      false,
    );
  });
});
