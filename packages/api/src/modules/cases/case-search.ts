import { parseCaseNumber } from '@black-ticket/shared';

/** The sequence is a 32-bit column; asking it for more is an error, not a miss. */
const MAX_CASE_NUMBER = 2_147_483_647;

/**
 * The case number a search term names, or null when it names none.
 *
 * Either the full reference (BT-2026-000123) or the bare number, with or
 * without a `#`. Digits inside anything else stay text: an IP address or a
 * date is not a case number with punctuation in it.
 */
export function caseNumberFromSearch(term: string): number | null {
  const trimmed = term.trim();
  const bare = /^#?(\d{1,10})$/.exec(trimmed);
  const number = bare ? Number(bare[1]) : parseCaseNumber(trimmed);
  return number !== null && number > 0 && number <= MAX_CASE_NUMBER ? number : null;
}
