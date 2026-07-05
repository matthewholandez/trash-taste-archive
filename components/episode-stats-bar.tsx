import { formatTotalWatchTime, formatViewCount } from "@/lib/format";
import type { EpisodeStats } from "@/lib/blob/stats";

type EpisodeStatsBarProps = {
  stats: EpisodeStats | null;
};

type Stat = {
  label: string;
  value: string;
};

export function EpisodeStatsBar({ stats }: EpisodeStatsBarProps) {
  if (!stats) {
    return null;
  }

  const items: Stat[] = [
    { label: "Episodes", value: String(stats.total_episodes) },
    { label: "Watch time", value: formatTotalWatchTime(stats.total_duration_seconds) ?? "—" },
    { label: "Total views", value: formatViewCount(stats.total_view_count) ?? "—" },
  ];

  return (
    <section className="grid grid-cols-3 gap-4 rounded-lg border border-border bg-background p-6 shadow-lg shadow-brand-purple/10">
      {items.map((item) => (
        <div key={item.label} className="flex flex-col items-center gap-1 text-center">
          <span className="font-display text-3xl leading-none tracking-tight text-brand-purple sm:text-4xl">
            {item.value}
          </span>
          <span className="text-xs font-semibold tracking-[0.15em] text-muted uppercase">
            {item.label}
          </span>
        </div>
      ))}
    </section>
  );
}
