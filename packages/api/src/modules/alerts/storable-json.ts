import type { NextFunction, Request, Response } from 'express';

/** Far deeper than any real alert, far shallower than anything that recurses over it can take. */
const MAX_DEPTH = 100;

const REPLACEMENT = '\uFFFD';
const TOO_DEEP = '[removed: nested too deeply]';

/** A surrogate with no partner; under the `u` flag a proper pair is one character and not matched. */
const LONE_SURROGATE = /\p{Surrogate}/gu;

/**
 * The same JSON value, minus what PostgreSQL cannot store.
 *
 * NUL and unpaired surrogates are legal in JSON and refused by both `text` and
 * `jsonb`; each becomes the Unicode replacement character. Nesting is cut off at
 * a fixed depth.
 */
export function toStorableJson(value: unknown, depth = 0): unknown {
  if (typeof value === 'string') return cleanText(value);
  if (typeof value !== 'object' || value === null) return value;
  if (depth >= MAX_DEPTH) return TOO_DEEP;
  if (Array.isArray(value)) return value.map((entry) => toStorableJson(entry, depth + 1));
  // fromEntries defines keys rather than assigning them, so a "__proto__" in the
  // payload stays an ordinary key.
  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [cleanText(key), toStorableJson(entry, depth + 1)]),
  );
}

function cleanText(text: string): string {
  return text.replaceAll('\0', REPLACEMENT).replace(LONE_SURROGATE, REPLACEMENT);
}

/**
 * Cleans an alert before validation sees it.
 *
 * Part of an alert is text an attacker chose: a user agent, a file name, a
 * request path. One NUL in it used to fail the insert, and the detection was
 * lost with it, so the alert is repaired rather than refused. A middleware and
 * not a pipe, because the global validation pipe recurses over the body first
 * and a deep enough payload would overflow its stack.
 */
export function storableJsonBody(request: Request, _response: Response, next: NextFunction): void {
  request.body = toStorableJson(request.body);
  next();
}
