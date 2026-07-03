export type CaptionCue = {
  seconds: number;
  text: string;
};

type Json3CaptionSegment = {
  utf8?: string;
};

type Json3CaptionEvent = {
  tStartMs?: number;
  segs?: Json3CaptionSegment[];
  aAppend?: unknown;
};

type Json3CaptionFile = {
  events?: Json3CaptionEvent[];
};

function cleanCaptionText(text: string): string {
  return text
    .replace(/\[(?:music|applause|laughter)\]/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseJson3Captions(raw: string): CaptionCue[] {
  let parsed: Json3CaptionFile;

  try {
    parsed = JSON.parse(raw) as Json3CaptionFile;
  } catch (error) {
    throw new Error(
      `Invalid YouTube json3 captions: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  if (!Array.isArray(parsed.events)) {
    throw new Error("Invalid YouTube json3 captions: missing events array");
  }

  const cues: CaptionCue[] = [];

  for (const event of parsed.events) {
    if (!Array.isArray(event.segs) || event.aAppend !== undefined) {
      continue;
    }

    if (typeof event.tStartMs !== "number" || !Number.isFinite(event.tStartMs)) {
      continue;
    }

    const text = cleanCaptionText(
      event.segs.map((segment) => segment.utf8 ?? "").join(""),
    );

    if (!text) {
      continue;
    }

    cues.push({
      seconds: event.tStartMs / 1000,
      text,
    });
  }

  return cues;
}
