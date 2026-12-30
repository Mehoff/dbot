import { expect, test } from "bun:test";
import { songKey } from "./songKey.ts";

const key = (title: string, artist = "Rick Astley") => songKey({ title, artists: [artist] });

test("versions of one song share a key", () => {
  for (const title of [
    "together forever ",
    "Together Forever (2022 Remaster)",
    "Together Forever [Live] (HD)",
  ]) {
    expect(key(title)).toBe(key("Together Forever"));
  }
});

test("other songs and other artists don't", () => {
  expect(key("Together")).not.toBe(key("Together Forever"));
  expect(key("Hello", "Adele")).not.toBe(key("Hello", "Lionel Richie"));
  expect(key("(Intro)")).not.toBe(key("(Outro)"));
  expect(songKey({ title: "Untitled", artists: [] })).toBe("untitled\0");
});
