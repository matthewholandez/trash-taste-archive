import { Suspense } from "react";
import { EmptyState } from "@/components/empty-state";
import { EpisodeStatsBar } from "@/components/episode-stats-bar";
import { SiteShell } from "@/components/site-shell";
import { EpisodeArchive } from "@/components/episode-archive";
import { HeroLatestEpisode } from "@/components/hero-latest-episode";
import {
  loadMoreEpisodes,
  searchEpisodesAction,
} from "@/lib/episodes-actions";
import {
  EPISODES_PAGE_SIZE,
  getEpisodesPage,
  getEpisodeStats,
  getLatestEpisode,
} from "@/lib/episodes";
import type { EpisodeStats } from "@/lib/blob/stats";
import type { Episode, EpisodeListItem } from "@/lib/types";

type PageContent =
  | {
      kind: "ready";
      latestEpisode: Episode;
      episodes: EpisodeListItem[];
      stats: EpisodeStats | null;
    }
  | { kind: "empty" }
  | { kind: "error"; message: string };

async function loadPageContent(): Promise<PageContent> {
  try {
    const [episodes, latestEpisode, stats] = await Promise.all([
      getEpisodesPage(0, EPISODES_PAGE_SIZE),
      getLatestEpisode(),
      getEpisodeStats(),
    ]);

    if (episodes.length === 0 || !latestEpisode) {
      return { kind: "empty" };
    }

    return {
      kind: "ready",
      latestEpisode,
      episodes,
      stats,
    };
  } catch (error) {
    return {
      kind: "error",
      message: error instanceof Error ? error.message : "Something went wrong",
    };
  }
}

export default function HomePage() {
  return (
    <SiteShell showCommunityNotice>
      <Suspense fallback={<HomeLoading />}>
        <HomeContent />
      </Suspense>
    </SiteShell>
  );
}

async function HomeContent() {
  const content = await loadPageContent();

  if (content.kind === "empty") {
    return (
      <EmptyState
        title="No episodes yet"
        description="Run the sync job after configuring Supabase and your YouTube API key. POST /api/sync/episodes with your CRON_SECRET to populate the archive."
      />
    );
  }

  if (content.kind === "error") {
    return (
      <EmptyState title="Something went wrong" description={content.message} />
    );
  }

  return (
    <>
      <EpisodeStatsBar stats={content.stats} />
      <HeroLatestEpisode episode={content.latestEpisode} />
      <EpisodeArchive
        initialEpisodes={content.episodes}
        totalCount={content.stats?.total_episodes ?? null}
        pageSize={EPISODES_PAGE_SIZE}
        onLoadMore={loadMoreEpisodes}
        onSearch={searchEpisodesAction}
      />
    </>
  );
}

function HomeLoading() {
  return (
    <div className="flex flex-col gap-10">
      <div className="aspect-video animate-pulse rounded-lg bg-brand-purple/10" />
      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }).map((_, index) => (
          <div
            key={index}
            className="aspect-video animate-pulse rounded-lg bg-brand-purple/10"
          />
        ))}
      </div>
    </div>
  );
}

