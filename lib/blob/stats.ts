import { list, put } from "@vercel/blob";
import { getBlobToken } from "@/lib/blob/env";

// Stable, deterministic path so each weekly sync overwrites the same object and
// the public URL never changes.
export const STATS_BLOB_PATH = "stats/episodes.json";

// Keep the Blob CDN copy short-lived so the next cache-miss after a weekly sync
// picks up fresh totals rather than a stale edge copy. The real hot-path caching
// is Next's `"use cache"` layer around `getEpisodeStats`.
const STATS_CACHE_MAX_AGE = 60;

/** Precomputed aggregate stats over the whole episodes table. */
export type EpisodeStats = {
  total_episodes: number;
  total_duration_seconds: number;
  total_view_count: number;
  /** ISO timestamp of when the stats were last computed (weekly cron). */
  computed_at: string;
};

/**
 * Write the precomputed stats blob. Best-effort: any failure (missing token,
 * upload error) is swallowed with a warning so it can never break the core
 * episode sync — same contract as the thumbnail mirror.
 */
export async function writeEpisodeStats(stats: EpisodeStats): Promise<void> {
  let token: string;
  try {
    token = getBlobToken();
  } catch (error) {
    console.warn(
      `Stats write skipped: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
    return;
  }

  try {
    await put(STATS_BLOB_PATH, JSON.stringify(stats), {
      access: "public",
      contentType: "application/json",
      token,
      addRandomSuffix: false,
      allowOverwrite: true,
      cacheControlMaxAge: STATS_CACHE_MAX_AGE,
    });
  } catch (error) {
    console.warn(
      `Stats write failed: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }
}

/**
 * Read the precomputed stats blob. Returns `null` when the token is missing, the
 * blob hasn't been written yet, or the payload can't be parsed — callers render
 * gracefully without stats rather than erroring.
 */
export async function readEpisodeStats(): Promise<EpisodeStats | null> {
  let token: string;
  try {
    token = getBlobToken();
  } catch {
    return null;
  }

  try {
    const { blobs } = await list({ prefix: STATS_BLOB_PATH, token, limit: 1 });
    const target = blobs.find((blob) => blob.pathname === STATS_BLOB_PATH);
    if (!target) {
      return null;
    }

    const response = await fetch(target.url, { cache: "no-store" });
    if (!response.ok) {
      return null;
    }

    return (await response.json()) as EpisodeStats;
  } catch (error) {
    console.warn(
      `Stats read failed: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
    return null;
  }
}
