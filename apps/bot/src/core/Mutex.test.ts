import { describe, expect, test } from "bun:test";
import { Mutex } from "./Mutex.ts";

const tick = () => new Promise((resolve) => setTimeout(resolve, 1));

describe("Mutex", () => {
  test("runs sections one at a time, in call order", async () => {
    const mutex = new Mutex();
    const log: string[] = [];
    let running = 0;
    const section = (name: string) => async () => {
      running++;
      expect(running).toBe(1);
      log.push(`${name} start`);
      await tick();
      log.push(`${name} end`);
      running--;
      return name;
    };
    const results = await Promise.all([mutex.run(section("a")), mutex.run(section("b"))]);
    expect(results).toEqual(["a", "b"]);
    expect(log).toEqual(["a start", "a end", "b start", "b end"]);
  });

  test("a failing section releases the lock", async () => {
    const mutex = new Mutex();
    const failed = mutex.run(async () => {
      throw new Error("boom");
    });
    await expect(failed).rejects.toThrow("boom");
    expect(await mutex.run(async () => "next")).toBe("next");
  });
});
