import { formatTimestamp } from "@/lib/format";
import type { TranscriptLine } from "@/lib/types";
import type { CaptionCue } from "@/lib/transcript/captions";

const DEFAULT_CHUNK_SECONDS = 600;
const MIN_OUTPUT_RATIO = 0.4;

export type CueChunk = {
  index: number;
  startSeconds: number;
  endSeconds: number;
  cues: CaptionCue[];
};

export type CleanedParagraph = {
  seconds: number;
  text: string;
};

function textLength(text: string): number {
  return text.replace(/\s+/g, " ").trim().length;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function chunkCues(
  cues: CaptionCue[],
  chunkSeconds = DEFAULT_CHUNK_SECONDS,
): CueChunk[] {
  if (chunkSeconds <= 0) {
    throw new Error("chunkSeconds must be greater than 0");
  }

  const chunks: CueChunk[] = [];
  let current: CaptionCue[] = [];
  let chunkStart = cues[0]?.seconds ?? 0;

  for (const cue of cues) {
    if (
      current.length > 0 &&
      cue.seconds >= chunkStart + chunkSeconds
    ) {
      chunks.push({
        index: chunks.length,
        startSeconds: current[0]!.seconds,
        endSeconds: current.at(-1)!.seconds,
        cues: current,
      });
      current = [];
      chunkStart = cue.seconds;
    }

    current.push(cue);
  }

  if (current.length > 0) {
    chunks.push({
      index: chunks.length,
      startSeconds: current[0]!.seconds,
      endSeconds: current.at(-1)!.seconds,
      cues: current,
    });
  }

  return chunks;
}

export function validateParagraphs(
  raw: unknown,
  chunk: CueChunk,
): CleanedParagraph[] {
  const candidate =
    Array.isArray(raw)
      ? raw
      : raw &&
          typeof raw === "object" &&
          "paragraphs" in raw &&
          Array.isArray((raw as { paragraphs?: unknown }).paragraphs)
        ? (raw as { paragraphs: unknown[] }).paragraphs
        : null;

  if (!candidate) {
    throw new Error("LLM output must be an array or an object with paragraphs");
  }

  const paragraphs: CleanedParagraph[] = candidate.map((item, index) => {
    if (!item || typeof item !== "object") {
      throw new Error(`Paragraph ${index + 1} is not an object`);
    }

    const { seconds, text } = item as { seconds?: unknown; text?: unknown };

    if (typeof seconds !== "number" || !Number.isFinite(seconds)) {
      throw new Error(`Paragraph ${index + 1} has invalid seconds`);
    }

    if (typeof text !== "string" || text.trim().length === 0) {
      throw new Error(`Paragraph ${index + 1} has empty text`);
    }

    return {
      seconds: clamp(seconds, chunk.startSeconds - 5, chunk.endSeconds + 5),
      text: text.replace(/\s+/g, " ").trim(),
    };
  });

  if (paragraphs.length === 0) {
    throw new Error("LLM output contained zero paragraphs");
  }

  paragraphs.sort((a, b) => a.seconds - b.seconds);

  for (let index = 1; index < paragraphs.length; index += 1) {
    if (paragraphs[index]!.seconds < paragraphs[index - 1]!.seconds) {
      paragraphs[index]!.seconds = paragraphs[index - 1]!.seconds;
    }
  }

  const inputLength = textLength(chunk.cues.map((cue) => cue.text).join(" "));
  const outputLength = textLength(paragraphs.map((paragraph) => paragraph.text).join(" "));

  if (inputLength > 0 && outputLength < inputLength * MIN_OUTPUT_RATIO) {
    throw new Error(
      `LLM output appears truncated (${outputLength}/${inputLength} characters)`,
    );
  }

  return paragraphs;
}

export function paragraphsToTranscriptLines(
  paragraphs: CleanedParagraph[],
): TranscriptLine[] {
  return paragraphs.map((paragraph) => {
    const seconds = Math.floor(paragraph.seconds);

    return {
      time: formatTimestamp(seconds),
      seconds,
      text: paragraph.text.trim(),
    };
  });
}
