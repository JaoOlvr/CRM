import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { UserRole } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAdmin, requireAuth } from '../middlewares/auth.middleware';
import { AppError } from '../middlewares/error.middleware';

export const usersRouter = Router();
usersRouter.use(requireAuth);

const createUserSchema = z.object({
  name: z.string().trim().min(2, 'Nome obrigatório'),
  email: z.string().email('E-mail inválido'),
  password: z.string().min(6, 'Senha deve ter ao menos 6 caracteres'),
  role: z.nativeEnum(UserRole).default(UserRole.AGENT),
  sectorId: z.string().nullable().optional(),
});

const updateUserSchema = z.object({
  name: z.string().trim().min(2).optional(),
  role: z.nativeEnum(UserRole).optional(),
  sectorId: z.string().nullable().optional(),
  password: z.string().min(6).optional(),
});

usersRouter.get('/', async (req, res, next) => {
  try {
    const users = await prisma.user.findMany({
      where: { tenantId: req.auth!.tenantId },
      select: {
        id: true,
        tenantId: true,
        name: true,
        email: true,
        role: true,
        sectorId: true,
        sector: true,
        isOnline: true,
        createdAt: true,
      },
      orderBy: [{ isOnline: 'desc' }, { name: 'asc' }],
    });

    res.json({ users });
  } catch (err) {
    next(err);
  }
});

usersRouter.post('/', requireAdmin, async (req, res, next) => {
  try {
    const tenantId = req.auth!.tenantId;
    const body = createUserSchema.parse(req.body);
    const normalizedEmail = body.email.toLowerCase().trim();

    const exists = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (exists) {
      throw new AppError('Já existe um usuário com este e-mail.', 409);
    }

    if (body.sectorId) {
      const sector = await prisma.sector.findFirst({ where: { id: body.sectorId, tenantId } });
      if (!sector) throw new AppError('Setor inválido.', 400);
    }

    const passwordHash = await bcrypt.hash(body.password, 10);

    const user = await prisma.user.create({
      data: {
        tenantId,
        name: body.name,
        email: normalizedEmail,
        passwordHash,
        role: body.role,
        sectorId: body.sectorId ?? null,
      },
      select: {
        id: true,
        tenantId: true,
        name: true,
        email: true,
        role: true,
        sectorId: true,
        sector: true,
        isOnline: true,
        createdAt: true,
      },
    });

    res.status(201).json({ user });
  } catch (err) {
    next(err);
  }
});

usersRouter.patch('/:id', requireAdmin, async (req, res, next) => {
  try {
    const tenantId = req.auth!.tenantId;
    const body = updateUserSchema.parse(req.body);

    const existing = await prisma.user.findFirst({
      where: { id: req.params.id, tenantId },
    });
    if (!existing) {
      throw new AppError('Usuário não encontrado.', 404);
    }

    if (body.sectorId) {
      const sector = await prisma.sector.findFirst({ where: { id: body.sectorId, tenantId } });
      if (!sector) throw new AppError('Setor inválido.', 400);
    }

    const passwordHash = body.password ? await bcrypt.hash(body.password, 10) : undefined;

    const user = await prisma.user.update({
      where: { id: existing.id },
      data: {
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.role !== undefined ? { role: body.role } : {}),
        ...(body.sectorId !== undefined ? { sectorId: body.sectorId } : {}),
        ...(passwordHash ? { passwordHash } : {}),
      },
      select: {
        id: true,
        tenantId: true,
        name: true,
        email: true,
        role: true,
        sectorId: true,
        sector: true,
        isOnline: true,
        createdAt: true,
      },
    });

    res.json({ user });
  } catch (err) {
    next(err);
  }
});

usersRouter.delete('/:id', requireAdmin, async (req, res, next) => {
  try {
    const tenantId = req.auth!.tenantId;
    if (req.params.id === req.auth!.userId) {
      throw new AppError('Você não pode excluir o próprio usuário.', 400);
    }

    const existing = await prisma.user.findFirst({
      where: { id: req.params.id, tenantId },
    });
    if (!existing) {
      throw new AppError('Usuário não encontrado.', 404);
    }

    await prisma.user.delete({ where: { id: existing.id } });
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});
