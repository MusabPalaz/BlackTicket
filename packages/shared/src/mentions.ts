/** An `@` at the start or after something that cannot be part of an address. */
const MENTION_PATTERN = /(?:^|[^a-z0-9._@-])@([a-z0-9._-]{3,65})/gi;

/**
 * The usernames a text may be addressing, lower-cased.
 *
 * Candidates, not people: the caller looks up which of them exist. A username
 * may itself end in a full stop, so for "ask @selin." both readings are returned.
 */
export function mentionedUsernames(text: string): string[] {
  const names = new Set<string>();
  for (const match of text.matchAll(MENTION_PATTERN)) {
    const name = match[1]!.toLowerCase();
    names.add(name);
    names.add(name.replace(/[._-]+$/, ''));
  }
  names.delete('');
  return [...names];
}
