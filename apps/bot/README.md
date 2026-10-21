# hovorylka-bot

The Discord bot half of Hovorylka. See `CLAUDE.md` and the workspace `docs/features/`.

From the workspace root:

```bash
bun install
cp apps/bot/.env.example apps/bot/.env   # fill in the token + ids
bun run --cwd apps/bot register          # once, and after changing commands
bun run dev:bot
```
