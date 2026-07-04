import Link from "next/link";
import { isAwardsEpisode } from "@/lib/awards";
import { formatDate, formatDuration } from "@/lib/format";
import { parseGuests } from "@/lib/guests";
import { getEpisodePalette } from "@/lib/palettes";
import type { EpisodeListItem } from "@/lib/types";
import { EpisodeThumbnail } from "@/components/episode-thumbnail";
import { THUMBNAIL_ASPECT_CLASS } from "@/lib/thumbnail";

type EpisodeCardProps = {
  episode: EpisodeListItem;
  index: number;
};

export function EpisodeCard({ episode, index }: EpisodeCardProps) {
  const isAwards = isAwardsEpisode(episode.title);
  const { displayTitle, guests } = parseGuests(episode.title);
  const palette = getEpisodePalette(index);
  const published = formatDate(episode.published_at);
  const duration = formatDuration(episode.duration_seconds);
  const meta = [published, duration].filter(Boolean).join(" · ");

  return (
    <article
      className={[
        "group flex h-full flex-col overflow-hidden rounded-lg shadow-sm transition hover:-translate-y-1 hover:shadow-lg focus-within:ring-2 motion-reduce:transition-none motion-reduce:hover:translate-y-0",
        isAwards
          ? "bg-awards-black hover:shadow-awards-gold/25 focus-within:ring-awards-gold/40"
          : "bg-background hover:shadow-brand-purple/20 focus-within:ring-brand-purple/30",
      ].join(" ")}
    >
      <Link
        href={`/episodes/${episode.episode_number}`}
        className="flex h-full flex-col"
      >
        <div
          className={[
            "relative overflow-hidden",
            THUMBNAIL_ASPECT_CLASS,
            isAwards ? "border-b border-awards-gold/30 bg-black" : "bg-surface",
          ].join(" ")}
        >
          {episode.thumbnail_url ? (
            <EpisodeThumbnail
              src={episode.thumbnail_url}
              alt={displayTitle}
              sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
              className="transition duration-300 group-hover:scale-[1.02] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
            />
          ) : (
            <div
              className={[
                "flex h-full items-center justify-center text-sm",
                isAwards ? "text-awards-gold-muted" : "text-muted",
              ].join(" ")}
            >
              No thumbnail
            </div>
          )}
          {isAwards ? (
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-awards-black/80 via-transparent to-awards-gold/10"
            />
          ) : null}
        </div>

        <div className="flex flex-1 flex-col gap-2 p-4">
          {isAwards ? (
            <span className="inline-flex w-fit rounded-sm bg-awards-gold/15 px-2 py-0.5 text-[10px] font-semibold tracking-[0.2em] text-awards-gold-light uppercase">
              Awards
            </span>
          ) : null}

          {guests.length > 0 ? (
            <div
              className="inline-flex w-fit -skew-x-12 self-start bg-brand-purple py-1.5 pr-3.5 pl-[11px] shadow-[0_4px_12px_rgba(93,38,137,0.28)]"
              style={{ borderLeft: `4px solid ${palette.accent}` }}
            >
              <span className="inline-flex skew-x-12 items-center gap-[9px]">
                <span className="text-[9px] font-bold tracking-[0.22em] text-white/[0.62] uppercase">
                  With
                </span>
                <span className="font-display text-[13px] tracking-[0.02em] text-foreground-on-purple uppercase">
                  {guests.join(", ")}
                </span>
              </span>
            </div>
          ) : null}

          <h3
            className={[
              "font-display text-lg leading-snug tracking-tight uppercase",
              isAwards ? "text-awards-gold-light" : "text-foreground",
            ].join(" ")}
          >
            {displayTitle}
          </h3>

          {meta ? (
            <p
              className={[
                "text-sm",
                isAwards ? "text-awards-gold-muted" : "text-muted",
              ].join(" ")}
            >
              {meta}
            </p>
          ) : null}
        </div>

        <div
          className={[
            "relative flex items-center px-4 py-2.5",
            isAwards
              ? "bg-gradient-to-r from-awards-gold to-awards-gold-light"
              : "bg-brand-purple",
          ].join(" ")}
          style={
            isAwards ? undefined : { borderLeft: `4px solid ${palette.accent}` }
          }
        >
          <span
            className={[
              "font-display text-sm tracking-wide uppercase",
              isAwards ? "text-awards-black" : "text-foreground-on-purple",
            ].join(" ")}
          >
            Ep {episode.episode_number}
          </span>
        </div>
      </Link>
    </article>
  );
}
