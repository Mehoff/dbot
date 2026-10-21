import { describe, expect, test } from "bun:test";
import pino from "pino";
import { Lifecycle } from "./Lifecycle.ts";

const logger = pino({ level: "silent" });

function recorder() {
  const calls: string[] = [];
  const component = (name: string, fail?: "start" | "stop") => ({
    async start() {
      calls.push(`start:${name}`);
      if (fail === "start") throw new Error("boom");
    },
    async stop() {
      calls.push(`stop:${name}`);
      if (fail === "stop") throw new Error("boom");
    },
  });
  return { calls, component };
}

describe("Lifecycle", () => {
  test("starts in order and stops in reverse", async () => {
    const { calls, component } = recorder();
    const lifecycle = new Lifecycle(logger).add("a", component("a")).add("b", component("b"));
    await lifecycle.start();
    await lifecycle.stop();
    expect(calls).toEqual(["start:a", "start:b", "stop:b", "stop:a"]);
  });

  test("a failing stop does not block the others", async () => {
    const { calls, component } = recorder();
    const lifecycle = new Lifecycle(logger)
      .add("a", component("a"))
      .add("b", component("b", "stop"));
    await lifecycle.start();
    await lifecycle.stop();
    expect(calls).toEqual(["start:a", "start:b", "stop:b", "stop:a"]);
  });

  test("a failing start stops what already started and rethrows", async () => {
    const { calls, component } = recorder();
    const lifecycle = new Lifecycle(logger)
      .add("a", component("a"))
      .add("b", component("b", "start"))
      .add("c", component("c"));
    expect(lifecycle.start()).rejects.toThrow("boom");
    await lifecycle.stop();
    expect(calls).toEqual(["start:a", "start:b", "stop:a"]);
  });

  test("stop is idempotent", async () => {
    const { calls, component } = recorder();
    const lifecycle = new Lifecycle(logger).add("a", component("a"));
    await lifecycle.start();
    await Promise.all([lifecycle.stop(), lifecycle.stop()]);
    expect(calls).toEqual(["start:a", "stop:a"]);
  });

  test("a hanging stop times out", async () => {
    const calls: string[] = [];
    const lifecycle = new Lifecycle(logger, 10)
      .add("a", { stop: async () => void calls.push("stop:a") })
      .add("hang", { stop: () => new Promise<void>(() => {}) });
    await lifecycle.start();
    await lifecycle.stop();
    expect(calls).toEqual(["stop:a"]);
  });
});
