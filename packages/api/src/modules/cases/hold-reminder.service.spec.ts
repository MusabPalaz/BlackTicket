import { describe, expect, it, vi } from 'vitest';
import { HoldReminderService } from './hold-reminder.service';

function harness(assigneeId: string | null, claimable = true) {
  const createMany = vi.fn(async (_userIds: string[], _input: unknown) => 1);
  const service = new HoldReminderService(
    {
      case: {
        findMany: async () => [
          {
            id: 'case-1',
            number: 7,
            title: 'Waiting for logs',
            severity: 'HIGH',
            tlp: 'AMBER',
            createdAt: new Date(),
            holdUntil: new Date(),
            assigneeId,
            reporterId: 'reporter',
          },
        ],
        updateMany: async () => ({ count: claimable ? 1 : 0 }),
      },
      user: { findMany: async () => [{ id: 'lead' }] },
    } as never,
    { createMany } as never,
    { post: async () => undefined } as never,
  );
  return { service, createMany };
}

describe('hold reminders', () => {
  it('goes to the assignee', async () => {
    const { service, createMany } = harness('ana');
    expect(await service.sweep()).toBe(1);
    expect(createMany.mock.calls[0]![0]).toEqual(['ana']);
  });

  it('goes to the reporter and the leads when nobody has the case', async () => {
    const { service, createMany } = harness(null);
    await service.sweep();
    expect(createMany.mock.calls[0]![0]).toEqual(['reporter', 'lead']);
  });

  it('stays silent when another pass claimed it or the date moved', async () => {
    const { service, createMany } = harness('ana', false);
    expect(await service.sweep()).toBe(0);
    expect(createMany).not.toHaveBeenCalled();
  });
});
