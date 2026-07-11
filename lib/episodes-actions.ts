"use server";

import {
  EPISODES_PAGE_SIZE,
  getEpisodesPage,
  searchEpisodes,
} from "@/lib/episodes";
import type { EpisodeListItem } from "@/lib/types";

/** Fetch the next page of episodes for the archive's "load more" button. */
export async function loadMoreEpisodes(
  offset: number,
): Promise<EpisodeListItem[]> {
  return getEpisodesPage(offset, EPISODES_PAGE_SIZE);
}

/** Search the whole catalog from the archive's search box. */
export async function searchEpisodesAction(
  query: string,
): Promise<EpisodeListItem[]> {
  return searchEpisodes(query);
}
