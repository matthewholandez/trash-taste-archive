import type { ParsedYouTubeEpisodeBase } from "@/lib/types";

// Episodes are normally "... | Trash Taste #<n>", but some are labelled
// "... | Trash Taste Episode #<n>" (e.g. episode 77), so allow an optional
// "Episode " between the show name and the number.
const EPISODE_NUMBER_PATTERN = /Trash Taste (?:Episode )?#(\d+)/;

export function parseYouTubeEpisodeTitle(
  rawTitle: string,
  videoId: string,
  publishedAt: string,
  thumbnailUrl: string | null,
): ParsedYouTubeEpisodeBase | null {
  const match = rawTitle.match(EPISODE_NUMBER_PATTERN);
  if (!match) {
    return null;
  }

  const episodeNumber = Number.parseInt(match[1]!, 10);
  if (Number.isNaN(episodeNumber)) {
    return null;
  }

  const title = rawTitle.split("| Trash Taste")[0]?.trim();
  if (!title) {
    return null;
  }

  return {
    episode_number: episodeNumber,
    title,
    youtube_id: videoId,
    youtube_url: `https://www.youtube.com/watch?v=${videoId}`,
    thumbnail_url: thumbnailUrl,
    published_at: publishedAt,
    duration_seconds: null,
  };
}
