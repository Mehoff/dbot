import { describe, expect, test } from "bun:test";
import type { Track } from "../music/Track.ts";
import { type QueueItem, TrackQueue } from "./TrackQueue.ts";

const item = (id: string, durationMs: number | null = 1_000): QueueItem => {
  const track: Track = {
    source: "youtube",
    sourceId: id,
    title: id,
    artists: [],
    durationMs,
    url: `https://music.youtube.com/watch?v=${id}`,
    isLive: durationMs === null,
  };
  return { id, track, requestedBy: { userId: "123456789012345678", displayName: "x" }, addedAt: 0 };
};

const ids = (queue: TrackQueue) => queue.list().map((i) => i.id);

function queueOf(...itemIds: string[]): TrackQueue {
  const queue = new TrackQueue(500);
  queue.enqueue(itemIds.map((id) => item(id)));
  return queue;
}

describe("TrackQueue", () => {
  test("enqueues at the end by default and dequeues from the front", () => {
    const queue = queueOf("a", "b");
    queue.enqueue([item("c")]);
    expect(ids(queue)).toEqual(["a", "b", "c"]);
    expect(queue.dequeue()?.id).toBe("a");
    expect(ids(queue)).toEqual(["b", "c"]);
  });

  test("enqueues several items next, keeping their order", () => {
    const queue = queueOf("a");
    queue.enqueue([item("x"), item("y")], "next");
    expect(ids(queue)).toEqual(["x", "y", "a"]);
  });

  test("adds only what fits under the max size", () => {
    const queue = new TrackQueue(3);
    queue.enqueue([item("a")]);
    const added = queue.enqueue([item("b"), item("c"), item("d")]);
    expect(added.map((i) => i.id)).toEqual(["b", "c"]);
    expect(queue.enqueue([item("e")])).toEqual([]);
    expect(queue.size).toBe(3);
  });

  test("dequeue on an empty queue returns undefined", () => {
    expect(new TrackQueue(1).dequeue()).toBeUndefined();
  });

  test("removes an item by id", () => {
    const queue = queueOf("a", "b", "c");
    expect(queue.remove("b")).toBe(true);
    expect(ids(queue)).toEqual(["a", "c"]);
    expect(queue.remove("b")).toBe(false);
  });

  test.each([
    ["a", 2, ["b", "c", "a"]],
    ["c", 0, ["c", "a", "b"]],
    ["a", 1, ["b", "a", "c"]],
    ["b", 99, ["a", "c", "b"]],
    ["b", -5, ["b", "a", "c"]],
  ])("moves %s to index %d", (id, toIndex, expected) => {
    const queue = queueOf("a", "b", "c");
    expect(queue.move(id, toIndex)).toBe(true);
    expect(ids(queue)).toEqual(expected);
  });

  test("move of an unknown id changes nothing", () => {
    const queue = queueOf("a", "b");
    expect(queue.move("zzz", 0)).toBe(false);
    expect(ids(queue)).toEqual(["a", "b"]);
  });

  test("shuffles with the given randomness and keeps every item", () => {
    const queue = queueOf("a", "b", "c", "d");
    queue.shuffle(() => 0);
    expect(ids(queue)).toEqual(["b", "c", "d", "a"]);
    expect([...ids(queue)].sort()).toEqual(["a", "b", "c", "d"]);
  });

  test("clear empties the queue", () => {
    const queue = queueOf("a", "b");
    queue.clear();
    expect(queue.size).toBe(0);
  });

  test("sums durations, counting live tracks as 0", () => {
    const queue = new TrackQueue(10);
    queue.enqueue([item("a", 1_000), item("b", null), item("c", 2_500)]);
    expect(queue.totalDurationMs).toBe(3_500);
  });

  test("list() is a copy", () => {
    const queue = queueOf("a");
    const list = queue.list();
    queue.clear();
    expect(list).toHaveLength(1);
  });
});
