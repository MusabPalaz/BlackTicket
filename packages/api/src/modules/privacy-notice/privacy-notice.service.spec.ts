import { describe, expect, it, vi } from 'vitest';
import { PrivacyNoticeService } from './privacy-notice.service';

const ACTOR = { id: 'admin', ip: null, userAgent: null };
const file = (text: string, filename = 'notice.md') => ({ filename, content: Buffer.from(text) });

function harness() {
  let stored: unknown;
  const rows = new Map<string, Record<string, unknown>>();
  const audit = vi.fn(async (_entry: { before: unknown; after: unknown }) => undefined);
  type Where = { where: { language: string } };
  const prisma = {
    privacyNotice: {
      count: async () => rows.size,
      findMany: async () => [...rows.values()],
      findUnique: async ({ where, select }: Where & { select?: object }) => {
        const row = rows.get(where.language);
        if (!row || !select) return row ?? null;
        return Object.fromEntries(Object.keys(select).map((key) => [key, row[key]]));
      },
      upsert: async ({ where, create }: Where & { create: Record<string, unknown> }) =>
        rows.set(where.language, create),
      delete: async ({ where }: Where) => rows.delete(where.language),
    },
  };
  const service = new PrivacyNoticeService(
    prisma as never,
    {
      get: async (_key: string, fallback: unknown) => stored ?? fallback,
      set: async (_key: string, value: unknown) => (stored = value),
    } as never,
    { record: audit } as never,
  );
  return { service, audit };
}

describe('the privacy notice', () => {
  it('shows nobody a file that has not been published', async () => {
    const { service } = harness();
    await service.upload('en', file('# Draft'), ACTOR);
    expect(await service.published()).toEqual({ items: [] });
    await expect(service.publishedFile('en')).rejects.toThrow('No privacy notice is published');
    expect((await service.file('en')).content.toString()).toBe('# Draft');

    await service.publish(true, ACTOR);
    expect((await service.published()).items).toMatchObject([{ language: 'en' }]);
    expect((await service.publishedFile('en')).content.toString()).toBe('# Draft');
    await expect(service.publishedFile('tr')).rejects.toThrow('in this language');
  });

  it('cannot be published without a file', async () => {
    await expect(harness().service.publish(true, ACTOR)).rejects.toThrow('Upload a file');
  });

  it('is withdrawn with its last file, so the next upload is a draft again', async () => {
    const { service } = harness();
    await service.upload('en', file('# One'), ACTOR);
    await service.upload('tr', file('# Bir'), ACTOR);
    await service.publish(true, ACTOR);

    expect((await service.remove('en', ACTOR)).enabled).toBe(true);
    expect((await service.remove('tr', ACTOR)).enabled).toBe(false);
    await service.upload('en', file('# Two'), ACTOR);
    expect(await service.published()).toEqual({ items: [] });
  });

  it('records which text it was, and not the text', async () => {
    const { service, audit } = harness();
    await service.upload('en', file('# One'), ACTOR);
    await service.upload('en', file('# Two'), ACTOR);
    const { before, after } = audit.mock.calls[1]![0] as Record<
      'before' | 'after',
      { sha256: string }
    >;
    expect(before.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(after.sha256).not.toBe(before.sha256);
    expect(after).not.toHaveProperty('content');
  });

  it('keeps the old file when the new one is refused', async () => {
    const { service, audit } = harness();
    await service.upload('en', file('# One'), ACTOR);
    await expect(service.upload('en', file('x', 'notice.exe'), ACTOR)).rejects.toThrow('Only PDF');
    expect((await service.file('en')).content.toString()).toBe('# One');
    expect(audit).toHaveBeenCalledTimes(1);
  });
});
