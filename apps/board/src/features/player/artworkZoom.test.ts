import { describe, expect, test } from "bun:test";
import { artworkZoom } from "./artworkZoom.ts";

describe("artworkZoom", () => {
  test("zooms past the bars of 4:3 YouTube thumbnails", () => {
    expect(artworkZoom("https://i.ytimg.com/vi/abc/hqdefault.jpg")).toBeCloseTo(4 / 3);
    expect(artworkZoom("https://i.ytimg.com/vi/abc/sddefault.jpg?x=1")).toBeCloseTo(4 / 3);
  });

  test("leaves 16:9 thumbnails and square covers alone", () => {
    expect(artworkZoom("https://i.ytimg.com/vi/abc/maxresdefault.jpg")).toBe(1);
    expect(artworkZoom("https://i.ytimg.com/vi/abc/hq720.jpg")).toBe(1);
    expect(artworkZoom("https://lh3.googleusercontent.com/abc=w544-h544")).toBe(1);
  });
});
