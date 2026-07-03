import { execFile } from "node:child_process";
import { access, mkdir, readFile, readdir, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { loadEnvLocal } from "./load-env-local";
import { revalidateEpisodesCache } from "./lib/revalidate-episodes";
import { createSecretSupabaseClient } from "@/lib/supabase/server";
import { parseJson3Captions } from "@/lib/transcript/captions";
import { cleanChunkWithLlm } from "@/lib/transcript/openrouter";
import {
  chunkCues,
  paragraphsToTranscriptLines,
  validateParagraphs,
  type CleanedParagraph,
} from "@/lib/transcript/paragraphs";
import type { TranscriptLine, TranscriptionStatus } from "@/lib/types";

loadEnvLocal();

const execFileAsync = promisify(execFile);

type EpisodeRecord = {
  episode_number: number;
  youtube_id: string;
  transcription_status: TranscriptionStatus;
};

type Options = {
  captionsDir: string;
  concurrency: number;
  dryRun: boolean;
  episodeNumbers: number[];
  fetchOnly: boolean;
  force: boolean;
  includeComplete: boolean;
  limit: number | null;
};

type Stats = {
  fetched: number;
  generated: number;
  uploaded: number;
  skipped: number;
  failed: number;
};

function parsePositiveInteger(value: string | undefined, flag: string): number {
  const parsed = Number(value);

  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${flag} must be a positive integer`);
  }

  return parsed;
}

function parseArgs(argv: string[]): Options {
  const options: Options = {
    captionsDir: process.env.CAPTIONS_DIR ?? "./captions",
    concurrency: 2,
    dryRun: false,
    episodeNumbers: [],
    fetchOnly: false,
    force: false,
    includeComplete: false,
    limit: null,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]!;

    if (arg === "--force") {
      options.force = true;
      continue;
    }

    if (arg === "--include-complete") {
      options.includeComplete = true;
      continue;
    }

    if (arg === "--fetch-only") {
      options.fetchOnly = true;
      continue;
    }

    if (arg === "--dry-run") {
      options.dryRun = true;
      continue;
    }

    if (arg === "--limit") {
      options.limit = parsePositiveInteger(argv[index + 1], "--limit");
      index += 1;
      continue;
    }

    if (arg === "--concurrency") {
      options.concurrency = parsePositiveInteger(argv[index + 1], "--concurrency");
      index += 1;
      continue;
    }

    if (arg === "--dir") {
      options.captionsDir = argv[index + 1] ?? "";

      if (!options.captionsDir) {
        throw new Error("--dir requires a path");
      }

      index += 1;
      continue;
    }

    const episodeNumber = Number(arg);

    if (Number.isInteger(episodeNumber) && episodeNumber > 0) {
      options.episodeNumbers.push(episodeNumber);
      continue;
    }

    throw new Error(`Unknown argument: ${arg}`);
  }

  return options;
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

function captionPath(captionsDir: string, episodeNumber: number): string {
  return join(captionsDir, `${episodeNumber}.en.json3`);
}

function cacheDir(captionsDir: string, episodeNumber: number): string {
  return join(captionsDir, "cache", String(episodeNumber));
}

function transcriptCachePath(captionsDir: string, episodeNumber: number): string {
  return join(cacheDir(captionsDir, episodeNumber), "transcript.json");
}

async function writeJson(path: string, value: unknown): Promise<void> {
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

async function checkYtDlpInstalled(): Promise<void> {
  try {
    await execFileAsync("yt-dlp", ["--version"]);
  } catch {
    throw new Error("Missing yt-dlp. Install it with: brew install yt-dlp");
  }
}

async function removeEpisodeCaptionFiles(
  captionsDir: string,
  episodeNumber: number,
): Promise<void> {
  if (!(await pathExists(captionsDir))) {
    return;
  }

  const prefix = `${episodeNumber}.`;
  const files = await readdir(captionsDir);

  await Promise.all(
    files
      .filter((name) => name.startsWith(prefix) && name.endsWith(".json3"))
      .map((name) => unlink(join(captionsDir, name))),
  );
}

async function resolveCaptionPath(
  captionsDir: string,
  episodeNumber: number,
): Promise<string | null> {
  const expected = captionPath(captionsDir, episodeNumber);

  if (await pathExists(expected)) {
    return expected;
  }

  if (!(await pathExists(captionsDir))) {
    return null;
  }

  const prefix = `${episodeNumber}.`;
  const files = await readdir(captionsDir);
  const fallback = files.find(
    (name) => name.startsWith(prefix) && name.endsWith(".json3"),
  );

  return fallback ? join(captionsDir, fallback) : null;
}

async function fetchCaptions(
  episode: EpisodeRecord,
  options: Options,
): Promise<string | null> {
  const existing = await resolveCaptionPath(options.captionsDir, episode.episode_number);

  if (existing && !options.force) {
    console.log(`Ep ${episode.episode_number}: captions already cached`);
    return existing;
  }

  await mkdir(options.captionsDir, { recursive: true });

  if (options.force) {
    await removeEpisodeCaptionFiles(options.captionsDir, episode.episode_number);
  }

  try {
    await execFileAsync("yt-dlp", [
      "--skip-download",
      "--write-auto-subs",
      "--sub-langs",
      "en",
      "--sub-format",
      "json3",
      "-o",
      join(options.captionsDir, String(episode.episode_number)),
      `https://www.youtube.com/watch?v=${episode.youtube_id}`,
    ]);
  } catch {
    console.warn(`Ep ${episode.episode_number}: no captions available - skipped`);
    return null;
  }

  const fetched = await resolveCaptionPath(options.captionsDir, episode.episode_number);

  if (!fetched) {
    console.warn(`Ep ${episode.episode_number}: no captions file produced - skipped`);
    return null;
  }

  console.log(`Ep ${episode.episode_number}: fetched captions`);
  return fetched;
}

async function cleanEpisode(
  episode: EpisodeRecord,
  captionsPath: string,
  options: Options,
): Promise<TranscriptLine[]> {
  const raw = await readFile(captionsPath, "utf8");
  const cues = parseJson3Captions(raw);

  if (cues.length === 0) {
    throw new Error("captions contained zero usable cues");
  }

  const chunks = chunkCues(cues);
  const dir = cacheDir(options.captionsDir, episode.episode_number);
  const paragraphs: CleanedParagraph[] = [];
  let previousParagraph: string | null = null;

  await mkdir(dir, { recursive: true });

  for (const chunk of chunks) {
    const chunkPath = join(dir, `chunk-${chunk.index}.json`);
    let chunkParagraphs: CleanedParagraph[] | null = null;

    if (!options.force && (await pathExists(chunkPath))) {
      try {
        const cached = JSON.parse(await readFile(chunkPath, "utf8")) as unknown;
        chunkParagraphs = validateParagraphs(cached, chunk);
        console.log(
          `Ep ${episode.episode_number}: chunk ${chunk.index + 1}/${chunks.length} cached`,
        );
      } catch (error) {
        console.warn(
          `Ep ${episode.episode_number}: chunk ${chunk.index + 1} cache invalid - regenerating (${error instanceof Error ? error.message : String(error)})`,
        );
      }
    }

    if (!chunkParagraphs) {
      chunkParagraphs = await cleanChunkWithLlm(chunk, previousParagraph);
      await writeJson(chunkPath, { paragraphs: chunkParagraphs });
      console.log(
        `Ep ${episode.episode_number}: chunk ${chunk.index + 1}/${chunks.length} cleaned`,
      );
    }

    paragraphs.push(...chunkParagraphs);
    previousParagraph = chunkParagraphs.at(-1)?.text ?? previousParagraph;
  }

  const transcript = paragraphsToTranscriptLines(paragraphs);
  await writeJson(transcriptCachePath(options.captionsDir, episode.episode_number), transcript);

  return transcript;
}

async function uploadTranscript(
  episodeNumber: number,
  transcript: TranscriptLine[],
  supabase: ReturnType<typeof createSecretSupabaseClient>,
): Promise<void> {
  const { error } = await supabase
    .from("episodes")
    .update({
      transcript,
      transcription_status: "complete",
      updated_at: new Date().toISOString(),
    })
    .eq("episode_number", episodeNumber);

  if (error) {
    throw new Error(error.message);
  }
}

async function runWithConcurrency<T>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  let nextIndex = 0;
  const workerCount = Math.min(concurrency, items.length);

  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (nextIndex < items.length) {
        const item = items[nextIndex]!;
        nextIndex += 1;
        await worker(item);
      }
    }),
  );
}

async function selectTargets(
  episodes: EpisodeRecord[],
  options: Options,
  stats: Stats,
): Promise<EpisodeRecord[]> {
  const byNumber = new Map(
    episodes.map((episode) => [episode.episode_number, episode]),
  );
  const initial =
    options.episodeNumbers.length > 0
      ? options.episodeNumbers.flatMap((episodeNumber) => {
          const episode = byNumber.get(episodeNumber);

          if (!episode) {
            console.warn(`Ep ${episodeNumber}: no matching episode row - skipped`);
            stats.skipped += 1;
            return [];
          }

          return [episode];
        })
      : episodes;
  const targets: EpisodeRecord[] = [];

  for (const episode of initial) {
    if (
      !options.includeComplete &&
      episode.transcription_status === "complete"
    ) {
      stats.skipped += 1;
      continue;
    }

    if (
      !options.force &&
      (await pathExists(transcriptCachePath(options.captionsDir, episode.episode_number)))
    ) {
      stats.skipped += 1;
      continue;
    }

    targets.push(episode);
  }

  return options.limit ? targets.slice(0, options.limit) : targets;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const stats: Stats = {
    fetched: 0,
    generated: 0,
    uploaded: 0,
    skipped: 0,
    failed: 0,
  };

  await checkYtDlpInstalled();

  const supabase = createSecretSupabaseClient();
  const { data, error } = await supabase
    .from("episodes")
    .select("episode_number,youtube_id,transcription_status")
    .order("episode_number", { ascending: true });

  if (error) {
    throw new Error(`Episode lookup failed: ${error.message}`);
  }

  const targets = await selectTargets((data ?? []) as EpisodeRecord[], options, stats);

  if (targets.length === 0) {
    console.log("No episodes to process.");
    return;
  }

  const captionPaths = new Map<number, string>();

  for (const episode of targets) {
    const before = await resolveCaptionPath(options.captionsDir, episode.episode_number);
    const path = await fetchCaptions(episode, options);

    if (!path) {
      stats.skipped += 1;
      continue;
    }

    const after = await resolveCaptionPath(options.captionsDir, episode.episode_number);

    if (!before || before !== after || options.force) {
      stats.fetched += 1;
    }

    captionPaths.set(episode.episode_number, path);
  }

  if (options.fetchOnly) {
    console.log(
      `\nDone - ${stats.fetched} fetched, ${stats.skipped} skipped, ${stats.failed} failed.`,
    );
    return;
  }

  const cleanTargets = targets.filter((episode) =>
    captionPaths.has(episode.episode_number),
  );

  await runWithConcurrency(cleanTargets, options.concurrency, async (episode) => {
    try {
      const path = captionPaths.get(episode.episode_number);

      if (!path) {
        stats.skipped += 1;
        return;
      }

      const transcript = await cleanEpisode(episode, path, options);
      stats.generated += 1;

      if (options.dryRun) {
        console.log(
          `Ep ${episode.episode_number}: dry run generated ${transcript.length} transcript lines`,
        );
        return;
      }

      await uploadTranscript(episode.episode_number, transcript, supabase);
      console.log(
        `Ep ${episode.episode_number}: uploaded ${transcript.length} transcript lines`,
      );
      stats.uploaded += 1;
    } catch (error) {
      console.error(
        `Ep ${episode.episode_number}: failed - ${error instanceof Error ? error.message : String(error)}`,
      );
      stats.failed += 1;
    }
  });

  console.log(
    `\nDone - ${stats.fetched} fetched, ${stats.generated} generated, ${stats.uploaded} uploaded, ${stats.skipped} skipped, ${stats.failed} failed.`,
  );

  if (!options.dryRun && stats.uploaded > 0) {
    await revalidateEpisodesCache();
  }

  if (stats.failed > 0) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
