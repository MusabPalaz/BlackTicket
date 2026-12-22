import { Prisma } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { databaseRefusal } from './database-error';

const failure = (code: string, originalCode?: string) =>
  new Prisma.PrismaClientKnownRequestError('constraint "case_categoryId_fkey" on table "case"', {
    code,
    clientVersion: 'test',
    meta: originalCode ? { driverAdapterError: { cause: { originalCode } } } : {},
  });

describe('databaseRefusal', () => {
  it.each([
    ['P2002', '23505', 409],
    ['P2003', '23503', 400],
    ['P2007', '22P02', 400],
    ['P2020', '22003', 400],
    ['P2039', '22021', 400],
    ['P2039', '22P05', 400],
    ['P2025', undefined, 404],
  ])('answers %s (%s) with %i', (code, sqlState, status) => {
    const refusal = databaseRefusal(failure(code, sqlState));
    expect(refusal?.status).toBe(status);
    expect(refusal?.message).not.toContain('case');
  });

  it('leaves faults of our own as faults', () => {
    expect(databaseRefusal(failure('P1001'))).toBeNull();
    expect(databaseRefusal(failure('P2010', '42601'))).toBeNull();
    expect(databaseRefusal(new Error('boom'))).toBeNull();
    expect(databaseRefusal(null)).toBeNull();
  });
});
