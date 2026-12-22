import { describe, expect, it } from 'vitest';
import { caseNumberFromSearch } from './case-search';

describe('caseNumberFromSearch', () => {
  it('reads a reference and a bare number', () => {
    expect(caseNumberFromSearch('BT-2026-000007')).toBe(7);
    expect(caseNumberFromSearch(' bt-2026-000123 ')).toBe(123);
    expect(caseNumberFromSearch('42')).toBe(42);
    expect(caseNumberFromSearch('#42')).toBe(42);
  });

  it('leaves digits inside other text alone', () => {
    for (const term of ['185.220.101.4', '2026-12-22', 'host-17', 'CVE-2026-1234', '', '0']) {
      expect(caseNumberFromSearch(term), term).toBeNull();
    }
  });

  it('never asks the 32-bit column for more than it can hold', () => {
    expect(caseNumberFromSearch('2147483647')).toBe(2_147_483_647);
    expect(caseNumberFromSearch('2147483648')).toBeNull();
    expect(caseNumberFromSearch('99999999999999')).toBeNull();
  });
});
