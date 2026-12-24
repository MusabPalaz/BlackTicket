import { BadRequestException } from '@nestjs/common';
import type { ApiKey, User } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import type { ActorContext } from '../cases/cases.service';
import { AlertsService } from './alerts.service';
import type { IngestAlertDto } from './dto/alert.dto';

const ACTOR: ActorContext = {
  user: { id: 'user-1', role: 'ANALYST' } as User,
  ip: null,
  userAgent: null,
};

interface Row {
  id: string;
  source: string;
  externalId: string;
  status: string;
  caseId: string | null;
  observables: unknown[];
  mitre: string[];
  occurredAt: Date;
}

const stored = (status = 'NEW'): Row => ({
  id: 'alert-1',
  source: 'siem',
  externalId: 'ext-1',
  status,
  caseId: null,
  observables: [],
  mitre: [],
  occurredAt: new Date(),
});

/** The alert table with one row at most, and its unique index. */
function harness(row: Row | null) {
  const table = { row };
  const prisma = {
    alert: {
      findUnique: async () => (table.row ? { ...table.row } : null),
      update: async ({ data }: { data: Partial<Row> }) => Object.assign(table.row!, data),
      updateMany: async (args: {
        where: { status: string | { not: string }; caseId?: null };
        data: Partial<Row>;
      }) => {
        const { status, caseId } = args.where;
        const current = table.row!;
        const matches =
          (typeof status === 'string' ? current.status === status : current.status !== status.not) &&
          (caseId === undefined || current.caseId === caseId);
        if (!matches) return { count: 0 };
        Object.assign(current, args.data);
        return { count: 1 };
      },
      createManyAndReturn: async ({ data }: { data: Partial<Row> }) => {
        if (table.row) return [];
        table.row = { ...stored(), ...data };
        return [{ ...table.row }];
      },
    },
    case: {
      update: async () => undefined,
      findFirst: async () => ({ id: 'case-9', number: 9, createdAt: new Date(), status: 'NEW' }),
    },
  };
  let opened = 0;
  const cases = {
    create: vi.fn(async () => ({ id: `case-${++opened}`, reference: `BT-${opened}` })),
    getById: async (id: string) => ({ id }),
  };
  const observables = { addToCase: vi.fn(async () => ({ added: [] })) };
  const service = new AlertsService(
    prisma as never,
    { record: async () => undefined } as never,
    cases as never,
    observables as never,
    {} as never,
    {} as never,
  );
  return { service, table, cases, observables };
}

describe('turning an alert into a case', () => {
  it('opens one case however many analysts import the alert at once', async () => {
    const { service, table, cases } = harness(stored());
    const results = await Promise.allSettled(
      [1, 2, 3].map(() => service.importToCase('alert-1', {}, ACTOR)),
    );

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(cases.create).toHaveBeenCalledTimes(1);
    expect(table.row).toMatchObject({ status: 'IMPORTED', caseId: 'case-1' });
  });

  it('lets an import and a merge of the same alert not both happen', async () => {
    const { service, cases, observables } = harness(stored());
    const results = await Promise.allSettled([
      service.importToCase('alert-1', {}, ACTOR),
      service.mergeIntoCase('alert-1', 'case-9', ACTOR),
    ]);

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(cases.create.mock.calls.length + observables.addToCase.mock.calls.length).toBeLessThan(3);
  });

  it.each(['NEW', 'IGNORED'])('puts a %s alert back when the case cannot be opened', async (status) => {
    const { service, table, cases } = harness(stored(status));
    cases.create.mockRejectedValueOnce(new BadRequestException('That account cannot take cases.'));

    await expect(service.importToCase('alert-1', {}, ACTOR)).rejects.toThrow('cannot take cases');
    expect(table.row).toMatchObject({ status, caseId: null });
    await expect(service.importToCase('alert-1', {}, ACTOR)).resolves.toBeDefined();
  });

  it('keeps the link to the case when adding indicators fails', async () => {
    const { service, table, observables } = harness(stored());
    observables.addToCase.mockRejectedValueOnce(new Error('connection lost'));

    await expect(service.importToCase('alert-1', {}, ACTOR)).rejects.toThrow('connection lost');
    expect(table.row).toMatchObject({ status: 'IMPORTED', caseId: 'case-1' });
  });
});

describe('ingesting an alert', () => {
  it('stores it once and calls every other copy a duplicate', async () => {
    const { service } = harness(null);
    const dto = { source: 'siem', externalId: 'ext-1', title: 'Beaconing' } as IngestAlertDto;
    const answers = await Promise.all(
      Array.from({ length: 6 }, () => service.ingest(dto, { id: 'key-1', name: 'SIEM' } as ApiKey)),
    );

    expect(answers.filter((answer) => !answer.duplicate)).toHaveLength(1);
    expect(new Set(answers.map((answer) => answer.id)).size).toBe(1);
  });
});
