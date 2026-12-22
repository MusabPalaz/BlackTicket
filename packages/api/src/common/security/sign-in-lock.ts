import { isIPv6 } from 'node:net';
import type { Prisma } from '@prisma/client';

export function isLocked(until: Date | null | undefined): boolean {
  return until instanceof Date && until.getTime() > Date.now();
}

/** Lets an account sign in again from anywhere, as part of a user update. */
export const CLEAR_SIGN_IN_LOCKS = {
  failedLoginCount: 0,
  lockedUntil: null,
  signInSources: { updateMany: { where: {}, data: { failedCount: 0, lockedUntil: null } } },
} satisfies Prisma.UserUpdateInput;

/**
 * The address a sign-in attempt is counted against.
 *
 * One IPv6 customer holds a whole /64 and can use a new address for every
 * guess, so the network is what counts. An IPv4 address that arrives in its
 * IPv6 spelling is the same IPv4 address.
 */
export function signInSource(ip: string | null): string {
  if (!ip) return 'unknown';
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped?.[1]) return mapped[1];

  const address = ip.split('%')[0] ?? ip;
  if (!isIPv6(address)) return address;

  const [head = '', tail] = address.toLowerCase().split('::');
  const left = head ? head.split(':') : [];
  if (tail !== undefined) {
    // A dotted IPv4 tail stands for two groups.
    const right = tail ? tail.split(':').flatMap((g) => (g.includes('.') ? ['0', '0'] : [g])) : [];
    while (left.length + right.length < 8) left.push('0');
    left.push(...right);
  }
  const network = left.slice(0, 4).map((group) => parseInt(group, 16).toString(16));
  return `${network.join(':')}::/64`;
}
