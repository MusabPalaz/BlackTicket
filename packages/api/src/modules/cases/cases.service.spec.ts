import { ConflictException, ForbiddenException } from '@nestjs/common';
import type { User } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import { CasesService, type ActorContext } from './cases.service';

const actor = (id: string): ActorContext => ({
  user: { id, username: id, role: 'ANALYST' } as User,
  ip: null,
  userAgent: null,
});

/** One unassigned case, with conditional writes as the database does them. */
function harness() {
  const now = new Date();
  const row = {
    id: 'case-1',
    number: 7,
    status: 'NEW',
    assigneeId: null as string | null,
    firstResponseAt: null as Date | null,
    occurredAt: now,
    createdAt: now,
    updatedAt: now,
    mitre: [],
    _count: { tasks: 0, observables: 0 },
  };
  const read = async () => ({
    ...row,
    assignee: row.assigneeId ? { id: row.assigneeId, username: row.assigneeId } : null,
  });
  const prisma = {
    case: {
      findFirst: read,
      updateMany: async ({ where, data }: { where: Partial<typeof row>; data: Partial<typeof row> }) => {
        if (where.assigneeId !== row.assigneeId || where.status !== row.status) return { count: 0 };
        Object.assign(row, data);
        return { count: 1 };
      },
    },
    user: { findFirst: async () => ({ role: 'ANALYST' }) },
  };
  const audit = { record: vi.fn(async () => undefined) };
  const service = new CasesService(
    prisma as never,
    audit as never,
    {} as never,
    {} as never,
    { createMany: vi.fn() } as never,
    {} as never,
  );
  return { service, row, audit };
}

describe('assigning a case', () => {
  it('gives a free case to exactly one of two analysts who take it together', async () => {
    const { service, row, audit } = harness();
    const results = await Promise.allSettled(
      ['ana', 'bora'].map((id) => service.assign('case-1', { userId: id }, actor(id))),
    );

    const won = results.filter((result) => result.status === 'fulfilled');
    const lost = results.filter((result) => result.status === 'rejected');
    expect(won).toHaveLength(1);
    expect(lost.map((result) => result.reason)).toEqual([expect.any(ConflictException)]);
    expect(won[0]?.value.assignee?.id).toBe(row.assigneeId);
    expect(audit.record).toHaveBeenCalledTimes(1);
  });

  it('still tells a latecomer whose case it is', async () => {
    const { service } = harness();
    await service.assign('case-1', { userId: 'ana' }, actor('ana'));
    await expect(service.assign('case-1', { userId: 'bora' }, actor('bora'))).rejects.toThrow(
      ForbiddenException,
    );
  });
});
