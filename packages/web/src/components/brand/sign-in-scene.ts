import { EMBLEM_ASPECT, EMBLEM_GRID } from './emblem-grid';

/**
 * What the sign-in backdrop shows and where, as plain functions of time.
 *
 * Nothing here touches a canvas or keeps state between frames: a digit's
 * position is computed from the clock, so the picture is the same on a 60 Hz
 * laptop and on a remote desktop that manages ten frames a second.
 */

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Digit {
  /** Where it belongs in the emblem. */
  x: number;
  y: number;
  /** Where it drifts in from. */
  fromX: number;
  fromY: number;
  /** Seconds before it sets off. */
  delay: number;
  /** 0–1, from the artwork. */
  strength: number;
  /** 0–1, the digit's own randomness. */
  seed: number;
}

export interface Indicator {
  /** Its cell in the grid, the same before and after a change of layout. */
  id: string;
  x: number;
  y: number;
  label: string;
  /** Which of the drifting layers it belongs to. */
  layer: number;
}

export interface SceneLayout {
  width: number;
  height: number;
  emblem: Box;
  form: Box;
  indicators: Indicator[];
  seed: number;
}

export const LAYERS = 2;
/** From a hub's dot to the middle of the case drawn over its word. */
export const CASE_CENTRE = 36;

/** The kinds of indicator that turn up in alerts. Never a value, real or made up. */
const KINDS = ['IP address', 'domain', 'file hash', 'URL', 'e-mail', 'host'];

/** Seconds one digit takes to reach its place. */
const TRAVEL = 1.5;
const MAX_DELAY = 0.9;
/** Seconds until the emblem stands complete. */
export const ASSEMBLED_AT = TRAVEL + MAX_DELAY;
/** Seconds the digits take to clear the screen after signing in. */
export const LEAVE_SECONDS = 0.55;

/** A pass of light over the finished emblem: how often, and how long it takes. */
const LIGHT_EVERY = 10;
const LIGHT_SECONDS = 3;
const LIGHT_FIRST = ASSEMBLED_AT + 0.8;
/** The emblem is a backdrop: this is how much of itself it shows at rest. */
const REST = 0.36;

/** Seconds a group of indicators takes to be linked, shown and let go. */
export const LINK_SECONDS = 6.5;

/** A small repeatable random source, so a resize redraws the same scene. */
export function randomFrom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const easeOut = (value: number) => 1 - (1 - clamp(value)) ** 3;

/** The largest box of the emblem's shape that fits, centred. */
export function fitEmblem(slot: Box): Box {
  const width = Math.min(slot.width, slot.height * EMBLEM_ASPECT);
  const height = width / EMBLEM_ASPECT;
  return {
    x: slot.x + (slot.width - width) / 2,
    y: slot.y + (slot.height - height) / 2,
    width,
    height,
  };
}

export function layoutDigits(emblem: Box, width: number, height: number, random: () => number) {
  const columns = EMBLEM_GRID[0]?.length ?? 1;
  const pitchX = emblem.width / columns;
  const pitchY = emblem.height / EMBLEM_GRID.length;
  const reach = Math.max(width, height);
  const digits: Digit[] = [];

  EMBLEM_GRID.forEach((line, row) => {
    for (let column = 0; column < columns; column += 1) {
      const mark = line[column];
      if (!mark || mark === '.') continue;
      const angle = random() * Math.PI * 2;
      const distance = reach * (0.2 + random() * 0.5);
      const fromCentre = Math.abs(column / columns - 0.5) * 2;
      digits.push({
        x: emblem.x + column * pitchX,
        y: emblem.y + row * pitchY,
        fromX: emblem.x + emblem.width / 2 + Math.cos(angle) * distance,
        fromY: emblem.y + emblem.height / 2 + Math.sin(angle) * distance,
        // The star first, the wing tips last.
        delay: MAX_DELAY * (0.65 * fromCentre + 0.35 * random()),
        strength: Number(mark) / 9,
        seed: random(),
      });
    }
  });

  return { digits, pitchX, pitchY };
}

/** Seconds from `time` until the emblem next changes; 0 while it is changing. */
export function restsFor(time: number): number {
  if (time < ASSEMBLED_AT) return 0;
  if (time < LIGHT_FIRST) return LIGHT_FIRST - time;
  const sinceLight = (time - LIGHT_FIRST) % LIGHT_EVERY;
  return sinceLight <= LIGHT_SECONDS ? 0 : LIGHT_EVERY - sinceLight;
}

/** Position, opacity and value of one digit, `time` seconds in. */
export function digitAt(digit: Digit, time: number, emblem: Box) {
  const arrived = easeOut((time - digit.delay) / TRAVEL);
  const x = digit.fromX + (digit.x - digit.fromX) * arrived;
  const y = digit.fromY + (digit.y - digit.fromY) * arrived;

  // Brighter on the way in, then it settles back into the backdrop.
  let opacity = (0.75 - (0.75 - REST) * arrived ** 6) * clamp((time - digit.delay * 0.5) / 0.4);

  const passes = Math.floor((time - LIGHT_FIRST) / LIGHT_EVERY);
  const sinceLight = time - LIGHT_FIRST - passes * LIGHT_EVERY;
  let turns = Math.max(0, passes);
  if (passes >= 0 && sinceLight <= LIGHT_SECONDS) {
    // Leaning, like a torch held to one side. It starts and ends off the mark.
    const across = (digit.x - emblem.x + (digit.y - emblem.y) * 0.3) / emblem.width;
    const beam = -0.2 + 1.6 * (sinceLight / LIGHT_SECONDS);
    opacity += (1 - REST) * Math.max(0, 1 - Math.abs(across - beam) / 0.14) ** 2;
    if (across < beam) turns += 1;
  }

  // Each pass of the light rereads the mark: about half the digits flip.
  const value = Math.floor(digit.seed * 1_000 + turns * (1 + digit.seed)) % 2;
  return { x, y, opacity: opacity * (0.35 + 0.65 * digit.strength), value };
}

/** The same digit `elapsed` seconds after signing in, on its way to the form. */
export function digitLeaving(
  digit: Digit,
  from: { x: number; y: number; opacity: number; value: number },
  elapsed: number,
  target: { x: number; y: number },
) {
  const start = digit.seed * 0.3;
  const done = clamp((elapsed / LEAVE_SECONDS - start) / (1 - start)) ** 2.4;
  return {
    x: from.x + (target.x - from.x) * done,
    y: from.y + (target.y - from.y) * done * 0.8,
    opacity: Math.min(1, from.opacity + 0.5 * done) * (1 - done ** 3),
    value: from.value,
  };
}

/** From the dot to the end of the word: 12px monospace, so counting is enough. */
const wordWidth = (label: string) => 10 + label.length * 7.25;

const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;

/** Whether `box` would sit on the emblem — or between the wings of a small one. */
function coversEmblem(emblem: Box, box: Box): boolean {
  if (emblem.width < 600) return overlaps(emblem, box);
  const columns = EMBLEM_GRID[0]?.length ?? 1;
  const toColumn = (x: number) => Math.floor(((x - emblem.x) / emblem.width) * columns);
  const toRow = (y: number) => Math.floor(((y - emblem.y) / emblem.height) * EMBLEM_GRID.length);
  const first = Math.max(0, toColumn(box.x));
  const last = Math.max(0, toColumn(box.x + box.width) + 1);
  for (let row = Math.max(0, toRow(box.y)); row <= toRow(box.y + box.height); row += 1) {
    if (/[1-9]/.test(EMBLEM_GRID[row]?.slice(first, last) ?? '')) return true;
  }
  return false;
}

/** Scatters indicators over whatever the emblem and the form leave free. */
export function layoutIndicators(
  width: number,
  height: number,
  emblem: Box,
  form: Box,
  random: () => number,
): Indicator[] {
  const columns = Math.max(2, Math.floor(width / 135));
  const rows = Math.max(4, Math.floor(height / 74));
  const keepClear = {
    x: form.x - 28,
    y: form.y - 28,
    width: form.width + 56,
    height: form.height + 56,
  };

  const indicators: Indicator[] = [];
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const indicator = {
        id: `${row}-${column}`,
        x: ((column + 0.5 + (random() - 0.5) * 0.6) * width) / columns,
        y: ((row + 0.5 + (random() - 0.5) * 0.6) * height) / rows,
        label: KINDS[Math.floor(random() * KINDS.length)] ?? 'host',
        layer: Math.floor(random() * LAYERS),
      };
      // The dot and the word on either side of it, with room to drift.
      const box = { x: indicator.x - 14, y: indicator.y - 16, width: 112, height: 32 };
      if (box.x < 0 || box.x + box.width > width || box.y < 0 || box.y + box.height > height) {
        continue;
      }
      if (!overlaps(box, keepClear) && !coversEmblem(emblem, box)) indicators.push(indicator);
    }
  }
  return indicators;
}

export interface Group {
  hub: Indicator;
  /** The middle of the case that covers the hub's word: where the lines meet. */
  centre: { x: number; y: number };
  /** `from` is the end of the word facing the hub, where its line starts. */
  members: { indicator: Indicator; from: { x: number; y: number } }[];
}

/** One indicator and its nearest neighbours, or nothing where they are sparse. */
export function pickGroup(
  indicators: Indicator[],
  layout: Pick<SceneLayout, 'form'>,
  seed: number,
): Group | null {
  // Lines run between them, so none may have to cross the form.
  const formEnds = layout.form.x + layout.form.width + 20;
  const beside = indicators.filter((indicator) => indicator.x > formEnds);
  const random = randomFrom(seed);

  // A hub on the edge of a gap has too few neighbours; a few tries find another.
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const hub = beside[Math.floor(random() * beside.length)];
    if (!hub) return null;
    const distance = (other: Indicator) => Math.hypot(other.x - hub.x, other.y - hub.y);
    const centre = { x: hub.x + CASE_CENTRE, y: hub.y };
    const members: Group['members'] = [];
    const angles: number[] = [];

    for (const indicator of beside
      .filter((other) => other !== hub && distance(other) > 70 && distance(other) < 380)
      .sort((a, b) => distance(a) - distance(b))) {
      const wordEnds = indicator.x + wordWidth(indicator.label);
      // Straight above or below its own word, a line would strike it through.
      if (centre.x >= indicator.x && centre.x < wordEnds + 24) continue;
      const from = { x: centre.x < indicator.x ? indicator.x : wordEnds + 6, y: indicator.y };
      // Two lines in nearly the same direction would run through each other's words.
      const angle = Math.atan2(from.y - centre.y, from.x - centre.x);
      const apart = (other: number) =>
        Math.abs(Math.atan2(Math.sin(angle - other), Math.cos(angle - other)));
      if (angles.some((other) => apart(other) < 0.4)) continue;
      angles.push(angle);
      members.push({ indicator, from });
      if (members.length === 5) break;
    }
    if (members.length >= 3) return { hub, centre, members };
  }
  return null;
}
