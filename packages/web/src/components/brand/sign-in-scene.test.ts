import { describe, expect, it } from 'vitest';
import { EMBLEM_GRID } from './emblem-grid';
import {
  ASSEMBLED_AT,
  LEAVE_SECONDS,
  digitAt,
  digitLeaving,
  emblemAtRest,
  fitEmblem,
  layoutDigits,
  layoutIndicators,
  pickGroup,
  randomFrom,
  type Box,
} from './sign-in-scene';

const form: Box = { x: 130, y: 250, width: 340, height: 400 };
const emblem = fitEmblem({ x: 490, y: 160, width: 1_208, height: 580 });
const { digits } = layoutDigits(emblem, 1_440, 900, randomFrom(1));

describe('the sign-in backdrop', () => {
  it('ships a rectangular grid with an emblem in it', () => {
    expect(new Set(EMBLEM_GRID.map((row) => row.length)).size).toBe(1);
    expect(digits.length).toBeGreaterThan(2_000);
  });

  it('has every digit in its place once the emblem is assembled, however slow the screen', () => {
    for (const digit of digits) {
      const { x, y, opacity } = digitAt(digit, ASSEMBLED_AT, emblem);
      expect(x).toBeCloseTo(digit.x);
      expect(y).toBeCloseTo(digit.y);
      expect(opacity).toBeLessThan(0.5);
    }
    expect(emblemAtRest(ASSEMBLED_AT / 2)).toBe(false);
    expect(emblemAtRest(ASSEMBLED_AT + 0.1)).toBe(true);
  });

  it('is empty by the time the app takes over', () => {
    for (const digit of digits) {
      const now = digitAt(digit, 5, emblem);
      const gone = digitLeaving(digit, now, LEAVE_SECONDS, { x: 300, y: 450 });
      expect(gone.opacity).toBeCloseTo(0);
    }
  });

  it.each([
    ['a desktop', 1_440, 900, emblem, form],
    [
      'a phone',
      375,
      812,
      fitEmblem({ x: 24, y: 40, width: 327, height: 156 }),
      { x: 24, y: 220, width: 327, height: 420 },
    ],
  ])('keeps indicators off the form on %s', (_name, width, height, mark, clear) => {
    for (const { x, y } of layoutIndicators(width, height, mark, clear, randomFrom(2))) {
      const inside =
        x + 98 > clear.x &&
        x < clear.x + clear.width &&
        y > clear.y &&
        y < clear.y + clear.height;
      expect(inside).toBe(false);
    }
  });

  it('never draws a line across the form', () => {
    const indicators = layoutIndicators(1_440, 900, emblem, form, randomFrom(3));
    const random = randomFrom(4);
    let found = 0;
    for (let round = 0; round < 50; round += 1) {
      const group = pickGroup(indicators, form, random);
      if (!group) continue;
      found += 1;
      for (const { x } of [group.hub, ...group.members]) {
        expect(x).toBeGreaterThan(form.x + form.width);
      }
    }
    expect(found).toBeGreaterThan(10);
  });
});
