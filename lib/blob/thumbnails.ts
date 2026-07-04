import { put } from "@vercel/blob";
import { getBlobToken } from "@/lib/blob/env";

// Marker present in every public Blob URL. Used to tell an already-mirrored
// thumbnail apart from a raw YouTube CDN link so re-syncs don't re-upload.
const BLOB_HOST_MARKER = ".blob.vercel-storage.com";

// Bounded concurrency for the mirror pass — a full backfill touches ~300
// images, so cap parallelism to stay well within the sync function timeout
// without hammering the YouTube CDN.
const MIRROR_CONCURRENCY = 8;

export function isBlobUrl(url: string | null | undefined): boolean {
  return typeof url === "string" && url.includes(BLOB_HOST_MARKER);
}

/**
 * Download one YouTube thumbnail and upload it to Vercel Blob under a stable,
 * deterministic path (`thumbnails/<youtubeId>.jpg`). Overwriting keeps the URL
 * constant, so a re-mirror never invalidates the URL already stored in the DB.
 * Returns the Blob URL, or `null` if the source could not be fetched.
 */
async function mirrorThumbnailToBlob(
  youtubeId: string,
  sourceUrl: string,
  token: string,
): Promise<string | null> {
  const response = await fetch(sourceUrl);
  if (!response.ok) {
    console.warn(
      `Thumbnail mirror: failed to fetch ${sourceUrl} (${response.status})`,
    );
    return null;
  }

  const contentType = response.headers.get("content-type") ?? "image/jpeg";
  const body = await response.arrayBuffer();

  const blob = await put(`thumbnails/${youtubeId}.jpg`, body, {
    access: "public",
    contentType,
    token,
    addRandomSuffix: false,
    allowOverwrite: true,
  });

  return blob.url;
}

type MirrorInput = {
  youtube_id: string;
  /** Freshly parsed YouTube CDN thumbnail for this sync. */
  thumbnail_url: string | null;
};

/**
 * Resolve the thumbnail URL to persist for each episode, mirroring YouTube CDN
 * images into Vercel Blob. Episodes already pointing at Blob are skipped, so
 * the first sync backfills everything and later syncs only touch new episodes.
 *
 * Best-effort: any failure (missing token, fetch/upload error) falls back to the
 * previously stored URL or the raw YouTube URL, so mirroring can never break the
 * core episode sync.
 */
export async function mirrorEpisodeThumbnails(
  episodes: MirrorInput[],
  existingThumbnails: Map<string, string | null>,
): Promise<Map<string, string | null>> {
  const resolved = new Map<string, string | null>();

  let token: string;
  try {
    token = getBlobToken();
  } catch (error) {
    console.warn(
      `Thumbnail mirror skipped: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
    for (const episode of episodes) {
      resolved.set(
        episode.youtube_id,
        existingThumbnails.get(episode.youtube_id) ?? episode.thumbnail_url,
      );
    }
    return resolved;
  }

  const pending: MirrorInput[] = [];

  for (const episode of episodes) {
    const existing = existingThumbnails.get(episode.youtube_id);
    if (isBlobUrl(existing)) {
      // Already mirrored — keep the stable Blob URL, skip the round-trip.
      resolved.set(episode.youtube_id, existing!);
    } else {
      pending.push(episode);
    }
  }

  for (let index = 0; index < pending.length; index += MIRROR_CONCURRENCY) {
    const batch = pending.slice(index, index + MIRROR_CONCURRENCY);
    await Promise.all(
      batch.map(async (episode) => {
        const fallback =
          existingThumbnails.get(episode.youtube_id) ?? episode.thumbnail_url;

        if (!episode.thumbnail_url) {
          resolved.set(episode.youtube_id, fallback);
          return;
        }

        try {
          const mirrored = await mirrorThumbnailToBlob(
            episode.youtube_id,
            episode.thumbnail_url,
            token,
          );
          resolved.set(episode.youtube_id, mirrored ?? fallback);
        } catch (error) {
          console.warn(
            `Thumbnail mirror: ${episode.youtube_id} failed, keeping source — ${
              error instanceof Error ? error.message : String(error)
            }`,
          );
          resolved.set(episode.youtube_id, fallback);
        }
      }),
    );
  }

  return resolved;
}
