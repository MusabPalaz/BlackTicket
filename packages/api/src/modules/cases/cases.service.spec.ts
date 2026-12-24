import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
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
    reporterId: 'ana',
    firstResponseAt: null as Date | null,
    holdReason: null as string | null,
    holdUntil: null as Date | null,
    holdReminderSentAt: null as Date | null,
    occurredAt: now,
    createdAt: now,
    updatedAt: now,
    mitre: [],
    _count: { tasks: 0, observables: 0, notes: 0 },
  };
  const read = async () => ({
    ...row,
    assignee: row.assigneeId ? { id: row.assigneeId, username: row.assigneeId } : null,
  });
  const prisma = {
    case: {
      findFirst: read,
      update: async ({ data }: { data: Partial<typeof row> }) => {
        Object.assign(row, data);
        return read();
      },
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

describe('putting a case on hold', () => {
  const tomorrow = () => new Date(Date.now() + 86_400_000).toISOString();

  it('needs a reason, and a reminder that has not passed yet', async () => {
    const { service, row } = harness();
    for (const dto of [
      {},
      { holdReason: '   ' },
      { holdReason: 'Logs', holdUntil: new Date(Date.now() - 1_000).toISOString() },
    ]) {
      await expect(
        service.changeStatus('case-1', { status: 'PENDING', ...dto }, actor('ana')),
      ).rejects.toThrow(BadRequestException);
    }
    expect(row.status).toBe('NEW');
  });

  it('keeps the reason while it waits and drops it when work resumes', async () => {
    const { service } = harness();
    const held = await service.changeStatus(
      'case-1',
      { status: 'PENDING', holdReason: ' Firewall logs ', holdUntil: tomorrow() },
      actor('ana'),
    );
    expect(held).toMatchObject({ status: 'PENDING', holdReason: 'Firewall logs' });

    const resumed = await service.changeStatus('case-1', { status: 'IN_PROGRESS' }, actor('ana'));
    expect(resumed).toMatchObject({ holdReason: null, holdUntil: null });
  });

  it('reminds again after the date is moved', async () => {
    const { service, row } = harness();
    const hold = { status: 'PENDING', holdReason: 'Logs', holdUntil: tomorrow() } as const;
    await service.changeStatus('case-1', hold, actor('ana'));
    row.holdReminderSentAt = new Date();
    await service.changeStatus('case-1', hold, actor('ana'));
    expect(row.holdReminderSentAt).toBeNull();
  });
});
