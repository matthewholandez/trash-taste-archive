/**
 * Guests are not stored as structured data — they are embedded in the episode
 * title, e.g. "Our Boss Joins Us ft. Sydsnap" or "... ft. @Sydsnap". This helper
 * splits that trailing "ft." segment off the title so the guest can be shown in a
 * dedicated UI element instead of the headline. Derived purely from the title,
 * mirroring `isAwardsEpisode` in `lib/awards.ts` — no DB or sync changes.
 */

// Matches a trailing guest segment (optionally wrapped in parens) and captures
// everything after it as the guest list. Requires whitespace or an opening paren
// before the keyword so words like "Microsoft" can't false-match. Two markers:
//   - "ft./feat./featuring" — separator is whitespace or a zero-width lookahead at
//     "@", so handle-only forms like "ft.@ludwig" (no space) still parse.
//   - "with"/"w/" — only when immediately followed by an "@" handle, so ordinary
//     "…with <topic>" titles are left untouched.
const GUEST_PATTERN =
  /[\s(]+(?:(?:ft|feat|featuring)\.?(?:\s+|(?=@))|(?:with|w\/)\s*(?=@))([^)]+?)\s*\)?\s*$/i;

// Bidirectional isolate/formatting control chars YouTube sometimes wraps handles
// in (e.g. "ft.⁨@ethan⁩"); trim() does not remove these, so strip them
// up front. Covers LRM/RLM (200e/200f), ALM (061c), and the isolates (2066-2069).
const BIDI_CONTROL = /[\u200e\u200f\u061c\u2066-\u2069]/g;

export type ParsedGuests = {
  displayTitle: string;
  guests: string[];
};

export function parseGuests(rawTitle: string): ParsedGuests {
  const title = rawTitle.replace(BIDI_CONTROL, "");
  const match = title.match(GUEST_PATTERN);
  if (!match) {
    return { displayTitle: title.trim(), guests: [] };
  }

  const guests = match[1]!
    .split(/,|&|\band\b/i)
    .map((name) => name.trim().replace(/^@/, "").trim())
    .filter(Boolean);

  if (guests.length === 0) {
    return { displayTitle: title.trim(), guests: [] };
  }

  return { displayTitle: title.slice(0, match.index).trim(), guests };
}
