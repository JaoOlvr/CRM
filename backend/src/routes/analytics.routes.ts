import { Router } from 'express';
import { TicketStatus } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middlewares/auth.middleware';

export const analyticsRouter = Router();
analyticsRouter.use(requireAuth);

const SLA_FIRST_RESPONSE_TARGET_MINUTES = 15;

function toDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function diffMinutes(start: Date, end: Date): number {
  return Math.max(0, (end.getTime() - start.getTime()) / 60000);
}

analyticsRouter.get('/overview', async (req, res, next) => {
  try {
    const tenantId = req.auth!.tenantId;
    const rawDays = Number(req.query.days ?? 7);
    const days = [7, 14, 30].includes(rawDays) ? rawDays : 7;

    const since = new Date();
    since.setHours(0, 0, 0, 0);
    since.setDate(since.getDate() - (days - 1));

    const [tickets, sectors, users, messagesSentByTicket, deals] = await Promise.all([
      prisma.ticket.findMany({
        where: {
          tenantId,
          createdAt: { gte: since },
        },
        select: {
          id: true,
          status: true,
          sectorId: true,
          userId: true,
          createdAt: true,
          firstResponseAt: true,
          closedAt: true,
          updatedAt: true,
        },
      }),
      prisma.sector.findMany({
        where: { tenantId },
        orderBy: { name: 'asc' },
      }),
      prisma.user.findMany({
        where: { tenantId },
        select: {
          id: true,
          name: true,
          email: true,
          isOnline: true,
          sectorId: true,
        },
        orderBy: { name: 'asc' },
      }),
      prisma.message.findMany({
        where: {
          fromMe: true,
          createdAt: { gte: since },
          ticket: { tenantId },
        },
        select: {
          ticket: { select: { userId: true } },
        },
      }),
      prisma.deal.findMany({
        where: { tenantId },
        include: {
          stage: { select: { isWon: true, isLost: true, name: true, color: true } },
        },
      }),
    ]);

    // Contadores globais (incluindo tickets abertos antes do período para visão real da fila atual)
    const activeCountsRaw = await prisma.ticket.groupBy({
      by: ['status'],
      where: { tenantId },
      _count: { _all: true },
    });

    const currentQueue: Record<TicketStatus, number> = {
      OPEN: 0,
      WAITING: 0,
      CLOSED: 0,
    };
    for (const row of activeCountsRaw) {
      currentQueue[row.status] = row._count._all;
    }

    // SLA: Tempo médio de 1ª resposta (FRT) e Resolução (TMA)
    const frtValues: number[] = [];
    const resolutionValues: number[] = [];
    let withinSlaCount = 0;

    for (const t of tickets) {
      if (t.firstResponseAt) {
        const mins = diffMinutes(t.createdAt, t.firstResponseAt);
        frtValues.push(mins);
        if (mins <= SLA_FIRST_RESPONSE_TARGET_MINUTES) {
          withinSlaCount += 1;
        }
      }
      if (t.status === TicketStatus.CLOSED) {
        const end = t.closedAt ?? t.updatedAt;
        resolutionValues.push(diffMinutes(t.createdAt, end));
      }
    }

    const avgFirstResponseMinutes =
      frtValues.length > 0
        ? Math.round((frtValues.reduce((a, b) => a + b, 0) / frtValues.length) * 10) / 10
        : null;

    const avgResolutionMinutes =
      resolutionValues.length > 0
        ? Math.round((resolutionValues.reduce((a, b) => a + b, 0) / resolutionValues.length) * 10) /
          10
        : null;

    const slaComplianceRate =
      frtValues.length > 0 ? Math.round((withinSlaCount / frtValues.length) * 100) : null;

    // Série temporal diária
    const dailyMap = new Map<string, { date: string; label: string; opened: number; closed: number }>();
    for (let i = 0; i < days; i += 1) {
      const d = new Date(since);
      d.setDate(since.getDate() + i);
      const key = toDateKey(d);
      const label = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
      dailyMap.set(key, { date: key, label, opened: 0, closed: 0 });
    }

    for (const t of tickets) {
      const openKey = toDateKey(t.createdAt);
      const openBucket = dailyMap.get(openKey);
      if (openBucket) openBucket.opened += 1;

      if (t.status === TicketStatus.CLOSED) {
        const closeKey = toDateKey(t.closedAt ?? t.updatedAt);
        const closeBucket = dailyMap.get(closeKey);
        if (closeBucket) closeBucket.closed += 1;
      }
    }

    // Breakdown por Setor
    const sectorBreakdown = sectors.map((sector) => {
      const sectorTickets = tickets.filter((t) => t.sectorId === sector.id);
      return {
        sectorId: sector.id,
        name: sector.name,
        color: sector.color,
        total: sectorTickets.length,
        open: sectorTickets.filter((t) => t.status === TicketStatus.OPEN).length,
        waiting: sectorTickets.filter((t) => t.status === TicketStatus.WAITING).length,
        closed: sectorTickets.filter((t) => t.status === TicketStatus.CLOSED).length,
      };
    });

    const unassignedTickets = tickets.filter((t) => !t.sectorId);
    if (unassignedTickets.length > 0) {
      sectorBreakdown.push({
        sectorId: 'UNASSIGNED',
        name: 'Fila Geral (Sem setor)',
        color: '#94A3B8',
        total: unassignedTickets.length,
        open: unassignedTickets.filter((t) => t.status === TicketStatus.OPEN).length,
        waiting: unassignedTickets.filter((t) => t.status === TicketStatus.WAITING).length,
        closed: unassignedTickets.filter((t) => t.status === TicketStatus.CLOSED).length,
      });
    }

    // Produtividade por Atendente
    const msgCountByUser = new Map<string, number>();
    for (const m of messagesSentByTicket) {
      const uid = m.ticket.userId;
      if (uid) {
        msgCountByUser.set(uid, (msgCountByUser.get(uid) ?? 0) + 1);
      }
    }

    const agentPerformance = users
      .map((u) => {
        const userTickets = tickets.filter((t) => t.userId === u.id);
        const userFrts = userTickets
          .filter((t) => t.firstResponseAt)
          .map((t) => diffMinutes(t.createdAt, t.firstResponseAt!));
        const avgFrt =
          userFrts.length > 0
            ? Math.round((userFrts.reduce((a, b) => a + b, 0) / userFrts.length) * 10) / 10
            : null;

        return {
          userId: u.id,
          name: u.name,
          isOnline: u.isOnline,
          openTickets: userTickets.filter((t) => t.status === TicketStatus.OPEN).length,
          closedTickets: userTickets.filter((t) => t.status === TicketStatus.CLOSED).length,
          messagesSent: msgCountByUser.get(u.id) ?? 0,
          avgFirstResponseMinutes: avgFrt,
        };
      })
      .sort((a, b) => b.closedTickets + b.openTickets - (a.closedTickets + a.openTickets));

    // Resumo financeiro do Funil de Vendas (Pipeline)
    const openDeals = deals.filter((d) => !d.stage.isWon && !d.stage.isLost);
    const wonDeals = deals.filter((d) => d.stage.isWon);
    const lostDeals = deals.filter((d) => d.stage.isLost);
    const decidedCount = wonDeals.length + lostDeals.length;

    const pipelineSummary = {
      totalDeals: deals.length,
      openDealsCount: openDeals.length,
      openPipelineValue: openDeals.reduce((sum, d) => sum + d.value, 0),
      wonDealsCount: wonDeals.length,
      wonValue: wonDeals.reduce((sum, d) => sum + d.value, 0),
      lostDealsCount: lostDeals.length,
      conversionRate:
        decidedCount > 0 ? Math.round((wonDeals.length / decidedCount) * 100) : null,
    };

    res.json({
      periodDays: days,
      slaTargetMinutes: SLA_FIRST_RESPONSE_TARGET_MINUTES,
      summary: {
        periodTickets: tickets.length,
        currentQueue,
        avgFirstResponseMinutes,
        avgResolutionMinutes,
        slaComplianceRate,
      },
      dailyVolume: Array.from(dailyMap.values()),
      sectorBreakdown,
      agentPerformance,
      pipelineSummary,
    });
  } catch (err) {
    next(err);
  }
});
