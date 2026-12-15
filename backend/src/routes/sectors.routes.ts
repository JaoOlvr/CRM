import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAdmin, requireAuth } from '../middlewares/auth.middleware';
import { AppError } from '../middlewares/error.middleware';

export const sectorsRouter = Router();
sectorsRouter.use(requireAuth);

const sectorSchema = z.object({
  name: z.string().trim().min(2, 'Nome do setor obrigatório'),
  color: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/, 'Informe uma cor hexadecimal válida (ex: #10B981)')
    .default('#2563EB'),
});

sectorsRouter.get('/', async (req, res, next) => {
  try {
    const sectors = await prisma.sector.findMany({
      where: { tenantId: req.auth!.tenantId },
      include: {
        _count: {
          select: { users: true, tickets: true },
        },
      },
      orderBy: { name: 'asc' },
    });

    res.json({ sectors });
  } catch (err) {
    next(err);
  }
});

sectorsRouter.post('/', requireAdmin, async (req, res, next) => {
  try {
    const tenantId = req.auth!.tenantId;
    const body = sectorSchema.parse(req.body);

    const existing = await prisma.sector.findUnique({
      where: { tenantId_name: { tenantId, name: body.name } },
    });

    if (existing) {
      throw new AppError('Já existe um setor com este nome.', 409);
    }

    const sector = await prisma.sector.create({
      data: {
        tenantId,
        name: body.name,
        color: body.color,
      },
      include: { _count: { select: { users: true, tickets: true } } },
    });

    res.status(201).json({ sector });
  } catch (err) {
    next(err);
  }
});

sectorsRouter.patch('/:id', requireAdmin, async (req, res, next) => {
  try {
    const tenantId = req.auth!.tenantId;
    const body = sectorSchema.partial().parse(req.body);

    const existing = await prisma.sector.findFirst({
      where: { id: req.params.id, tenantId },
    });
    if (!existing) {
      throw new AppError('Setor não encontrado.', 404);
    }

    const sector = await prisma.sector.update({
      where: { id: existing.id },
      data: body,
      include: { _count: { select: { users: true, tickets: true } } },
    });

    res.json({ sector });
  } catch (err) {
    next(err);
  }
});

sectorsRouter.delete('/:id', requireAdmin, async (req, res, next) => {
  try {
    const tenantId = req.auth!.tenantId;
    const existing = await prisma.sector.findFirst({
      where: { id: req.params.id, tenantId },
    });

    if (!existing) {
      throw new AppError('Setor não encontrado.', 404);
    }

    await prisma.sector.delete({ where: { id: existing.id } });
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});
