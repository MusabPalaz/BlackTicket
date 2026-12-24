import { ObservableType } from '@black-ticket/shared';
import { describe, expect, it, vi } from 'vitest';
import { ObservablesService } from './observables.service';

const caseRow = (number: number, status: string, closed?: { resolution: string; at: string }) => ({
  case: {
    id: `case-${number}`,
    number,
    title: `Case ${number}`,
    status,
    severity: 'HIGH',
    resolution: closed?.resolution ?? null,
    summary: null,
    closedAt: closed ? new Date(closed.at) : null,
    createdAt: new Date('2026-12-01'),
    assignee: null,
  },
});

const ip = (value: string) => ({ type: ObservableType.IP, value });

function harness(
  rows: { value: string; noisy?: boolean; cases: ReturnType<typeof caseRow>[] }[],
  whitelisted: string[] = [],
) {
  const findMany = vi.fn(async () =>
    rows.map((row) => ({
      type: 'IP',
      normalizedValue: row.value,
      sightingCount: row.cases.length,
      isNoisy: row.noisy ?? false,
      cases: row.cases,
    })),
  );
  const correlation = {
    getWhitelist: async () => [],
    isExcluded: (entry: { normalized: string }) => whitelisted.includes(entry.normalized),
  };
  const service = new ObservablesService(
    { observable: { findMany } } as never,
    {} as never,
    correlation as never,
  );
  return { service, findMany };
}

describe('what is known about a page of alerts', () => {
  it('answers each one for its own indicators, from one query', async () => {
    const { service, findMany } = harness([
      { value: '198.51.100.7', cases: [caseRow(1, 'IN_PROGRESS')] },
      { value: '203.0.113.9', cases: [caseRow(2, 'CLOSED', { resolution: 'BENIGN', at: '2026-12-02' })] },
    ]);
    const [open, closed, none] = await service.radarForEach([
      [ip('198.51.100[.]7')],
      [ip('203.0.113.9')],
      [],
    ]);

    expect(findMany).toHaveBeenCalledTimes(1);
    expect(open!.openCases.map((entry) => entry.caseId)).toEqual(['case-1']);
    expect(open!.openCases[0]!.shared).toEqual(['198.51.100.7']);
    expect(closed!.openCases).toEqual([]);
    expect(closed!.indicators[0]!.lastVerdict?.resolution).toBe('BENIGN');
    expect(none).toEqual({ indicators: [], openCases: [] });
  });

  it('does not point to a case over an indicator that would not link it', async () => {
    const { service } = harness(
      [
        { value: '10.0.0.1', cases: [caseRow(1, 'NEW')] },
        { value: '10.0.0.2', noisy: true, cases: [caseRow(1, 'NEW')] },
      ],
      ['10.0.0.1'],
    );
    const [result] = await service.radarForEach([[ip('10.0.0.1'), ip('10.0.0.2')]]);
    expect(result!.openCases).toEqual([]);
  });

  it('puts the case that shares the most first', async () => {
    const { service } = harness([
      { value: '198.51.100.1', cases: [caseRow(1, 'NEW'), caseRow(2, 'NEW')] },
      { value: '198.51.100.2', cases: [caseRow(2, 'NEW')] },
    ]);
    const [result] = await service.radarForEach([[ip('198.51.100.1'), ip('198.51.100.2')]]);
    expect(result!.openCases.map((entry) => entry.caseId)).toEqual(['case-2', 'case-1']);
  });

  it('asks the database nothing when there is nothing to look up', async () => {
    const { service, findMany } = harness([]);
    await service.radarForEach([[], []]);
    expect(findMany).not.toHaveBeenCalled();
  });
});
