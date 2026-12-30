import { describe, expect, test } from "bun:test";
import { TrackSchema } from "../../Track.ts";
import basicInfo from "./__fixtures__/basic-info.json";
import playlist from "./__fixtures__/playlist.json";
import songs from "./__fixtures__/search-songs.json";
import videos from "./__fixtures__/search-videos.json";
import {
  type ListItemLike,
  type RadioItemLike,
  trackFromBasicInfo,
  trackFromListItem,
  trackFromRadioItem,
} from "./mapTrack.ts";

// Fixtures are recorded from real youtubei.js 18.2 responses (fields we read only).

describe("trackFromListItem", () => {
  test("maps a YouTube Music song", () => {
    expect(trackFromListItem(songs[0] as ListItemLike)).toEqual({
      source: "youtube",
      sourceId: "lYBUbBu4W08",
      title: "Never Gonna Give You Up",
      artists: ["Rick Astley"],
      album: "Whenever You Need Somebody",
      durationMs: 214_000,
      artworkUrl:
        "https://yt3.googleusercontent.com/eC9DfRcYSk4FE-fvDCJSu_4xsKdVMKxwmFTYFZwP8OqB7R4TKxAjKoR-Kp1lXeRi2WddPFYulSte4eW-=w544-h544-l90-rj",
      url: "https://music.youtube.com/watch?v=lYBUbBu4W08",
      isLive: false,
    });
  });

  test("maps a live video: authors as artists, no duration", () => {
    const track = trackFromListItem(videos[0] as ListItemLike);
    expect(track).toMatchObject({
      sourceId: "rFZHOHl-L8A",
      artists: ["Lofi Girl"],
      durationMs: null,
      isLive: true,
    });
    expect(track?.album).toBeUndefined();
  });

  test("maps playlist items", () => {
    const tracks = (playlist.items as ListItemLike[]).map(trackFromListItem);
    expect(tracks[0]).toMatchObject({
      sourceId: "78wrful9cVU",
      title: "drop dead",
      artists: ["Olivia Rodrigo"],
      durationMs: 251_000,
    });
  });

  test("every fixture item produces a schema-valid track", () => {
    for (const item of [...songs, ...videos, ...playlist.items] as ListItemLike[]) {
      expect(() => TrackSchema.parse(trackFromListItem(item))).not.toThrow();
    }
  });

  test("skips items that aren't playable", () => {
    expect(trackFromListItem({ title: "no id" })).toBeNull();
    expect(trackFromListItem({ id: "x", title: "an artist", item_type: "artist" })).toBeNull();
  });
});

describe("trackFromRadioItem", () => {
  // The fields we read of a recorded `getUpNext("lYBUbBu4W08")` item.
  const item: RadioItemLike = {
    video_id: "i_Q88T1HI_w",
    title: { toString: () => "Together Forever" },
    artists: [{ name: "Rick Astley" }],
    author: "Rick Astley",
    album: { name: "Whenever You Need Somebody" },
    duration: { seconds: 206 },
    thumbnail: [{ url: "https://yt3.googleusercontent.com/x=w60-h60-l90-rj", width: 60 }],
  };

  test("maps a song", () => {
    expect(TrackSchema.parse(trackFromRadioItem(item))).toEqual({
      source: "youtube",
      sourceId: "i_Q88T1HI_w",
      title: "Together Forever",
      artists: ["Rick Astley"],
      album: "Whenever You Need Somebody",
      durationMs: 206_000,
      artworkUrl: "https://yt3.googleusercontent.com/x=w544-h544-l90-rj",
      url: "https://music.youtube.com/watch?v=i_Q88T1HI_w",
      isLive: false,
    });
  });

  test("unwraps a song that also has a video version", () => {
    expect(trackFromRadioItem({ primary: item })?.sourceId).toBe("i_Q88T1HI_w");
  });

  test("skips live streams (years long) and nodes that aren't tracks", () => {
    expect(trackFromRadioItem({ ...item, duration: { seconds: 121_601_532 } })).toBeNull();
    expect(trackFromRadioItem({})).toBeNull();
  });
});

describe("trackFromBasicInfo", () => {
  test("maps basic info and strips ' - Topic'", () => {
    expect(trackFromBasicInfo(basicInfo, "lYBUbBu4W08")).toEqual({
      source: "youtube",
      sourceId: "lYBUbBu4W08",
      title: "Never Gonna Give You Up",
      artists: ["Rick Astley"],
      durationMs: 214_000,
      artworkUrl: "https://i.ytimg.com/vi/lYBUbBu4W08/maxresdefault.jpg",
      url: "https://music.youtube.com/watch?v=lYBUbBu4W08",
      isLive: false,
    });
  });

  test("live streams have no duration", () => {
    expect(trackFromBasicInfo({ ...basicInfo, is_live: true }, "x").durationMs).toBeNull();
  });
});
