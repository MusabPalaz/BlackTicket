import { MailTemplate, Tlp } from '@black-ticket/shared';
import { describe, expect, it, vi } from 'vitest';
import { NotificationsService } from './notifications.service';

function harness() {
  const create = vi.fn(async (_args: { data: { body: string } }) => ({}));
  const enqueue = vi.fn(async (_input: { title: string; body?: string }) => true);
  const service = new NotificationsService(
    {
      notification: { create },
      user: {
        findUnique: async () => ({
          email: 'a@example.com',
          fullName: 'A',
          status: 'ACTIVE',
          deletedAt: null,
        }),
      },
    } as never,
    { enqueue } as never,
  );
  const send = (tlp: Tlp) =>
    service.createMany(['user-1'], {
      type: 'CASE_ASSIGNED',
      title: 'BT-2026-000007 was assigned to you',
      body: 'HIGH · Insider copying payroll data',
      email: MailTemplate.CASE_ASSIGNED,
      tlp,
    });
  return { create, enqueue, send };
}

describe('what an e-mail says about a case', () => {
  it('names the case but not its details when it is TLP:RED', async () => {
    const { create, enqueue, send } = harness();
    await send(Tlp.RED);

    const mail = enqueue.mock.calls[0]![0];
    expect(mail.title).toContain('BT-2026-000007');
    expect(mail.body).not.toMatch(/HIGH|payroll/);
    // Inside the application nothing is held back.
    expect(create.mock.calls[0]![0].data.body).toContain('payroll');
  });

  it('includes them otherwise', async () => {
    const { enqueue, send } = harness();
    await send(Tlp.AMBER);
    expect(enqueue.mock.calls[0]![0].body).toBe('HIGH · Insider copying payroll data');
  });
});
