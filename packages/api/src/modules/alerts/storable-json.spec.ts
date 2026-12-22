import { describe, expect, it } from 'vitest';
import { toStorableJson } from './storable-json';

const nested = (levels: number) => {
  let value: unknown = 'bottom';
  for (let level = 0; level < levels; level += 1) value = { a: value };
  return value;
};

describe('toStorableJson', () => {
  it('replaces NUL wherever it hides, keys included', () => {
    expect(toStorableJson({ title: 'a\0b', raw: { 'k\0': ['x\0', { deep: '\0' }] } })).toEqual({
      title: 'a\uFFFDb',
      raw: { 'k\uFFFD': ['x\uFFFD', { deep: '\uFFFD' }] },
    });
  });

  it('replaces half a surrogate pair and keeps a whole one', () => {
    expect(toStorableJson(['\ud800', 'x\udc00y', 'ok 🎯'])).toEqual(['\uFFFD', 'x\uFFFDy', 'ok 🎯']);
  });

  it('leaves everything PostgreSQL can store alone', () => {
    const value = { n: 1.5, t: true, z: null, s: 'tab\t newline\n ünï', e: {}, l: [] };
    expect(toStorableJson(value)).toEqual(value);
  });

  it('cuts nesting too deep to process, and nothing shallower', () => {
    expect(toStorableJson(nested(100))).toEqual(nested(100));
    const cut = JSON.stringify(toStorableJson(nested(200_000)));
    expect(cut).toContain('[removed: nested too deeply]');
    expect(cut).not.toContain('bottom');
  });

  it('keeps a "__proto__" key as data', () => {
    const cleaned = toStorableJson(JSON.parse('{"__proto__":{"admin":true}}')) as object;
    expect(Object.getPrototypeOf(cleaned)).toBe(Object.prototype);
    expect(JSON.stringify(cleaned)).toBe('{"__proto__":{"admin":true}}');
  });
});
