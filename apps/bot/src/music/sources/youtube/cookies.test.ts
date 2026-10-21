import { expect, test } from "bun:test";
import { cookieHeaderFromNetscape } from "./cookies.ts";

test("keeps youtube.com cookies, including #HttpOnly_ lines", () => {
  const file = [
    "# Netscape HTTP Cookie File",
    "# This is a generated file! Do not edit.",
    "",
    ".youtube.com\tTRUE\t/\tTRUE\t1893456000\tSID\tabc",
    "#HttpOnly_.youtube.com\tTRUE\t/\tTRUE\t1893456000\t__Secure-3PSID\tdef",
    ".google.com\tTRUE\t/\tTRUE\t1893456000\tNID\tnope",
    "www.youtube.com\tFALSE\t/\tFALSE\t0\tPREF\tf6=40000000",
    "malformed line",
  ].join("\r\n");
  expect(cookieHeaderFromNetscape(file)).toBe("SID=abc; __Secure-3PSID=def; PREF=f6=40000000");
});

test("an empty file gives an empty header", () => {
  expect(cookieHeaderFromNetscape("# Netscape HTTP Cookie File\n")).toBe("");
});
