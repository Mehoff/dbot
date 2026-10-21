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
