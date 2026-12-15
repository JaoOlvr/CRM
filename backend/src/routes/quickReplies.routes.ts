import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middlewares/auth.middleware';
import { AppError } from '../middlewares/error.middleware';

export const quickRepliesRouter = Router();
quickRepliesRouter.use(requireAuth);

const createQuickReplySchema = z.object({
  shortcut: z
    .string()
    .trim()
    .min(1)
    .max(30)
    .transform((s) => s.replace(/^\/+/, '').toLowerCase().replace(/\s+/g, '')),
  title: z.string().trim().min(2),
  content: z.string().trim().min(1),
});

quickRepliesRouter.get('/', async (req, res, next) => {
  try {
    const quickReplies = await prisma.quickReply.findMany({
      where: { tenantId: req.auth!.tenantId },
      orderBy: { shortcut: 'asc' },
    });

    res.json({ quickReplies });
  } catch (err) {
    next(err);
  }
});

quickRepliesRouter.post('/', async (req, res, next) => {
  try {
    const tenantId = req.auth!.tenantId;
    const body = createQuickReplySchema.parse(req.body);

    const existing = await prisma.quickReply.findUnique({
      where: { tenantId_shortcut: { tenantId, shortcut: body.shortcut } },
    });
    if (existing) {
      throw new AppError(`Já existe uma resposta rápida com o atalho /${body.shortcut}.`, 409);
    }

    const quickReply = await prisma.quickReply.create({
      data: {
        tenantId,
        shortcut: body.shortcut,
        title: body.title,
        content: body.content,
      },
    });

    res.status(201).json({ quickReply });
  } catch (err) {
    next(err);
  }
});

quickRepliesRouter.delete('/:id', async (req, res, next) => {
  try {
    const tenantId = req.auth!.tenantId;
    const existing = await prisma.quickReply.findFirst({
      where: { id: req.params.id, tenantId },
    });
    if (!existing) {
      throw new AppError('Resposta rápida não encontrada.', 404);
    }

    await prisma.quickReply.delete({ where: { id: existing.id } });
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});
