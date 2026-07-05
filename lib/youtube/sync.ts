import { writeEpisodeStats } from "@/lib/blob/stats";
import { mirrorEpisodeThumbnails } from "@/lib/blob/thumbnails";
import { createSecretSupabaseClient } from "@/lib/supabase/server";
import type { SyncResult } from "@/lib/types";
import { fetchTrashTasteEpisodesFromYouTube } from "@/lib/youtube/client";

export async function syncEpisodesFromYouTube(): Promise<SyncResult> {
  const supabase = createSecretSupabaseClient();

  const { data: existingRows, error: existingError } = await supabase
    .from("episodes")
    .select("youtube_id, duration_seconds, thumbnail_url");

  if (existingError) {
    throw new Error(existingError.message);
  }

  const existingDurations = new Map<string, number>();
  const existingThumbnails = new Map<string, string | null>();
  for (const row of existingRows ?? []) {
    if (row.duration_seconds != null) {
      existingDurations.set(row.youtube_id, row.duration_seconds);
    }
    existingThumbnails.set(row.youtube_id, row.thumbnail_url);
  }

  const { episodes, discarded } =
    await fetchTrashTasteEpisodesFromYouTube(existingDurations);

  if (episodes.length === 0) {
    return { synced: 0, inserted: 0, updated: 0, discarded };
  }

  const now = new Date().toISOString();
  const existingIds = new Set((existingRows ?? []).map((row) => row.youtube_id));

  // Mirror YouTube CDN thumbnails into Vercel Blob so images are self-hosted
  // rather than hotlinked. Already-mirrored episodes are skipped inside.
  const mirroredThumbnails = await mirrorEpisodeThumbnails(
    episodes,
    existingThumbnails,
  );

  const rows = episodes.map((episode) => ({
    episode_number: episode.episode_number,
    title: episode.title,
    youtube_id: episode.youtube_id,
    youtube_url: episode.youtube_url,
    thumbnail_url:
      mirroredThumbnails.get(episode.youtube_id) ?? episode.thumbnail_url,
    published_at: episode.published_at,
    duration_seconds: episode.duration_seconds,
    summary: episode.summary,
    tags: episode.tags,
    view_count: episode.view_count,
    chapters: episode.chapters,
    updated_at: now,
  }));

  const { error } = await supabase.from("episodes").upsert(rows, {
    onConflict: "youtube_id",
  });

  if (error) {
    throw new Error(error.message);
  }

  const inserted = rows.filter((row) => !existingIds.has(row.youtube_id)).length;
  const updated = rows.length - inserted;

  // Precompute aggregate stats over the whole table and stash them in Blob so the
  // render path never runs a count/sum query. Best-effort — a stats failure must
  // not fail the sync.
  await updateEpisodeStats(now);

  return {
    synced: rows.length,
    inserted,
    updated,
    discarded,
  };
}

/**
 * Recompute totals over every episode and write them to Blob. A single
 * lightweight select of the two numeric columns runs once per week here (never
 * on the read path). Swallows its own errors so it can't break the sync.
 */
async function updateEpisodeStats(computedAt: string): Promise<void> {
  try {
    const supabase = createSecretSupabaseClient();
    const { data, error } = await supabase
      .from("episodes")
      .select("duration_seconds, view_count");

    if (error) {
      throw new Error(error.message);
    }

    const totals = data ?? [];
    const sum = (key: "duration_seconds" | "view_count") =>
      totals.reduce((acc, row) => acc + (row[key] ?? 0), 0);

    await writeEpisodeStats({
      total_episodes: totals.length,
      total_duration_seconds: sum("duration_seconds"),
      total_view_count: sum("view_count"),
      computed_at: computedAt,
    });
  } catch (error) {
    console.warn(
      `Stats update skipped: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }
}
