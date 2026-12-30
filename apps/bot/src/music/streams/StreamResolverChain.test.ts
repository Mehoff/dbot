import { describe, expect, test } from "bun:test";
import pino from "pino";
import type { Track } from "../Track.ts";
import {
  type ResolvedStream,
  type ResolveHints,
  type StreamResolver,
  StreamUnavailableError,
} from "./StreamResolver.ts";
import { StreamResolverChain } from "./StreamResolverChain.ts";

const logger = pino({ level: "silent" });

const track: Track = {
  source: "youtube",
  sourceId: "lYBUbBu4W08",
  title: "Never Gonna Give You Up",
  artists: ["Rick Astley"],
  durationMs: 214_000,
  url: "https://music.youtube.com/watch?v=lYBUbBu4W08",
  isLive: false,
};

type Behaviour = "ok" | "fail" | "hang" | StreamUnavailableError;

class FakeResolver implements StreamResolver {
  calls = 0;
  hints: ResolveHints | undefined;
  sawAbort = false;
  constructor(
    readonly name: string,
    private readonly behaviour: Behaviour,
    private readonly supported = true,
  ) {}
  supports() {
    return this.supported;
  }
  resolveStream(_track: Track, signal: AbortSignal, hints?: ResolveHints): Promise<ResolvedStream> {
    this.calls++;
    this.hints = hints;
    const { behaviour } = this;
    if (behaviour === "ok") return Promise.resolve({ kind: "url", url: `https://${this.name}` });
    if (behaviour === "hang") {
      return new Promise((_, reject) => {
        signal.addEventListener("abort", () => {
          this.sawAbort = true;
          reject(new Error("aborted"));
        });
      });
    }
    return Promise.reject(behaviour === "fail" ? new Error("boom") : behaviour);
  }
}

const never = new AbortController().signal;

describe("StreamResolverChain", () => {
  test("says what failed before the resolver that worked", async () => {
    const a = new FakeResolver("a", new StreamUnavailableError("bot_check", "blocked"));
    const chain = new StreamResolverChain([a, new FakeResolver("b", "ok")], logger, {
      now: () => 0,
    });
    expect((await chain.resolveStream(track, never)).fallback).toEqual({
      reason: "bot_check",
      detail: "a: blocked (0.0s); b: worked (0.0s)",
    });
    const clean = new StreamResolverChain([new FakeResolver("b", "ok")], logger);
    expect((await clean.resolveStream(track, never)).fallback).toBeUndefined();
  });

  test("when every resolver fails, the error has each one's text", async () => {
    const a = new FakeResolver("a", "fail");
    const b = new FakeResolver("b", new StreamUnavailableError("private", "is private"));
    const chain = new StreamResolverChain([a, b], logger, { now: () => 0 });
    await expect(chain.resolveStream(track, never)).rejects.toMatchObject({
      reason: "private",
      message: "a: boom (0.0s); b: is private (0.0s)",
    });
    await expect(chain.resolveStream(track, never)).rejects.toThrow("a: skipped");
  });

  test("tells each resolver why the earlier ones failed, in order", async () => {
    const a = new FakeResolver("a", new StreamUnavailableError("age_restricted", "age"));
    const b = new FakeResolver("b", "fail");
    const c = new FakeResolver("c", "ok");
    await new StreamResolverChain([a, b, c], logger).resolveStream(track, never);
    expect(a.hints).toEqual({ priorReasons: [] });
    expect(c.hints).toEqual({ priorReasons: ["age_restricted", "unknown"] });
  });

  test("uses the first resolver that succeeds", async () => {
    const a = new FakeResolver("a", "ok");
    const b = new FakeResolver("b", "ok");
    const result = await new StreamResolverChain([a, b], logger).resolveStream(track, never);
    expect(result).toEqual({ resolver: "a", stream: { kind: "url", url: "https://a" } });
    expect(b.calls).toBe(0);
  });

  test("falls back when a resolver fails", async () => {
    const chain = new StreamResolverChain(
      [new FakeResolver("a", "fail"), new FakeResolver("b", "ok")],
      logger,
    );
    expect((await chain.resolveStream(track, never)).resolver).toBe("b");
  });

  test("skips resolvers that don't support the track", async () => {
    const a = new FakeResolver("a", "ok", false);
    const chain = new StreamResolverChain([a, new FakeResolver("b", "ok")], logger);
    expect((await chain.resolveStream(track, never)).resolver).toBe("b");
    expect(a.calls).toBe(0);
  });

  test("times out a hanging resolver, aborts it, and moves on", async () => {
    const hang = new FakeResolver("hang", "hang");
    const chain = new StreamResolverChain([hang, new FakeResolver("b", "ok")], logger, {
      timeoutMs: 20,
    });
    expect((await chain.resolveStream(track, never)).resolver).toBe("b");
    expect(hang.sawAbort).toBe(true);
  });

  test("throws the most specific error when all fail", async () => {
    const chain = new StreamResolverChain(
      [
        new FakeResolver("a", "fail"),
        new FakeResolver("b", new StreamUnavailableError("age_restricted", "age")),
      ],
      logger,
    );
    const error = await chain.resolveStream(track, never).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(StreamUnavailableError);
    expect((error as StreamUnavailableError).reason).toBe("age_restricted");
  });

  test("throws unknown when no resolver supports the track", async () => {
    const chain = new StreamResolverChain([new FakeResolver("a", "ok", false)], logger);
    const error = (await chain
      .resolveStream(track, never)
      .catch((e) => e)) as StreamUnavailableError;
    expect(error.reason).toBe("unknown");
  });

  test("remembers a failure per video until the TTL passes", async () => {
    let now = 1_000;
    const a = new FakeResolver("a", "fail");
    const chain = new StreamResolverChain([a, new FakeResolver("b", "ok")], logger, {
      failureTtlMs: 60_000,
      now: () => now,
    });
    await chain.resolveStream(track, never);
    await chain.resolveStream(track, never);
    expect(a.calls).toBe(1);

    // Other videos still try it.
    await chain.resolveStream({ ...track, sourceId: "other" }, never);
    expect(a.calls).toBe(2);

    now += 60_001;
    await chain.resolveStream(track, never);
    expect(a.calls).toBe(3);
  });

  test("a bot check isn't remembered: the next try may use another address", async () => {
    const a = new FakeResolver("a", new StreamUnavailableError("bot_check", "not a bot"));
    const chain = new StreamResolverChain([a], logger);
    await chain.resolveStream(track, never).catch(() => {});
    await chain.resolveStream(track, never).catch(() => {});
    expect(a.calls).toBe(2);
  });

  test("a probe is blocked only when every resolver got a bot check", async () => {
    const blocked = () =>
      new FakeResolver("blocked", new StreamUnavailableError("bot_check", "not a bot"));
    const probe = (...resolvers: StreamResolver[]) =>
      new StreamResolverChain(resolvers, logger).probe(track);
    expect(await probe(blocked(), blocked())).toBe("blocked");
    expect(await probe(blocked(), new FakeResolver("b", "ok"))).toBe("ok");
    expect(await probe(blocked(), new FakeResolver("b", "fail"))).toBe("unknown");
    expect(await probe()).toBe("unknown");
  });

  test("an aborted caller signal stops the chain", async () => {
    const controller = new AbortController();
    controller.abort(new Error("skipped"));
    const a = new FakeResolver("a", "ok");
    const chain = new StreamResolverChain([a], logger);
    expect(chain.resolveStream(track, controller.signal)).rejects.toThrow("skipped");
    expect(a.calls).toBe(0);
  });

  test("disposes a pipe stream that arrives after the timeout", async () => {
    let disposed = false;
    const late: StreamResolver = {
      name: "late",
      supports: () => true,
      resolveStream: () =>
        new Promise((resolve) =>
          setTimeout(
            () =>
              resolve({
                kind: "pipe",
                stream: new ReadableStream(),
                dispose: () => {
                  disposed = true;
                },
              }),
            40,
          ),
        ),
    };
    const chain = new StreamResolverChain([late, new FakeResolver("b", "ok")], logger, {
      timeoutMs: 10,
    });
    expect((await chain.resolveStream(track, never)).resolver).toBe("b");
    await Bun.sleep(60);
    expect(disposed).toBe(true);
  });
});
