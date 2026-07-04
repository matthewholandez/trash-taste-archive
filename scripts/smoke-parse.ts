import { parseGuests } from "@/lib/guests";
import { parseYouTubeEpisodeTitle } from "@/lib/youtube/parse";

function assert(condition: boolean, message: string) {
  if (!condition) {
    throw new Error(message);
  }
}

const parsed = parseYouTubeEpisodeTitle(
  "Gamers Are Eating Good in 2026 | Trash Taste #314",
  "abc123",
  "2026-06-26T20:00:00Z",
  "https://i.ytimg.com/vi/abc123/maxresdefault.jpg",
);

assert(parsed !== null, "Expected episode to parse");
assert(parsed!.episode_number === 314, "Expected episode number 314");
assert(
  parsed!.title === "Gamers Are Eating Good in 2026",
  "Expected cleaned title",
);

// Episode 77 uses "Trash Taste Episode #<n>" instead of "Trash Taste #<n>".
const episodeVariant = parseYouTubeEpisodeTitle(
  "Why We Started Trash Taste | Trash Taste Episode #77",
  "ep77id",
  "2021-08-08T20:00:00Z",
  null,
);

assert(episodeVariant !== null, "Expected 'Episode #' variant to parse");
assert(episodeVariant!.episode_number === 77, "Expected episode number 77");
assert(
  episodeVariant!.title === "Why We Started Trash Taste",
  "Expected cleaned title for 'Episode #' variant",
);

const discarded = parseYouTubeEpisodeTitle(
  "Trash Taste Live at Anime Expo",
  "xyz789",
  "2026-06-26T20:00:00Z",
  null,
);

assert(discarded === null, "Expected non-episode upload to be discarded");

// --- parseGuests ---

function assertGuests(
  title: string,
  expectedTitle: string,
  expectedGuests: string[],
) {
  const { displayTitle, guests } = parseGuests(title);
  assert(
    displayTitle === expectedTitle,
    `Expected title "${expectedTitle}", got "${displayTitle}"`,
  );
  assert(
    guests.length === expectedGuests.length &&
      guests.every((g, i) => g === expectedGuests[i]),
    `Expected guests ${JSON.stringify(expectedGuests)}, got ${JSON.stringify(guests)}`,
  );
}

assertGuests("Our Boss Joins Us ft. Sydsnap", "Our Boss Joins Us", ["Sydsnap"]);
assertGuests("Our Boss Joins Us ft. @Sydsnap", "Our Boss Joins Us", ["Sydsnap"]);
assertGuests("We Argue About Anime (ft. Joey & Connor)", "We Argue About Anime", [
  "Joey",
  "Connor",
]);
assertGuests("The Big One ft. A, B and C", "The Big One", ["A", "B", "C"]);
// Real-world titles from the archive:
assertGuests("MR AFFABLE STRIKES BACK (ft. @AbroadinJapan)", "MR AFFABLE STRIKES BACK", [
  "AbroadinJapan",
]);
// No space after the dot.
assertGuests("Going Tip to Tip With Ludwig (ft.@ludwig)", "Going Tip to Tip With Ludwig", [
  "ludwig",
]);
// Bidi isolate control chars wrapping the handle.
assertGuests(
  "The Man Behind YouTube's Craziest Experiment (ft.⁨@ethan⁩ )",
  "The Man Behind YouTube's Craziest Experiment",
  ["ethan"],
);
// "with @handle" is treated as a guest marker...
assertGuests("We Spent a Day with @SmoshAlike", "We Spent a Day", ["SmoshAlike"]);
// ...but a plain "with <topic>" (no @ handle) is left in the title.
assertGuests("The Problem with Modern Anime", "The Problem with Modern Anime", []);
// "Microsoft" must not false-match on the embedded "ft".
assertGuests("How Microsoft Broke Gaming", "How Microsoft Broke Gaming", []);
assertGuests("The 3rd Trash Taste Awards", "The 3rd Trash Taste Awards", []);
assertGuests(
  "Gamers Are Eating Good in 2026",
  "Gamers Are Eating Good in 2026",
  [],
);

console.log("parse smoke test passed");
