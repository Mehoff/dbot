import { describe, expect, test } from "bun:test";
import { ButtonHandler } from "./ButtonHandler.ts";
import { ComponentRegistry } from "./ComponentRegistry.ts";
import { buildCustomId, parseCustomId } from "./customId.ts";

class FakeHandler extends ButtonHandler {
  constructor(readonly prefix: string) {
    super();
  }
  async handle(): Promise<void> {}
}

describe("customId", () => {
  test("parses prefix:action", () => {
    expect(parseCustomId("player:skip")).toEqual({ prefix: "player", action: "skip" });
  });

  test("parses prefix:action:arg, keeping colons in the arg", () => {
    expect(parseCustomId("queue:remove:a:b")).toEqual({
      prefix: "queue",
      action: "remove",
      arg: "a:b",
    });
  });

  test.each(["", "player", ":skip", "player:", "pla yer:skip", "player:sk ip"])(
    "rejects %p",
    (id) => {
      expect(parseCustomId(id)).toBeNull();
    },
  );

  test("build round-trips through parse", () => {
    expect(parseCustomId(buildCustomId("player", "vol", "+10"))).toEqual({
      prefix: "player",
      action: "vol",
      arg: "+10",
    });
  });

  test("build rejects bad segments and ids over 100 chars", () => {
    expect(() => buildCustomId("pla:yer", "skip")).toThrow();
    expect(() => buildCustomId("player", "")).toThrow();
    expect(() => buildCustomId("player", "x", "a".repeat(100))).toThrow(/100/);
  });
});

describe("ComponentRegistry", () => {
  test("routes a customId to the handler for its prefix", () => {
    const player = new FakeHandler("player");
    const registry = new ComponentRegistry().register(player).register(new FakeHandler("queue"));
    expect(registry.resolveButton("player:pause")).toEqual({
      handler: player,
      id: { prefix: "player", action: "pause" },
    });
  });

  test("returns null for unknown prefixes and malformed ids", () => {
    const registry = new ComponentRegistry().register(new FakeHandler("player"));
    expect(registry.resolveButton("other:pause")).toBeNull();
    expect(registry.resolveButton("garbage")).toBeNull();
  });

  test("rejects duplicate and invalid prefixes", () => {
    const registry = new ComponentRegistry().register(new FakeHandler("player"));
    expect(() => registry.register(new FakeHandler("player"))).toThrow(/already registered/);
    expect(() => registry.register(new FakeHandler("a:b"))).toThrow(/Invalid/);
  });
});
