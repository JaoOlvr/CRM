import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { emitToTenant } from '../lib/socket';
import { requireAdmin, requireAuth } from '../middlewares/auth.middleware';
import { AppError } from '../middlewares/error.middleware';

export const pipelineRouter = Router();
pipelineRouter.use(requireAuth);

const DEFAULT_STAGES = [
  { name: 'Novo Lead', color: '#64748B', order: 0, isWon: false, isLost: false },
  { name: 'Qualificação', color: '#3B82F6', order: 1, isWon: false, isLost: false },
  { name: 'Proposta Enviada', color: '#8B5CF6', order: 2, isWon: false, isLost: false },
  { name: 'Negociação', color: '#F59E0B', order: 3, isWon: false, isLost: false },
  { name: 'Fechado Ganho', color: '#10B981', order: 4, isWon: true, isLost: false },
  { name: 'Perdido', color: '#EF4444', order: 5, isWon: false, isLost: true },
];

const createStageSchema = z.object({
  name: z.string().trim().min(2, 'Nome da etapa obrigatório'),
  color: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/, 'Cor hexadecimal inválida')
    .default('#3B82F6'),
  isWon: z.boolean().optional().default(false),
  isLost: z.boolean().optional().default(false),
});

const createDealSchema = z.object({
  contactId: z.string().min(1, 'Selecione um contato'),
  stageId: z.string().min(1, 'Selecione uma etapa'),
  userId: z.string().nullable().optional(),
  title: z.string().trim().min(2, 'Título da oportunidade obrigatório'),
  value: z.coerce.number().min(0, 'Valor deve ser positivo').default(0),
  notes: z.string().nullable().optional(),
});

const updateDealSchema = z.object({
  stageId: z.string().min(1).optional(),
  userId: z.string().nullable().optional(),
  title: z.string().trim().min(2).optional(),
  value: z.coerce.number().min(0).optional(),
  notes: z.string().nullable().optional(),
});

async function ensureDefaultStages(tenantId: string) {
  const count = await prisma.pipelineStage.count({ where: { tenantId } });
  if (count === 0) {
    await prisma.pipelineStage.createMany({
      data: DEFAULT_STAGES.map((s) => ({ tenantId, ...s })),
    });
  }
}

const dealInclude = {
  contact: {
    select: {
      id: true,
      name: true,
      phone: true,
      profilePicUrl: true,
      tags: true,
    },
  },
  stage: true,
  user: {
    select: {
      id: true,
      name: true,
      email: true,
      isOnline: true,
    },
  },
} as const;

pipelineRouter.get('/', async (req, res, next) => {
  try {
    const tenantId = req.auth!.tenantId;
    await ensureDefaultStages(tenantId);

    const stages = await prisma.pipelineStage.findMany({
      where: { tenantId },
      orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
      include: {
        deals: {
          include: dealInclude,
          orderBy: { updatedAt: 'desc' },
        },
      },
    });

    res.json({ stages });
  } catch (err) {
    next(err);
  }
});

pipelineRouter.post('/stages', requireAdmin, async (req, res, next) => {
  try {
    const tenantId = req.auth!.tenantId;
    const body = createStageSchema.parse(req.body);

    const existing = await prisma.pipelineStage.findUnique({
      where: { tenantId_name: { tenantId, name: body.name } },
    });
    if (existing) {
      throw new AppError('Já existe uma etapa com este nome.', 409);
    }

    const lastStage = await prisma.pipelineStage.findFirst({
      where: { tenantId },
      orderBy: { order: 'desc' },
      select: { order: true },
    });

    const stage = await prisma.pipelineStage.create({
      data: {
        tenantId,
        name: body.name,
        color: body.color,
        isWon: body.isWon,
        isLost: body.isLost,
        order: (lastStage?.order ?? -1) + 1,
      },
      include: { deals: { include: dealInclude } },
    });

    emitToTenant(tenantId, 'pipeline_updated', { action: 'stage_created', stageId: stage.id });
    res.status(201).json({ stage });
  } catch (err) {
    next(err);
  }
});

pipelineRouter.delete('/stages/:id', requireAdmin, async (req, res, next) => {
  try {
    const tenantId = req.auth!.tenantId;
    const stage = await prisma.pipelineStage.findFirst({
      where: { id: req.params.id, tenantId },
      include: { _count: { select: { deals: true } } },
    });

    if (!stage) {
      throw new AppError('Etapa não encontrada.', 404);
    }
    if (stage._count.deals > 0) {
      throw new AppError('Mova ou remova os negócios desta etapa antes de excluí-la.', 400);
    }

    await prisma.pipelineStage.delete({ where: { id: stage.id } });
    emitToTenant(tenantId, 'pipeline_updated', { action: 'stage_deleted', stageId: stage.id });
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

pipelineRouter.post('/deals', async (req, res, next) => {
  try {
    const tenantId = req.auth!.tenantId;
    const body = createDealSchema.parse(req.body);

    const [contact, stage] = await Promise.all([
      prisma.contact.findFirst({ where: { id: body.contactId, tenantId } }),
      prisma.pipelineStage.findFirst({ where: { id: body.stageId, tenantId } }),
    ]);

    if (!contact) throw new AppError('Contato inválido.', 400);
    if (!stage) throw new AppError('Etapa do funil inválida.', 400);

    const assignedUserId = body.userId !== undefined ? body.userId : req.auth!.userId;
    if (assignedUserId) {
      const user = await prisma.user.findFirst({ where: { id: assignedUserId, tenantId } });
      if (!user) throw new AppError('Responsável inválido.', 400);
    }

    const deal = await prisma.deal.create({
      data: {
        tenantId,
        contactId: contact.id,
        stageId: stage.id,
        userId: assignedUserId ?? null,
        title: body.title,
        value: body.value,
        notes: body.notes ?? null,
      },
      include: dealInclude,
    });

    emitToTenant(tenantId, 'pipeline_updated', { action: 'deal_created', deal });
    res.status(201).json({ deal });
  } catch (err) {
    next(err);
  }
});

pipelineRouter.patch('/deals/:id', async (req, res, next) => {
  try {
    const tenantId = req.auth!.tenantId;
    const body = updateDealSchema.parse(req.body);

    const existing = await prisma.deal.findFirst({
      where: { id: req.params.id, tenantId },
    });
    if (!existing) {
      throw new AppError('Negócio não encontrado.', 404);
    }

    if (body.stageId) {
      const stage = await prisma.pipelineStage.findFirst({
        where: { id: body.stageId, tenantId },
      });
      if (!stage) throw new AppError('Etapa de destino inválida.', 400);
    }

    if (body.userId) {
      const user = await prisma.user.findFirst({ where: { id: body.userId, tenantId } });
      if (!user) throw new AppError('Responsável inválido.', 400);
    }

    const deal = await prisma.deal.update({
      where: { id: existing.id },
      data: {
        ...(body.stageId !== undefined ? { stageId: body.stageId } : {}),
        ...(body.userId !== undefined ? { userId: body.userId } : {}),
        ...(body.title !== undefined ? { title: body.title } : {}),
        ...(body.value !== undefined ? { value: body.value } : {}),
        ...(body.notes !== undefined ? { notes: body.notes } : {}),
      },
      include: dealInclude,
    });

    emitToTenant(tenantId, 'pipeline_updated', { action: 'deal_updated', deal });
    res.json({ deal });
  } catch (err) {
    next(err);
  }
});

pipelineRouter.delete('/deals/:id', async (req, res, next) => {
  try {
    const tenantId = req.auth!.tenantId;
    const existing = await prisma.deal.findFirst({
      where: { id: req.params.id, tenantId },
    });
    if (!existing) {
      throw new AppError('Negócio não encontrado.', 404);
    }

    await prisma.deal.delete({ where: { id: existing.id } });
    emitToTenant(tenantId, 'pipeline_updated', { action: 'deal_deleted', dealId: existing.id });
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});
