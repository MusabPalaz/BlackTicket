import { looseEvidence } from './attack-examples';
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

/** Seconds one example takes to appear, be read and fade. `scene-hold` in index.css is as long. */
export const ROUND_SECONDS = 8;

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

/** One character of 12px monospace, near enough to lay words out by counting. */
const CHARACTER = 7.25;

export const overlaps = (a: Box, b: Box) =>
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

/** The dot and its word, with room to drift. */
export const indicatorBox = ({ x, y, label }: Pick<Indicator, 'x' | 'y' | 'label'>): Box => ({
  x: x - 14,
  y: y - 18,
  width: 38 + label.length * CHARACTER,
  height: 36,
});

/** Scatters indicators over whatever the emblem and the form leave free. */
export function layoutIndicators(
  width: number,
  height: number,
  emblem: Box,
  form: Box,
  random: () => number,
): Indicator[] {
  const columns = Math.max(2, Math.floor(width / 185));
  const rows = Math.max(4, Math.floor(height / 74));
  const keepClear = {
    x: form.x - 28,
    y: form.y - 28,
    width: form.width + 56,
    height: form.height + 56,
  };

  const words = looseEvidence(random);
  const indicators: Indicator[] = [];
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const indicator = {
        id: `${row}-${column}`,
        x: ((column + 0.5 + (random() - 0.5) * 0.6) * width) / columns,
        y: ((row + 0.5 + (random() - 0.5) * 0.6) * height) / rows,
        label: words[(row * columns + column) % words.length] ?? '',
        layer: Math.floor(random() * LAYERS),
      };
      const box = indicatorBox(indicator);
      if (box.x < 0 || box.x + box.width > width || box.y < 0 || box.y + box.height > height) {
        continue;
      }
      if (overlaps(box, keepClear) || coversEmblem(emblem, box)) continue;
      // Long words reach into the next column.
      if (indicators.some((other) => overlaps(box, indicatorBox(other)))) continue;
      indicators.push(indicator);
    }
  }
  return indicators;
}

/** Seconds into the round when decoding starts, and how long it runs. */
export const DECODE_AFTER = 1.8;
export const DECODE_SECONDS = 1.8;
/** Characters on a line of encoded text before it wraps. */
export const ENCODED_COLUMNS = 62;

/** A piece of evidence and its line to the case. */
export interface Evidence {
  text: string;
  /** The word's box. */
  box: Box;
  /** Where its line starts, on the side facing the case. */
  from: { x: number; y: number };
}

export interface Stage {
  /** Everything drawn, for clearing the loose words out from under it. */
  bounds: Box;
  centre: { x: number; y: number };
  evidence: Evidence[];
}

const LINE = 18;
/** Room for the slow drift of the layer everything is drawn in. */
const DRIFT = 12;

const around = (boxes: Box[]): Box => {
  const x = Math.min(...boxes.map((box) => box.x));
  const y = Math.min(...boxes.map((box) => box.y));
  return {
    x,
    y,
    width: Math.max(...boxes.map((box) => box.x + box.width)) - x,
    height: Math.max(...boxes.map((box) => box.y + box.height)) - y,
  };
};

const grow = (box: Box, by: number): Box => ({
  x: box.x - by,
  y: box.y - by,
  width: box.width + 2 * by,
  height: box.height + 2 * by,
});

/** A random centre at which everything stays on the page, off the form and off the emblem. */
function findRoom(
  layout: SceneLayout,
  random: () => number,
  boxesAt: (x: number, y: number) => Box[],
): { x: number; y: number } | null {
  const { width, height, form, emblem } = layout;
  const page: Box = { x: 0, y: 0, width, height };
  const room: { x: number; y: number }[] = [];
  for (let y = 30; y < height; y += 16) {
    for (let x = 40; x < width; x += 48) {
      const boxes = boxesAt(x, y);
      const all = grow(around(boxes), DRIFT);
      if (all.x < page.x || all.y < page.y) continue;
      if (all.x + all.width > width || all.y + all.height > height) continue;
      // The whole of it, not word by word: its lines must not cross the form either.
      if (overlaps(all, grow(form, 16))) continue;
      if (boxes.some((box) => coversEmblem(emblem, grow(box, 6)))) continue;
      room.push({ x, y });
    }
  }
  return room[Math.floor(random() * room.length)] ?? null;
}

/** Evidence fanned out on both sides of the case, as wide as the page has room for. */
export function stageCase(
  layout: SceneLayout,
  title: string,
  evidence: string[],
  random: () => number,
): Stage | null {
  const rows = [Math.ceil(evidence.length / 2), Math.floor(evidence.length / 2)];
  const caseWidth = title.length * CHARACTER + 40;

  for (const { reach, gap } of [
    { reach: 90, gap: 40 },
    { reach: 60, gap: 30 },
    { reach: 36, gap: 24 },
  ]) {
    const place = (x: number, y: number): Evidence[] =>
      evidence.map((text, index) => {
        const side = index % 2 === 0 ? -1 : 1;
        const row = Math.floor(index / 2);
        const width = text.length * CHARACTER;
        const from = {
          x: x + side * (caseWidth / 2 + reach + (row % 2) * 24),
          y: y + (row - (rows[index % 2]! - 1) / 2) * gap,
        };
        const left = side < 0 ? from.x - 8 - width : from.x + 8;
        return { text, from, box: { x: left, y: from.y - LINE / 2, width, height: LINE } };
      });
    const middle = (x: number, y: number): Box => ({
      x: x - caseWidth / 2,
      y: y - 14,
      width: caseWidth,
      height: 28,
    });

    const centre = findRoom(layout, random, (x, y) => [
      middle(x, y),
      ...place(x, y).map(({ box }) => box),
    ]);
    if (centre) {
      const placed = place(centre.x, centre.y);
      const boxes = [middle(centre.x, centre.y), ...placed.map(({ box }) => box)];
      return { centre, evidence: placed, bounds: around(boxes) };
    }
  }
  return null;
}

/** Room for a title and the encoded text under it; `centre` is their middle. */
export function stageEncoded(
  layout: SceneLayout,
  encoded: string,
  random: () => number,
): Stage | null {
  const width = Math.min(encoded.length, ENCODED_COLUMNS) * CHARACTER + 4;
  const height = LINE * (1 + Math.ceil(encoded.length / ENCODED_COLUMNS)) + 6;
  const box = (x: number, y: number): Box => ({
    x: x - width / 2,
    y: y - height / 2,
    width,
    height,
  });
  const centre = findRoom(layout, random, (x, y) => [box(x, y)]);
  return centre && { centre, evidence: [], bounds: box(centre.x, centre.y) };
}

const NOISE = '01abcdef=+/ABCDEF';

/** The text part way from encoded to plain: read from the left, a few characters in flux. */
export function decoding(
  encoded: string,
  plain: string,
  progress: number,
  random: () => number,
): string {
  const at = clamp(progress);
  if (at === 1) return plain;
  const eased = at * at * (3 - 2 * at);
  const length = Math.round(encoded.length + (plain.length - encoded.length) * eased);
  const read = Math.round(plain.length * eased);
  const inFlux = at === 0 ? 0 : 7;
  let text = plain.slice(0, read);
  for (let index = read; index < length; index += 1) {
    text +=
      index < read + inFlux ? NOISE[Math.floor(random() * NOISE.length)] : (encoded[index] ?? '');
  }
  return text;
}
