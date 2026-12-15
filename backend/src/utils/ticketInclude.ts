import { Prisma } from '@prisma/client';

export const ticketWithRelationsInclude = {
  contact: true,
  sector: true,
  user: {
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      sectorId: true,
      isOnline: true,
    },
  },
  messages: {
    orderBy: { createdAt: 'desc' as const },
    take: 1,
  },
} satisfies Prisma.TicketInclude;
