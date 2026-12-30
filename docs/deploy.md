# Deploying to AWS

A push to `main` runs the checks, builds the images, pushes them to ECR and deploys them to the server (`.github/workflows/ci.yml`).
Until the repository variables from step 2 exist, only the checks run.

## First setup

You need the AWS CLI with the Session Manager plugin, Terraform, and admin credentials for the AWS account:

```bash
brew install awscli hashicorp/tap/terraform
brew install --cask session-manager-plugin
aws login    # or `aws configure`
```

1. **Infrastructure.**

   ```bash
   cd infra
   cp terraform.tfvars.example terraform.tfvars   # your email for the budget alerts
   terraform init
   terraform apply
   ```

   `terraform.tfstate` is local and gitignored. Keep a copy: without it Terraform no longer knows what it created.
2. **GitHub.** Repository → Settings → Secrets and variables → Actions → Variables: add the three values from
   `terraform output github_variables`.
3. **DNS.** Point the domain's A record at `terraform output public_ip`. Caddy gets the certificate by itself once it resolves.
4. **Discord.** Developer Portal → OAuth2 → Redirects: add `https://<domain>/api/auth/callback/discord` and
   `https://<domain>/api/guilds/added` (Discord returns there from the bot invite).
5. **Settings.** Connect with the command from `terraform output connect`, then fill in the values listed in
   [`.env.prod.example`](../.env.prod.example):

   ```bash
   sudo -i
   cd /opt/hovorylka
   install -m 600 /dev/null .env.prod
   nano .env.prod
   ```

6. **Stop the local bot.** Two bots on one token both answer every command.
7. **Deploy.** Push to `main`, or re-run the latest CI workflow on GitHub.

If slash commands were registered with `DEV_GUILD_ID` before, that server shows each command twice after a deploy without it.
Set the same `DEV_GUILD_ID` in `.env.prod` while there is only one server.

## On the server

Everything is in `/opt/hovorylka`, as root. `scripts/dc.sh` is `docker compose` with the right files:

```bash
scripts/dc.sh ps
scripts/dc.sh logs -f bot
scripts/dc.sh restart bot                     # also updates yt-dlp
scripts/dc.sh up -d                           # after editing .env.prod
```

**Rollback:** re-run an older CI workflow on GitHub (ECR keeps the last 5 images of each app). Migrations aren't rolled back.

**Restore a backup** (overwrites the current data):

```bash
scripts/dc.sh stop bot board
scripts/dc.sh exec -T postgres pg_restore -U hovorylka -d hovorylka --clean --if-exists < backups/<file>.dump
scripts/dc.sh start bot board
```

## YouTube and the server's IP

YouTube answers AWS addresses with "Sign in to confirm you're not a bot" (2026-12-18: 4 addresses in `eu-north-1`, 5 of 6 videos
refused on each). So all YouTube traffic goes through the `warp` service (Cloudflare WARP, an HTTP proxy inside the compose
network). Everything else, including Discord voice, connects directly.

```bash
scripts/dc.sh logs bot | grep -E 'bot_check|client failed|resolver failed|metadata is restricted'
scripts/dc.sh exec warp warp-cli --accept-tos status
```

- `"reason":"bot_check"` from every resolver: the WARP address is blocked too. The bot gets another one by itself, when a track fails and
  every night at 05:00 Kyiv time ([F17](features/F17-automatic-warp-reset.md)). Resets are in the dashboard's error log (History → Error log) and in the log:
  `scripts/dc.sh logs bot | grep '"component":"warp"'`.
- Resets keep ending in `still_blocked`: try a new registration,
  `scripts/dc.sh exec warp warp-cli --accept-tos registration delete`, then `scripts/dc.sh restart warp`. It helped on 2026-12-20.
  Cloudflare limits how often an address may register (no published number), so don't repeat it in quick succession.
- If that stops helping, set `YOUTUBE_PROXY_URL` in `.env.prod` to another HTTP proxy (e.g. a device at home over Tailscale) and
  run `scripts/dc.sh up -d`. A new Elastic IP or a PO token is unlikely to help.
- `"resolver":"youtubei"` fails but `yt-dlp` resolves: music plays, only with a slower start.
- A failed resolver is skipped for the same video for 5 minutes. Test with another video or restart the bot.

## Removing everything

`cd infra && terraform destroy` deletes the server **with its database and backups**, the images and the IP address.
