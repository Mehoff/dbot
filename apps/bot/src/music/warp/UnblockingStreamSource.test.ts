import { describe, expect, test } from "bun:test";
import { track } from "../../player/__fixtures__/fakes.ts";
import { StreamUnavailableError } from "../streams/StreamResolver.ts";
import type { ChainResult } from "../streams/StreamResolverChain.ts";
import { UnblockingStreamSource } from "./UnblockingStreamSource.ts";

const result: ChainResult = { resolver: "fake", stream: { kind: "url", url: "https://x" } };
const blocked = new StreamUnavailableError("bot_check", "not a bot");
const removed = new StreamUnavailableError("removed", "gone");

function setup(answers: (ChainResult | Error)[], recovered: boolean | "never" = true) {
  const calls = { resolve: 0, recover: 0 };
  const warp = {
    reconnected: false,
    settling: Promise.resolve(),
    recover: () => {
      calls.recover++;
      return recovered === "never" ? new Promise<boolean>(() => {}) : Promise.resolve(recovered);
    },
    settled: () => warp.settling,
    reconnectedSince: () => warp.reconnected,
  };
  const streams = {
    resolveStream: async () => {
      const answer = answers[calls.resolve++];
      if (!answer || answer instanceof Error) throw answer;
      return answer;
    },
  };
  return { calls, warp, source: new UnblockingStreamSource(streams, warp, { maxWaitMs: 30 }) };
}

const signal = new AbortController().signal;

describe("UnblockingStreamSource", () => {
  test("a bot-checked track plays after a reset", async () => {
    const { source, calls } = setup([blocked, result]);
    expect(await source.resolveStream(track("a"), signal)).toBe(result);
    expect(calls).toEqual({ resolve: 2, recover: 1 });
  });

  test("only tries again once", async () => {
    const { source, calls } = setup([blocked, blocked, result]);
    expect(source.resolveStream(track("a"), signal)).rejects.toBe(blocked);
    await Bun.sleep(0);
    expect(calls).toEqual({ resolve: 2, recover: 1 });
  });

  test("keeps the original error when the reset doesn't help or takes too long", async () => {
    for (const recovered of [false, "never"] as const) {
      const { source } = setup([blocked, result], recovered);
      await expect(source.resolveStream(track("a"), signal)).rejects.toBe(blocked);
    }
  });

  test("other failures never cause a reset", async () => {
    const { source, calls } = setup([removed, result]);
    await expect(source.resolveStream(track("a"), signal)).rejects.toBe(removed);
    expect(calls).toEqual({ resolve: 1, recover: 0 });
  });

  test("a request cut by another guild's reset is repeated", async () => {
    const { source, warp, calls } = setup([
      new StreamUnavailableError("unknown", "refused"),
      result,
    ]);
    warp.reconnected = true;
    expect(await source.resolveStream(track("a"), signal)).toBe(result);
    expect(calls.recover).toBe(0);
  });

  test("waits for a reset in progress before asking YouTube", async () => {
    const { source, warp, calls } = setup([result]);
    const reset = Promise.withResolvers<void>();
    warp.settling = reset.promise;
    const pending = source.resolveStream(track("a"), signal);
    await Bun.sleep(5);
    expect(calls.resolve).toBe(0);
    reset.resolve();
    expect(await pending).toBe(result);
  });

  test("a skip ends the wait", async () => {
    const { source, calls } = setup([blocked, result], "never");
    const controller = new AbortController();
    const pending = source.resolveStream(track("a"), controller.signal);
    await Bun.sleep(5);
    controller.abort(new Error("skipped"));
    await expect(pending).rejects.toThrow("skipped");
    expect(calls.resolve).toBe(1);
  });
});
