import { describe, expect, test } from "bun:test";
import { parseYouTubeUrl, youTubeUrlShape } from "./youtubeUrl.ts";

const V = "dQw4w9WgXcQ";
const L = "PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI";

describe("parseYouTubeUrl", () => {
  test.each([
    [`https://www.youtube.com/watch?v=${V}`, { kind: "track", videoId: V }],
    [`https://youtube.com/watch?v=${V}&t=42s`, { kind: "track", videoId: V }],
    [`https://m.youtube.com/watch?v=${V}`, { kind: "track", videoId: V }],
    [`https://music.youtube.com/watch?v=${V}`, { kind: "track", videoId: V }],
    [`http://www.youtube.com/watch?v=${V}`, { kind: "track", videoId: V }],
    [`www.youtube.com/watch?v=${V}`, { kind: "track", videoId: V }],
    [`https://youtu.be/${V}`, { kind: "track", videoId: V }],
    [`youtu.be/${V}?si=abc`, { kind: "track", videoId: V }],
    [`https://www.youtube.com/shorts/${V}`, { kind: "track", videoId: V }],
    [`https://www.youtube.com/live/${V}?feature=share`, { kind: "track", videoId: V }],
    [`https://www.youtube-nocookie.com/embed/${V}`, { kind: "track", videoId: V }],
    [
      `https://www.youtube.com/watch?v=${V}&list=${L}&index=3`,
      { kind: "track", videoId: V, playlistId: L },
    ],
    [`https://youtu.be/${V}?list=${L}`, { kind: "track", videoId: V, playlistId: L }],
    [`https://www.youtube.com/playlist?list=${L}`, { kind: "playlist", playlistId: L }],
    [
      "https://music.youtube.com/playlist?list=RDCLAK5uy_kmPRjHDECIcuVwnKsx2Ng7fyNgFKWNJFs",
      { kind: "playlist", playlistId: "RDCLAK5uy_kmPRjHDECIcuVwnKsx2Ng7fyNgFKWNJFs" },
    ],
    [`https://www.youtube.com/watch?list=${L}`, { kind: "playlist", playlistId: L }],
  ])("%s", (input, expected) => {
    expect(parseYouTubeUrl(input)).toEqual(expected as never);
  });

  test.each([
    "never gonna give you up",
    "rick astley",
    "",
    "https://example.com/watch?v=dQw4w9WgXcQ",
    "https://www.youtube.com/watch?v=short",
    "https://www.youtube.com/channel/UCuAXFkgsw1L7xaCfnd5JJOw",
    "https://www.youtube.com/playlist",
    "https://youtu.be/",
    "ftp://youtube.com/watch?v=dQw4w9WgXcQ",
    "youtube.com/watch?v=dQw4w9WgXcQ and more",
  ])("rejects %p", (input) => {
    expect(parseYouTubeUrl(input)).toBeNull();
  });

  test("ignores an invalid list param", () => {
    expect(parseYouTubeUrl(`https://www.youtube.com/watch?v=${V}&list=`)).toEqual({
      kind: "track",
      videoId: V,
    });
  });
});

describe("youTubeUrlShape", () => {
  test.each([
    [`https://music.youtube.com/watch?v=${V}`, "track"],
    [`https://youtu.be/${V}?si=abc`, "track"],
    [`https://www.youtube.com/shorts/${V}`, "track"],
    [`https://music.youtube.com/watch?v=${V}&list=${L}`, "track_in_playlist"],
    [`https://youtu.be/${V}?list=${L}`, "track_in_playlist"],
    [`https://www.youtube.com/shorts/${V}?list=${L}`, "track_in_playlist"],
    [`https://music.youtube.com/playlist?list=${L}`, "playlist"],
    [`https://www.youtube.com/watch?list=${L}`, "playlist"],
  ])("%p is a %p", (input, shape) => {
    expect<string | null>(youTubeUrlShape(input)).toBe(shape);
  });

  test("free text and other sites aren't YouTube URLs", () => {
    expect(youTubeUrlShape("rick astley")).toBeNull();
    expect(youTubeUrlShape("https://example.com/watch?v=dQw4w9WgXcQ")).toBeNull();
  });
});
