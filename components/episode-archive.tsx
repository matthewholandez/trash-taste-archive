"use client";

import { useEffect, useRef, useState } from "react";
import { EpisodeCard } from "@/components/episode-card";
import type { EpisodeListItem } from "@/lib/types";

type EpisodeArchiveProps = {
  initialEpisodes: EpisodeListItem[];
  totalCount: number | null;
  pageSize: number;
  onLoadMore: (offset: number) => Promise<EpisodeListItem[]>;
  onSearch: (query: string) => Promise<EpisodeListItem[]>;
};

export function EpisodeArchive({
  initialEpisodes,
  totalCount,
  pageSize,
  onLoadMore,
  onSearch,
}: EpisodeArchiveProps) {
  const [episodes, setEpisodes] = useState(initialEpisodes);
  const [loadingMore, setLoadingMore] = useState(false);
  const [reachedEnd, setReachedEnd] = useState(
    initialEpisodes.length < pageSize,
  );

  const [query, setQuery] = useState("");
  const [searchResults, setSearchResults] = useState<EpisodeListItem[] | null>(
    null,
  );
  const searchToken = useRef(0);

  const searchActive = query.trim() !== "";

  // Debounced server-side search across the whole catalog. A monotonic token
  // discards out-of-order responses so the latest query always wins. All state
  // updates happen inside the timer callback (never synchronously in the effect).
  useEffect(() => {
    const trimmed = query.trim();
    const token = ++searchToken.current;

    const timer = setTimeout(
      async () => {
        if (trimmed === "") {
          setSearchResults(null);
          return;
        }
        const results = await onSearch(trimmed);
        if (token === searchToken.current) {
          setSearchResults(results);
        }
      },
      trimmed === "" ? 0 : 250,
    );

    return () => clearTimeout(timer);
  }, [query, onSearch]);

  async function handleLoadMore() {
    if (loadingMore || reachedEnd) {
      return;
    }
    setLoadingMore(true);
    try {
      const next = await onLoadMore(episodes.length);
      setEpisodes((current) => [...current, ...next]);
      if (next.length < pageSize) {
        setReachedEnd(true);
      }
    } finally {
      setLoadingMore(false);
    }
  }

  const searchPending = searchActive && searchResults === null;
  const list = searchActive ? (searchResults ?? []) : episodes;

  const countLabel = searchActive
    ? searchPending
      ? "Searching…"
      : totalCount != null
        ? `${list.length} of ${totalCount} episodes`
        : `${list.length} ${list.length === 1 ? "result" : "results"}`
    : totalCount != null
      ? `Showing ${episodes.length} of ${totalCount} episodes`
      : `Showing ${episodes.length} episodes`;

  const remaining =
    totalCount != null ? totalCount - episodes.length : pageSize;
  const nextBatch = Math.min(pageSize, remaining);

  return (
    <section id="episodes" className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-display text-2xl tracking-tight text-foreground uppercase sm:text-3xl">
            All episodes
          </h2>
          <p className="mt-1 text-sm text-muted">{countLabel}</p>
        </div>

        <label className="block w-full sm:max-w-sm">
          <span className="sr-only">Search episodes</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search by title or number"
            className="w-full rounded-md border border-border bg-background px-4 py-2.5 text-sm text-foreground outline-none transition focus:border-brand-purple focus:ring-2 focus:ring-brand-purple/30"
          />
        </label>
      </div>

      {searchActive && !searchPending && list.length === 0 ? (
        <div className="rounded-lg border border-dashed border-brand-purple/40 bg-surface px-6 py-10 text-center">
          <p className="font-medium text-foreground">No episodes found</p>
          <p className="mt-2 text-sm text-muted">Try a different search term.</p>
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((episode, index) => (
            <EpisodeCard key={episode.id} episode={episode} index={index} />
          ))}
        </div>
      )}

      {!searchActive ? (
        <div className="mt-10 flex flex-col items-center gap-3">
          {!reachedEnd ? (
            <>
              <button
                type="button"
                onClick={handleLoadMore}
                disabled={loadingMore}
                className="inline-flex items-center gap-2.5 rounded-full bg-brand-purple px-7 py-3.5 font-display text-sm tracking-wide text-foreground-on-purple uppercase shadow-[0_6px_18px_-6px_var(--color-brand-purple)] transition hover:-translate-y-0.5 hover:shadow-[0_10px_24px_-6px_var(--color-brand-purple)] disabled:opacity-85 motion-reduce:transition-none motion-reduce:hover:translate-y-0"
              >
                {loadingMore ? (
                  <span
                    aria-hidden
                    className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
                  />
                ) : null}
                {loadingMore ? "Loading" : `Load ${nextBatch} more`}
              </button>
              <p className="text-xs text-muted">
                Only the episodes shown are fetched from storage
              </p>
            </>
          ) : (
            <div className="flex items-center gap-2.5 text-[13px] text-muted">
              <span className="h-px w-7 bg-border" />
              You&rsquo;ve reached the very first episode
              <span className="h-px w-7 bg-border" />
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}
