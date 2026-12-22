import { HttpStatus } from '@nestjs/common';
import { Prisma } from '@prisma/client';

export interface DatabaseRefusal {
  status: number;
  error: string;
  message: string;
}

const badRequest = (message: string): DatabaseRefusal => ({
  status: HttpStatus.BAD_REQUEST,
  error: 'Bad Request',
  message,
});

const UNSTORABLE = badRequest('The text in this request contains characters that cannot be stored.');

/** By SQLSTATE, which names the same refusal whichever query ran into it. */
const BY_SQLSTATE: Record<string, DatabaseRefusal> = {
  '22001': badRequest('A value in this request is too long.'),
  '22003': badRequest('A number in this request is out of range.'),
  '22021': UNSTORABLE,
  '22P02': badRequest('A value in this request is not in the expected format.'),
  '22P05': UNSTORABLE,
  '23503': badRequest('This request refers to something that does not exist or is still in use.'),
  '23505': { status: HttpStatus.CONFLICT, error: 'Conflict', message: 'That already exists.' },
};

/**
 * The answer to a request the database turned down because of what it asked
 * for, or null when the fault is ours.
 *
 * Services check what they can and say what is wrong in their own words; this
 * is for what gets past them, such as a row that disappears between the check
 * and the write. Without it those are answered, and logged, as a server fault.
 * The text is fixed: the driver's own message names tables and constraints.
 */
export function databaseRefusal(exception: unknown): DatabaseRefusal | null {
  if (!(exception instanceof Prisma.PrismaClientKnownRequestError)) return null;

  // The row to change is not there; no SQL error, so nothing to look up.
  if (exception.code === 'P2025') {
    return { status: HttpStatus.NOT_FOUND, error: 'Not Found', message: 'Not found' };
  }

  const meta = exception.meta as
    | { driverAdapterError?: { cause?: { originalCode?: unknown } } }
    | undefined;
  const sqlState = meta?.driverAdapterError?.cause?.originalCode;
  return typeof sqlState === 'string' ? (BY_SQLSTATE[sqlState] ?? null) : null;
}
