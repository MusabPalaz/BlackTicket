import { TeamsEvent, Tlp } from '@black-ticket/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TeamsService } from './teams.service';

const URL_ = 'https://prod-03.westeurope.logic.azure.com/workflows/x?sig=topsecret';
const ACTOR = { id: 'admin', ip: null, userAgent: null };

function harness() {
  let stored: unknown;
  const jobs: { id: string; payload: unknown; attempts: number; maxAttempts: number }[] = [];
  const audit = vi.fn(async (_entry: unknown) => undefined);
  const update = vi.fn(async (_args: { data: { status: string; lastError: string } }) => ({}));
  const prisma = {
    job: {
      create: async ({ data }: { data: { payload: unknown } }) =>
        jobs.push({ id: `job-${jobs.length}`, payload: data.payload, attempts: 1, maxAttempts: 5 }),
      delete: async ({ where }: { where: { id: string } }) =>
        jobs.splice(
          jobs.findIndex((job) => job.id === where.id),
          1,
        ),
      update,
      count: async () => 0,
      findFirst: async () => null,
    },
    $queryRaw: async () => [...jobs],
  };
  const service = new TeamsService(
    prisma as never,
    {
      get: async (_key: string, fallback: unknown) => stored ?? fallback,
      set: async (_key: string, value: unknown) => (stored = value),
    } as never,
    { record: audit } as never,
    { get: (key: string) => (key === 'WEB_BASE_URL' ? 'https://soc.example.com' : 'k'.repeat(64)) } as never,
  );
  const turnOn = (events: TeamsEvent[] = Object.values(TeamsEvent)) =>
    service.update({ enabled: true, webhookUrl: URL_, events }, ACTOR);
  return { service, jobs, audit, update, turnOn, stored: () => stored };
}

const opened = {
  title: 'BT-2026-000007 was opened',
  body: 'CRITICAL · [Reset your password](https://evil.example)',
  link: '/cases/7',
};

afterEach(() => vi.unstubAllGlobals());

describe('posting to a Teams channel', () => {
  it('queues nothing until it is turned on, or for an event nobody asked for', async () => {
    const { service, jobs, turnOn } = harness();
    await service.post(TeamsEvent.CASE_OPENED, opened);
    await turnOn([TeamsEvent.SLA_BREACH]);
    await service.post(TeamsEvent.CASE_OPENED, opened);
    expect(jobs).toHaveLength(0);
  });

  it('posts a card that shows a case title as plain text, then forgets it', async () => {
    const { service, jobs, turnOn } = harness();
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => new Response(null, { status: 202 }));
    vi.stubGlobal('fetch', fetch);
    await turnOn();
    await service.post(TeamsEvent.CASE_OPENED, opened);

    expect(await service.drain()).toBe(1);
    expect(jobs).toHaveLength(0);
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe(URL_);
    expect(init.redirect).toBe('error');
    const card = JSON.parse(init.body as string).attachments[0].content;
    expect(card.body.map((block: { type: string }) => block.type)).toEqual([
      'RichTextBlock',
      'RichTextBlock',
    ]);
    expect(card.actions[0].url).toBe('https://soc.example.com/cases/7');
  });

  it('keeps the details of a TLP:RED case out of the channel', async () => {
    const { service, jobs, turnOn } = harness();
    await turnOn();
    await service.post(TeamsEvent.CASE_OPENED, { ...opened, tlp: Tlp.RED });
    expect(JSON.stringify(jobs)).toContain('BT-2026-000007');
    expect(JSON.stringify(jobs)).not.toMatch(/CRITICAL|password/);
  });

  it('retries a refused message and says what to do about it', async () => {
    const { service, update, turnOn } = harness();
    vi.stubGlobal('fetch', async () => new Response(null, { status: 404 }));
    await turnOn();
    await service.post(TeamsEvent.CASE_OPENED, opened);
    expect(await service.drain()).toBe(0);
    expect(update.mock.calls[0]![0].data).toMatchObject({
      status: 'PENDING',
      lastError: expect.stringContaining('copy the address again'),
    });
  });

  it('never gives the address away: not to the screen, the audit trail or an error', async () => {
    const { service, audit, turnOn, stored } = harness();
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('fetch failed', { cause: new Error(`no route to ${URL_}`) });
    });
    const view = await turnOn();
    const probe = await service.test();
    for (const seen of [view, probe, audit.mock.calls, stored()]) {
      expect(JSON.stringify(seen)).not.toContain('topsecret');
    }
    expect(probe.ok).toBe(false);
  });

  it('accepts only an address Microsoft serves workflows from', async () => {
    const { service } = harness();
    await expect(
      service.update({ enabled: true, webhookUrl: 'https://10.0.0.5/hook', events: [] }, ACTOR),
    ).rejects.toThrow('not the address of a Teams workflow');
  });
});
