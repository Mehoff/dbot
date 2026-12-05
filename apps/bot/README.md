# hovorylka-bot

The Discord bot half of Hovorylka. See `CLAUDE.md` and the workspace `docs/features/`.

Needs **ffmpeg** and **yt-dlp** (+ deno, which yt-dlp uses) on PATH. On Windows:
`winget install Gyan.FFmpeg yt-dlp.yt-dlp`.

From the workspace root:

```bash
bun install
bun run dev:infra                        # postgres + redis
cp apps/bot/.env.example apps/bot/.env   # fill in the token + ids
bun run --cwd apps/bot register          # once, and after changing commands
bun run dev:bot
```

## Age-restricted videos (YouTube cookies, F13)

YouTube only plays age-restricted videos to a logged-in, age-verified account. The bot can use one,
but only for those videos: everything else stays anonymous, and only yt-dlp ever sees the cookies.
Using an account with yt-dlp can get it banned, so **never use your main Google account**.
1. Create a **separate** Google account. Check that it can watch an age-restricted video in a normal
   browser (complete YouTube's age verification if asked).
2. Open a **private/incognito** window, log into that account on youtube.com, then open
   `https://www.youtube.com/robots.txt` in the same tab. It should be the only private tab.
3. Export the `youtube.com` cookies with a cookies.txt extension (Netscape format). Not
   `--cookies-from-browser`, which can't see private sessions.
4. **Close the private window**, and never open that session in a browser again (that rotates the cookies).
5. Save the file as `secrets/youtube-cookies.txt` at the repo root (gitignored) and set
   `YOUTUBE_COOKIES_PATH` to it. The file must be writable: yt-dlp saves refreshed cookies back into it.
6. When users get "the bot's YouTube login has expired", or the log says
   `YouTube rejected the cookies: re-export them`, repeat steps 2–5.

The cookies file is a login: never commit it, paste it anywhere, or share it.
