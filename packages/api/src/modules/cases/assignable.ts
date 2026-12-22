import { BadRequestException } from '@nestjs/common';
import { Role } from '@black-ticket/shared';
import type { PrismaService } from '../../prisma/prisma.service';

/**
 * Whether work can be handed to an account at all.
 *
 * Cases and the tasks on them share the answer: someone who may not touch a
 * case cannot do anything with a task on it either.
 */
export async function assertAssignable(
  prisma: PrismaService,
  userId: string,
  what: 'cases' | 'tasks',
): Promise<void> {
  const target = await prisma.user.findFirst({
    where: { id: userId, deletedAt: null, status: { in: ['ACTIVE', 'PENDING_ACTIVATION'] } },
    select: { role: true },
  });
  if (!target) throw new BadRequestException(`That account cannot take ${what}.`);
  if (target.role === Role.READ_ONLY) {
    throw new BadRequestException(`Read-only accounts cannot be assigned ${what}.`);
  }
}
