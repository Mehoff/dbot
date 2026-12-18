#!/bin/sh
# YouTube breaks old yt-dlp versions often, so every restart updates it. A failed update isn't fatal.
timeout 60 yt-dlp -U || echo "yt-dlp update failed, keeping the current version"
exec bun src/main.ts
