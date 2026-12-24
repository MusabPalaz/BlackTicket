import { describe, expect, it } from 'vitest';
import { CASE_EXAMPLES, ENCODED_EXAMPLES, programme } from './attack-examples';
import { EMBLEM_GRID } from './emblem-grid';
import {
  ASSEMBLED_AT,
  LEAVE_SECONDS,
  decoding,
  digitAt,
  digitLeaving,
  fitEmblem,
  indicatorBox,
  layoutDigits,
  layoutIndicators,
  overlaps,
  randomFrom,
  restsFor,
  stageCase,
  stageEncoded,
  type Box,
  type SceneLayout,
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
    expect(restsFor(ASSEMBLED_AT / 2)).toBe(0);
    expect(restsFor(ASSEMBLED_AT + 0.1)).toBeGreaterThan(0);
  });

  it('is empty by the time the app takes over', () => {
    for (const digit of digits) {
      const now = digitAt(digit, 5, emblem);
      const gone = digitLeaving(digit, now, LEAVE_SECONDS, { x: 300, y: 450 });
      expect(gone.opacity).toBeCloseTo(0);
    }
  });

  const layoutOf = (width: number, height: number, mark: Box, clear: Box): SceneLayout => ({
    width,
    height,
    emblem: mark,
    form: clear,
    seed: 2,
    indicators: layoutIndicators(width, height, mark, clear, randomFrom(2)),
  });
  const desktop = layoutOf(1_440, 900, emblem, form);
  const phone = layoutOf(375, 812, fitEmblem({ x: 24, y: 40, width: 327, height: 156 }), {
    x: 24,
    y: 220,
    width: 327,
    height: 420,
  });

  it.each([
    ['a desktop', desktop],
    ['a phone', phone],
  ])('keeps loose words off the form and off each other on %s', (_name, layout) => {
    expect(layout.indicators.length).toBeGreaterThan(0);
    for (const indicator of layout.indicators) {
      expect(overlaps(indicatorBox(indicator), layout.form)).toBe(false);
      const others = layout.indicators.filter((other) => other !== indicator);
      expect(others.some((other) => overlaps(indicatorBox(indicator), indicatorBox(other)))).toBe(
        false,
      );
    }
  });

  it('finds room for every example on a desktop, never over the form', () => {
    const roundOf = programme(randomFrom(5));
    for (let round = 0; round < 90; round += 1) {
      const { kind, example } = roundOf(round);
      const stage =
        kind === 'case'
          ? stageCase(
              desktop,
              `${example.name}  ${example.technique}`,
              example.evidence,
              randomFrom(round),
            )
          : stageEncoded(desktop, example.encoded, randomFrom(round));
      expect(stage, example.name).not.toBeNull();
      expect(overlaps(stage!.bounds, form)).toBe(false);
    }
  });

  it('shows no example where there is no room for one', () => {
    const [example] = CASE_EXAMPLES;
    const evidence = example!.evidence.slice(0, 5);
    expect(stageCase(phone, example!.name, evidence, randomFrom(1))).toBeNull();
  });

  it('repeats nothing until everything was shown, and then with other evidence', () => {
    const roundOf = programme(randomFrom(6));
    const cases = Array.from({ length: 60 }, (_, round) => roundOf(round)).filter(
      ({ kind }) => kind === 'case',
    );
    const first = cases.slice(0, CASE_EXAMPLES.length).map(({ example }) => example.name);
    expect(new Set(first).size).toBe(CASE_EXAMPLES.length);
    expect(cases[CASE_EXAMPLES.length]!.example.name).toBe(first[0]);
    expect(cases[CASE_EXAMPLES.length]!.example).not.toEqual(cases[0]!.example);
  });

  it('starts somewhere else on another visit', () => {
    const openings = [1, 2, 3, 4, 5, 6].map((seed) => programme(randomFrom(seed))(0).example.name);
    expect(new Set(openings).size).toBeGreaterThan(2);
  });

  it('decodes from exactly what is encoded to exactly what it says', () => {
    for (const { encoded, plain } of ENCODED_EXAMPLES) {
      expect(decoding(encoded, plain, 0, Math.random)).toBe(encoded);
      expect(decoding(encoded, plain, 1, Math.random)).toBe(plain);
    }
    const [command] = ENCODED_EXAMPLES;
    const bytes = atob(command!.encoded.replace('powershell -enc ', ''));
    expect(`powershell ${bytes.replaceAll('\0', '')}`).toBe(command!.plain);
  });

  it('shows no address that could be opened', () => {
    const shown = JSON.stringify([CASE_EXAMPLES, ENCODED_EXAMPLES]);
    expect(shown).not.toMatch(/https?:/);
    expect(shown).not.toMatch(/evil\.com/);
  });
});
