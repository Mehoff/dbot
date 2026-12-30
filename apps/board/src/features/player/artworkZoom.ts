/** YouTube's 4:3 thumbnails, which letterbox the 16:9 picture with black bars. */
const LETTERBOXED = /^https:\/\/i\d*\.ytimg\.com\/vi(_webp)?\/[^/]+\/(hq|sd)?(default|[0-3])\./;

/** How much to enlarge artwork in a square crop so the black bars of a 4:3 thumbnail fall outside it. */
export function artworkZoom(url: string): number {
  return LETTERBOXED.test(url) ? 4 / 3 : 1;
}
