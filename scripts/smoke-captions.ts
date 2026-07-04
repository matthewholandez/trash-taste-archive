import { parseJson3Captions } from "@/lib/transcript/captions";
import {
  chunkCues,
  paragraphsToTranscriptLines,
  validateParagraphs,
} from "@/lib/transcript/paragraphs";

function assert(condition: boolean, message: string) {
  if (!condition) {
    throw new Error(message);
  }
}

function assertThrows(fn: () => unknown, message: string) {
  try {
    fn();
  } catch {
    return;
  }

  throw new Error(message);
}

const cues = parseJson3Captions(JSON.stringify({
  events: [
    { tStartMs: 0, segs: [{ utf8: "[Music]" }] },
    { tStartMs: 1000, segs: [{ utf8: "hello " }, { utf8: "world" }] },
    { tStartMs: 2000, aAppend: true, segs: [{ utf8: "hello world again" }] },
    { tStartMs: 605000, segs: [{ utf8: "after the boundary" }] },
    { tStartMs: 606000, segs: [{ utf8: "with [laughter] cleanup" }] },
  ],
}));

assert(cues.length === 3, "Expected parser to keep three usable cues");
assert(cues[0]!.text === "hello world", "Expected joined caption text");
assert(
  cues[2]!.text === "with cleanup",
  "Expected bracketed non-speech tags to be stripped",
);

const chunks = chunkCues(cues, 600);
assert(chunks.length === 2, "Expected cues to split on a 10-minute boundary");
assert(chunks[0]!.cues.length === 1, "Expected first chunk to contain one cue");
assert(chunks[1]!.cues.length === 2, "Expected second chunk to contain two cues");

const paragraphs = validateParagraphs(
  {
    paragraphs: [
      {
        seconds: 700,
        text: "This paragraph starts after the second cue and has enough substance.",
      },
      {
        seconds: 601,
        text: "This paragraph is earlier and should sort before the later paragraph.",
      },
    ],
  },
  chunks[1]!,
);

assert(paragraphs[0]!.seconds === 601, "Expected paragraphs to sort by seconds");
assert(
  paragraphs[1]!.seconds === chunks[1]!.endSeconds + 5,
  "Expected seconds to clamp to chunk end plus tolerance",
);

assertThrows(
  () => validateParagraphs({ paragraphs: [] }, chunks[0]!),
  "Expected empty paragraph output to throw",
);
assertThrows(
  () => validateParagraphs({ paragraphs: [{ seconds: 1, text: "tiny" }] }, chunks[1]!),
  "Expected short output to throw",
);

const lines = paragraphsToTranscriptLines([
  { seconds: 65.9, text: "  First readable paragraph.  " },
]);

assert(lines[0]!.seconds === 65, "Expected transcript seconds to floor");
assert(lines[0]!.time === "1:05", "Expected transcript time to format");
assert(lines[0]!.text === "First readable paragraph.", "Expected text to trim");

console.log("captions smoke test passed");
