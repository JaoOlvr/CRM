import { Router } from 'express';
import { TicketStatus } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { emitToTenant } from '../lib/socket';
import { requireAuth } from '../middlewares/auth.middleware';
import { AppError } from '../middlewares/error.middleware';
import { ticketWithRelationsInclude } from '../utils/ticketInclude';

export const contactsRouter = Router();
contactsRouter.use(requireAuth);

const createContactSchema = z.object({
  name: z.string().trim().min(1, 'Nome é obrigatório'),
  phone: z.string().trim().min(8, 'Telefone inválido'),
  notes: z.string().optional().nullable(),
  tags: z.array(z.string().trim().min(1)).optional(),
});

const updateContactSchema = z.object({
  name: z.string().trim().min(1).optional(),
  phone: z.string().trim().min(8).optional(),
  notes: z.string().nullable().optional(),
  tags: z.array(z.string().trim().min(1)).optional(),
  profilePicUrl: z.string().url().nullable().optional(),
});

contactsRouter.get('/', async (req, res, next) => {
  try {
    const tenantId = req.auth!.tenantId;
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    const contacts = await prisma.contact.findMany({
      where: {
        tenantId,
        ...(search
          ? {
              OR: [
                { name: { contains: search, mode: 'insensitive' } },
                { phone: { contains: search.replace(/\D/g, '') || search } },
                { tags: { has: search } },
              ],
            }
          : {}),
      },
      include: {
        _count: { select: { tickets: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });

    res.json({ contacts });
  } catch (err) {
    next(err);
  }
});

contactsRouter.post('/', async (req, res, next) => {
  try {
    const tenantId = req.auth!.tenantId;
    const body = createContactSchema.parse(req.body);
    const normalizedPhone = body.phone.replace(/\D/g, '');

    if (normalizedPhone.length < 8) {
      throw new AppError('Informe um número de WhatsApp válido (com DDI e DDD).', 400);
    }

    const existing = await prisma.contact.findUnique({
      where: { tenantId_phone: { tenantId, phone: normalizedPhone } },
    });

    if (existing) {
      throw new AppError('Já existe um contato cadastrado com este telefone.', 409);
    }

    const contact = await prisma.contact.create({
      data: {
        tenantId,
        name: body.name,
        phone: normalizedPhone,
        notes: body.notes ?? null,
        tags: body.tags ? Array.from(new Set(body.tags)) : [],
      },
    });

    res.status(201).json({ contact });
  } catch (err) {
    next(err);
  }
});

contactsRouter.patch('/:id', async (req, res, next) => {
  try {
    const tenantId = req.auth!.tenantId;
    const body = updateContactSchema.parse(req.body);

    const existing = await prisma.contact.findFirst({
      where: { id: req.params.id, tenantId },
    });

    if (!existing) {
      throw new AppError('Contato não encontrado.', 404);
    }

    const normalizedPhone = body.phone ? body.phone.replace(/\D/g, '') : undefined;

    if (normalizedPhone && normalizedPhone !== existing.phone) {
      const conflict = await prisma.contact.findUnique({
        where: { tenantId_phone: { tenantId, phone: normalizedPhone } },
      });
      if (conflict) {
        throw new AppError('Já existe outro contato com este telefone.', 409);
      }
    }

    const contact = await prisma.contact.update({
      where: { id: existing.id },
      data: {
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(normalizedPhone !== undefined ? { phone: normalizedPhone } : {}),
        ...(body.notes !== undefined ? { notes: body.notes } : {}),
        ...(body.tags !== undefined ? { tags: Array.from(new Set(body.tags)) } : {}),
        ...(body.profilePicUrl !== undefined ? { profilePicUrl: body.profilePicUrl } : {}),
      },
    });

    emitToTenant(tenantId, 'contact_updated', { contact });

    res.json({ contact });
  } catch (err) {
    next(err);
  }
});

// Inicia (ou retorna ativo) um atendimento para um contato existente
contactsRouter.post('/:id/tickets', async (req, res, next) => {
  try {
    const tenantId = req.auth!.tenantId;
    const userId = req.auth!.userId;

    const contact = await prisma.contact.findFirst({
      where: { id: req.params.id, tenantId },
    });

    if (!contact) {
      throw new AppError('Contato não encontrado.', 404);
    }

    const activeTicket = await prisma.ticket.findFirst({
      where: {
        tenantId,
        contactId: contact.id,
        status: { in: [TicketStatus.OPEN, TicketStatus.WAITING] },
      },
      include: ticketWithRelationsInclude,
      orderBy: { updatedAt: 'desc' },
    });

    if (activeTicket) {
      res.json({ ticket: activeTicket, created: false });
      return;
    }

    const agent = await prisma.user.findUnique({
      where: { id: userId },
      select: { sectorId: true },
    });

    const ticket = await prisma.ticket.create({
      data: {
        tenantId,
        contactId: contact.id,
        userId,
        sectorId: agent?.sectorId ?? null,
        status: TicketStatus.OPEN,
        unreadCount: 0,
        lastMessageAt: new Date(),
      },
      include: ticketWithRelationsInclude,
    });

    emitToTenant(tenantId, 'ticket_updated', { ticket, isNew: true });

    res.status(201).json({ ticket, created: true });
  } catch (err) {
    next(err);
  }
});
