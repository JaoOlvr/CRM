import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAdmin, requireAuth } from '../middlewares/auth.middleware';
import { AppError } from '../middlewares/error.middleware';
import { buildTriageMenuText } from '../services/routing.service';

export const automationRouter = Router();
automationRouter.use(requireAuth);

const updateAutomationSchema = z.object({
  triageBotEnabled: z.boolean().optional(),
  triageGreeting: z.string().max(1000).nullable().optional(),
  autoAssignEnabled: z.boolean().optional(),
});

automationRouter.get('/settings', async (req, res, next) => {
  try {
    const tenantId = req.auth!.tenantId;

    const [tenant, sectors, onlineAgents] = await Promise.all([
      prisma.tenant.findUnique({ where: { id: tenantId } }),
      prisma.sector.findMany({
        where: { tenantId },
        orderBy: { createdAt: 'asc' },
      }),
      prisma.user.findMany({
        where: { tenantId, isOnline: true },
        select: {
          id: true,
          name: true,
          sectorId: true,
          _count: {
            select: {
              tickets: { where: { status: 'OPEN' } },
            },
          },
        },
      }),
    ]);

    if (!tenant) {
      throw new AppError('Tenant não encontrado.', 404);
    }

    res.json({
      settings: {
        triageBotEnabled: tenant.triageBotEnabled,
        triageGreeting: tenant.triageGreeting ?? '',
        autoAssignEnabled: tenant.autoAssignEnabled,
      },
      menuPreview: buildTriageMenuText(tenant, sectors),
      sectors,
      onlineAgents,
    });
  } catch (err) {
    next(err);
  }
});

automationRouter.patch('/settings', requireAdmin, async (req, res, next) => {
  try {
    const tenantId = req.auth!.tenantId;
    const body = updateAutomationSchema.parse(req.body);

    const [tenant, sectors] = await Promise.all([
      prisma.tenant.update({
        where: { id: tenantId },
        data: {
          ...(body.triageBotEnabled !== undefined ? { triageBotEnabled: body.triageBotEnabled } : {}),
          ...(body.triageGreeting !== undefined ? { triageGreeting: body.triageGreeting } : {}),
          ...(body.autoAssignEnabled !== undefined ? { autoAssignEnabled: body.autoAssignEnabled } : {}),
        },
      }),
      prisma.sector.findMany({
        where: { tenantId },
        orderBy: { createdAt: 'asc' },
      }),
    ]);

    res.json({
      settings: {
        triageBotEnabled: tenant.triageBotEnabled,
        triageGreeting: tenant.triageGreeting ?? '',
        autoAssignEnabled: tenant.autoAssignEnabled,
      },
      menuPreview: buildTriageMenuText(tenant, sectors),
    });
  } catch (err) {
    next(err);
  }
});
