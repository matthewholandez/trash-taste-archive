import { cacheLife, cacheTag } from "next/cache";
import { readEpisodeStats, type EpisodeStats } from "@/lib/blob/stats";
import { createPublishableSupabaseClient } from "@/lib/supabase/server";
import type { Episode, EpisodeListItem } from "@/lib/types";

const EPISODE_LIST_SELECT =
  "id, episode_number, title, thumbnail_url, published_at, duration_seconds";

/** Episodes fetched per page on the home archive (initial load + each "load more"). */
export const EPISODES_PAGE_SIZE = 6;

/** Upper bound on how many matches a search returns, to keep payloads small. */
const SEARCH_LIMIT = 48;

const EPISODE_FULL_SELECT =
  "id, episode_number, title, youtube_id, youtube_url, thumbnail_url, published_at, duration_seconds, summary, tags, view_count, chapters, transcription_status, created_at, updated_at";

function withEmptyTranscript(
  row: Omit<Episode, "transcript"> & { transcript?: Episode["transcript"] },
): Episode {
  return {
    ...row,
    tags: row.tags ?? [],
    chapters: row.chapters ?? [],
    transcript: row.transcript ?? [],
  };
}

/**
 * One page of episodes for the home archive, newest first. `offset` is the number
 * of episodes already shown; only `limit` rows are fetched from storage so the
 * page never loads the whole catalog.
 */
export async function getEpisodesPage(
  offset: number,
  limit: number = EPISODES_PAGE_SIZE,
): Promise<EpisodeListItem[]> {
  "use cache";
  cacheTag("episodes");
  cacheLife("episodes");

  const supabase = createPublishableSupabaseClient();

  const { data, error } = await supabase
    .from("episodes")
    .select(EPISODE_LIST_SELECT)
    .order("episode_number", { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) {
    throw new Error(error.message);
  }

  return data ?? [];
}

/**
 * Search episodes across the whole catalog by title, or by exact episode number
 * when the query is numeric. Returns newest-first, capped at `SEARCH_LIMIT`.
 */
export async function searchEpisodes(query: string): Promise<EpisodeListItem[]> {
  "use cache";
  cacheTag("episodes");
  cacheLife("episodes");

  const trimmed = query.trim();
  if (trimmed === "") {
    return [];
  }

  const supabase = createPublishableSupabaseClient();

  let builder = supabase.from("episodes").select(EPISODE_LIST_SELECT);
  if (/^\d+$/.test(trimmed)) {
    // Pure digits: match the episode number exactly, or a title containing them.
    // Safe to interpolate into the `or` filter since the value is digits only.
    builder = builder.or(
      `episode_number.eq.${trimmed},title.ilike.%${trimmed}%`,
    );
  } else {
    builder = builder.ilike("title", `%${trimmed}%`);
  }

  const { data, error } = await builder
    .order("episode_number", { ascending: false })
    .limit(SEARCH_LIMIT);

  if (error) {
    throw new Error(error.message);
  }

  return data ?? [];
}

export async function getLatestEpisode(): Promise<Episode | null> {
  "use cache";
  cacheTag("episodes");
  cacheLife("episodes");

  const supabase = createPublishableSupabaseClient();

  const { data, error } = await supabase
    .from("episodes")
    .select(EPISODE_FULL_SELECT)
    .order("episode_number", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  return data ? withEmptyTranscript(data) : null;
}

export async function getEpisodeStats(): Promise<EpisodeStats | null> {
  "use cache";
  cacheTag("episodes");
  cacheLife("episodes");

  return readEpisodeStats();
}

export async function getEpisode(episodeNumber: number): Promise<Episode | null> {
  "use cache";
  cacheTag("episodes");
  cacheLife("episodes");

  const supabase = createPublishableSupabaseClient();

  const { data, error } = await supabase
    .from("episodes")
    .select("*")
    .eq("episode_number", episodeNumber)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  return data ? withEmptyTranscript(data) : null;
}
