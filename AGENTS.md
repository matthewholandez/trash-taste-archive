<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Project: Trash Taste App

Community-made web app for the [Trash Taste podcast](https://www.youtube.com/@TrashTaste). Episodes are synced from YouTube into Supabase and shown in a browsable archive with a featured latest episode.

## Stack

- **Next.js 16.2.9** (App Router) with **React 19.2** and **TypeScript**. Cache Components are enabled (`cacheComponents: true` in `next.config.ts`).
- **pnpm 11.9.0** is the package manager. Build-allowed native deps (`esbuild`, `sharp`, `unrs-resolver`) are declared in `pnpm-workspace.yaml`.
- **Supabase** (`@supabase/supabase-js`, `@supabase/ssr`) for the `episodes` table.
- **Vercel Blob** (`@vercel/blob`) for self-hosted episode thumbnails and a precomputed stats JSON blob.
- **Tailwind CSS v4** — config lives in `app/globals.css` via `@theme inline`, not a JS config file.
- **Deployed on Vercel** (`vercel.json` defines a weekly cron — `0 22 * * 5`, Fridays 22:00 UTC).

## Architecture & data flow

1. **Sync** — `/api/sync/episodes` (`app/api/sync/episodes/route.ts`) is a thin auth wrapper; the real work lives in `syncEpisodesFromYouTube` (`lib/youtube/sync.ts`). It fetches the `@TrashTaste` uploads playlist via the YouTube Data API v3, keeps videos whose title contains `Trash Taste #`, mirrors thumbnails into Blob, upserts rows into the Supabase `episodes` table (on `youtube_id`), then recomputes aggregate stats into Blob. The route accepts GET (Vercel Cron) and POST (manual), both gated by a `Bearer $CRON_SECRET` auth header, and calls `revalidateTag("episodes", "max")` after a successful sync.
2. **Title parsing** (`lib/youtube/parse.ts`): episode number from `Trash Taste #<n>`; display title is the text before `| Trash Taste`. Non-matching uploads (lives, specials) are discarded. Chapters are parsed from the video description (`lib/youtube/chapters.ts`).
3. **Home page** (`app/page.tsx`) reads through cached functions in `lib/episodes.ts` and renders `HeroLatestEpisode`, `EpisodeStatsBar`, and `EpisodeArchive`. The archive paginates (`EPISODES_PAGE_SIZE = 6`) and searches via server actions in `lib/episodes-actions.ts` (`loadMoreEpisodes`, `searchEpisodesAction`) so the initial payload stays small.
4. **Episode detail** — `app/episodes/[number]/page.tsx` renders a single episode (player, chapters, stats, transcript reader). Unknown numbers hit `not-found.tsx` as a soft 404.

## Episode data

The `episodes` table carries richer content beyond the base metadata: `summary`, `tags` (`text[]`), `view_count`, `chapters` (`jsonb`), and `transcript` (`jsonb`) — added in `004_episode_content.sql`. Shapes live in `lib/types.ts` (`Episode`, plus the slim `EpisodeListItem` used for archive listings). List reads select only the slim columns; `transcript` is never sent to list views.

## Caching

- `lib/episodes.ts` reads (`getEpisodesPage`, `searchEpisodes`, `getLatestEpisode`, `getEpisode`, `getEpisodeStats`) use `"use cache"` with `cacheTag("episodes")` and `cacheLife("episodes")`. The `episodes` profile is defined in `next.config.ts` (`stale 1h`, `revalidate 1w`, `expire 30d`).
- After a sync, the route calls `revalidateTag("episodes", "max")` to refresh reads. `/api/revalidate/episodes` (POST, same `Bearer $CRON_SECRET` auth) exposes the same revalidation without re-syncing. Don't bypass these tags when adding new reads/writes.

## Vercel Blob

- Token comes from `BLOB_READ_WRITE_TOKEN` via `getBlobToken()` (`lib/blob/env.ts`).
- **Thumbnails** (`lib/blob/thumbnails.ts`): during sync, YouTube CDN images are mirrored to a stable path (`thumbnails/<youtubeId>.jpg`, `allowOverwrite`, no random suffix). Already-mirrored episodes (URL contains `.blob.vercel-storage.com`) are skipped, so the first sync backfills and later syncs only touch new episodes.
- **Stats** (`lib/blob/stats.ts`): the sync recomputes `total_episodes` / `total_duration_seconds` / `total_view_count` and writes them to a fixed blob (`stats/episodes.json`). Reads go through `getEpisodeStats`, so the render path never runs a count/sum query.
- Both are **best-effort**: a missing token or upload/fetch failure is swallowed with a warning and must never break the core episode sync. Preserve that contract.

## Supabase keys

This project uses Supabase's **new publishable/secret keys**, not legacy `anon`/`service_role` JWTs.
- `lib/supabase/server.ts` → `createPublishableSupabaseClient()` (publishable key) for public page reads; `createSecretSupabaseClient()` (secret key) for sync writes.
- Env access is centralized in `lib/supabase/env.ts` — go through it rather than reading `process.env` directly.
- Migrations are in `supabase/migrations/` (run in order). Tables created via SQL are not auto-granted to API roles, so `003_grants.sql` exists to fix `permission denied for table episodes`.

## Conventions

- Imports use the `@/` path alias for the repo root.
- Env vars are read through small helper functions that throw on missing values (see `lib/supabase/env.ts`, `getApiKey` in `lib/youtube/client.ts`). Follow that pattern instead of inlining `process.env`.
- YouTube fetches retry on quota/rate-limit errors with backoff (`lib/youtube/client.ts`).
- Design tokens (brand purple, neon accents, awards gold) live as CSS variables in `app/globals.css`; fonts are Archivo Black (`font-display`) and IBM Plex Sans (`font-sans`). Awards episodes get special styling — detect them with `isAwardsEpisode` (`lib/awards.ts`).
- Thumbnails crop the repetitive bottom branding band; use the shared constants in `lib/thumbnail.ts`.
- Guests aren't structured data — they live in the title's trailing `ft.`/`w/ @handle` segment. Split them out with `parseGuests` (`lib/guests.ts`) to show a separate guest badge instead of burying them in the headline. Same title-derived pattern as `isAwardsEpisode`; no DB/sync changes.
- Per-episode accent colors come from `getEpisodePalette(index)` (`lib/palettes.ts`), cycling a fixed neon palette.

## Transcripts

Episode transcripts are generated locally from YouTube auto-caption `json3` files fetched with `yt-dlp`, because the YouTube Data API cannot download third-party captions and YouTube blocks many datacenter IPs. Run `pnpm transcripts:generate` to fetch captions, clean them through OpenRouter/Gemini, cache resumable artifacts under `captions/`, and upload the same `TranscriptLine[]` shape to the existing `episodes.transcript` jsonb column. Keep `scripts/upload-transcripts.ts` and `scripts/transcripts/download-trash-taste-audio.py` for old local SRT/audio artifacts until the caption backfill is verified.

## Commands

- `pnpm dev` / `pnpm build` / `pnpm start` — Next.js dev/build/serve. `pnpm dev:clean` wipes `.next` first.
- `pnpm lint` — ESLint.
- `pnpm sync:episodes` — runs a full episode sync locally (`scripts/sync-episodes.ts`), the same path the cron hits.
- `pnpm cache:revalidate` — revalidates the `episodes` cache tag (`scripts/revalidate-episodes-cache.ts`).
- `pnpm test:parse` — runs the title-parser smoke test (`scripts/smoke-parse.ts` via `tsx`).
- `pnpm test:captions` — runs the caption parser/paragraph smoke test (`scripts/smoke-captions.ts` via `tsx`).
- `pnpm transcripts:generate` — fetches YouTube json3 auto-captions, cleans them with OpenRouter/Gemini, and uploads transcript paragraphs.
- `pnpm transcripts:upload` — uploads transcripts from old local SRT artifacts (`scripts/upload-transcripts.ts`).
