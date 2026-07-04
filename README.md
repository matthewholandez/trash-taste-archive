<div align="center">
<img src="public/trash-taste-archive-logo.png">
<p>Community-made web app for the <a href="https://www.youtube.com/@TrashTaste">Trash Taste podcast.</a></p>
<p><strong>⚠️ Almost everything is currently a work in progress.</strong></p>
</div>

## Features

- [x] See every episode at a glance
- [x] Get full episode transcripts
- [ ] Auto-generated episode summaries
- [x] Forget which episode the boys talked about (x)? Search in natural language to find what you're looking for
- [ ] Stats for nerds
- [ ] API for even bigger nerds

## How it works

- Fetch video metadata (URL, title, description, views, likes, comments, thumbnail) from the YouTube API
  - Every Friday at 22:00 UTC to coincide with the regular upload schedule
- Videos become entries in Postgres (Supabase)
- Episode transcripts generated from YouTube auto-captions, cleaned with Gemini, and appended to Supabase

The web app is Next.js/Tailwind.

## Self-host

1. Copy `.env.example` to `.env.local` and fill in the values:

```bash
cp .env.example .env.local
```

2. Create a Supabase project, create publishable/secret API keys in **Settings → API Keys**, and run the migrations in [`supabase/migrations/`](supabase/migrations/).

3. Install local transcript tooling:

```bash
brew install yt-dlp
```

4. Install dependencies and start the dev server:

```bash
pnpm install

pnpm dev
```

5. Seed episodes from YouTube (dev server must be running):

```bash
pnpm sync:episodes
```

This POSTs to `/api/sync/episodes` using `CRON_SECRET` from `.env.local`. The same endpoint accepts GET (used by Vercel Cron) and POST (manual sync); it targets `NEXT_PUBLIC_SITE_URL`/`VERCEL_URL` if set, otherwise `http://localhost:3000`.

6. Generate transcripts when needed:

```bash
pnpm transcripts:generate --include-complete --limit 20
```

Use `--fetch-only` to cache YouTube captions before spending OpenRouter credits, and `--dry-run` to inspect generated `captions/cache/<episode>/transcript.json` without uploading.

## Commands

| Command | What it does |
|---|---|
| `pnpm dev` | Start the Next.js dev server |
| `pnpm dev:clean` | Remove `.next` and start the dev server (clears stale cache) |
| `pnpm build` | Production build |
| `pnpm start` | Serve the production build (run `pnpm build` first) |
| `pnpm lint` | Run ESLint |
| `pnpm sync:episodes` | Trigger a manual episode sync from YouTube against the running server |
| `pnpm transcripts:generate` | Fetch YouTube `json3` captions, clean them with OpenRouter/Gemini, and upload transcripts. Flags: `--force`, `--include-complete`, `--fetch-only`, `--dry-run`, `--limit <n>`, `--concurrency <n>`, `--dir <path>` |
| `pnpm transcripts:upload` | Upload legacy local SRT transcripts from `TRANSCRIPTS_DIR` |
| `pnpm cache:revalidate` | Revalidate the `episodes` cache tag on the running server |
| `pnpm test:parse` | Title-parser smoke test |
| `pnpm test:captions` | Caption parser/paragraph smoke test |

## Environment variables

| Variable | Purpose |
|---|---|
| `YOUTUBE_API_KEY` | YouTube Data API v3 key |
| `YOUTUBE_UPLOADS_PLAYLIST_ID` | Optional. Skips the `channels.list` call when set |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key (`sb_publishable_...`) for page reads |
| `SUPABASE_SECRET_KEY` | Supabase secret key (`sb_secret_...`) for sync writes |
| `CRON_SECRET` | Protects `/api/sync/episodes` |
| `OPENROUTER_API_KEY` | OpenRouter API key for transcript cleanup |
| `OPENROUTER_MODEL` | Optional. Defaults to `google/gemini-3.5-flash`; cheaper alt: `google/gemini-3-flash-preview` |
| `CAPTIONS_DIR` | Optional. Local caption/cache directory, defaults to `./captions` |
| `TRANSCRIPTS_DIR` | Optional. Legacy local SRT directory for `pnpm transcripts:upload` |
