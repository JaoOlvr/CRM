import fs from 'fs';
import { Router } from 'express';
import { MediaType, MessageStatus, Prisma, TicketStatus } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { emitToTenant } from '../lib/socket';
import { requireAuth } from '../middlewares/auth.middleware';
import { AppError } from '../middlewares/error.middleware';
import { mediaUpload, resolveMediaTypeFromMime } from '../middlewares/upload.middleware';
import { evolutionService } from '../services/evolution.service';
import { assignTicketRoundRobin } from '../services/routing.service';
import { ticketWithRelationsInclude } from '../utils/ticketInclude';

export const ticketsRouter = Router();
ticketsRouter.use(requireAuth);

const sendMessageSchema = z.object({
  content: z.string().trim().min(1, 'A mensagem não pode estar vazia'),
});

const transferTicketSchema = z.object({
  sectorId: z.string().nullable().optional(),
  userId: z.string().nullable().optional(),
  moveToQueue: z.boolean().optional(),
});

// Lista tickets do Tenant com filtros e contadores por status
ticketsRouter.get('/', async (req, res, next) => {
  try {
    const tenantId = req.auth!.tenantId;
    const statusParam = typeof req.query.status === 'string' ? req.query.status.toUpperCase() : undefined;
    const sectorId = typeof req.query.sectorId === 'string' && req.query.sectorId ? req.query.sectorId : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : undefined;
    const onlyMine = req.query.mine === 'true';

    const where: Prisma.TicketWhereInput = { tenantId };

    if (statusParam && Object.values(TicketStatus).includes(statusParam as TicketStatus)) {
      where.status = statusParam as TicketStatus;
    }

    if (sectorId) {
      where.sectorId = sectorId === 'UNASSIGNED' ? null : sectorId;
    }

    if (onlyMine) {
      where.userId = req.auth!.userId;
    }

    if (search) {
      where.contact = {
        OR: [
          { name: { contains: search, mode: 'insensitive' } },
          { phone: { contains: search.replace(/\D/g, '') || search } },
        ],
      };
    }

    const [tickets, groupedCounts] = await Promise.all([
      prisma.ticket.findMany({
        where,
        include: ticketWithRelationsInclude,
        orderBy: { lastMessageAt: 'desc' },
      }),
      prisma.ticket.groupBy({
        by: ['status'],
        where: { tenantId },
        _count: { _all: true },
      }),
    ]);

    const counts: Record<TicketStatus, number> = {
      OPEN: 0,
      WAITING: 0,
      CLOSED: 0,
    };

    for (const row of groupedCounts) {
      counts[row.status] = row._count._all;
    }

    res.json({ tickets, counts });
  } catch (err) {
    next(err);
  }
});

// Detalhes de um ticket específico (incluindo histórico de tickets anteriores do contato)
ticketsRouter.get('/:id', async (req, res, next) => {
  try {
    const tenantId = req.auth!.tenantId;
    const ticket = await prisma.ticket.findFirst({
      where: { id: req.params.id, tenantId },
      include: ticketWithRelationsInclude,
    });

    if (!ticket) {
      throw new AppError('Atendimento não encontrado.', 404);
    }

    const [contactTickets, contactDeals] = await Promise.all([
      prisma.ticket.findMany({
        where: { tenantId, contactId: ticket.contactId },
        select: {
          id: true,
          status: true,
          createdAt: true,
          lastMessageAt: true,
          sector: { select: { id: true, name: true, color: true } },
          user: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
      prisma.deal.findMany({
        where: { tenantId, contactId: ticket.contactId },
        include: {
          stage: true,
          user: { select: { id: true, name: true } },
        },
        orderBy: { updatedAt: 'desc' },
      }),
    ]);

    res.json({ ticket, contactTickets, contactDeals });
  } catch (err) {
    next(err);
  }
});

// Histórico de mensagens de um ticket
ticketsRouter.get('/:id/messages', async (req, res, next) => {
  try {
    const tenantId = req.auth!.tenantId;
    const ticket = await prisma.ticket.findFirst({
      where: { id: req.params.id, tenantId },
      select: { id: true },
    });

    if (!ticket) {
      throw new AppError('Atendimento não encontrado.', 404);
    }

    const messages = await prisma.message.findMany({
      where: { ticketId: ticket.id },
      orderBy: { createdAt: 'asc' },
    });

    res.json({ messages });
  } catch (err) {
    next(err);
  }
});

// Envio de mensagem via Evolution API v2 + persistência + broadcast Socket.io
ticketsRouter.post('/:id/messages', async (req, res, next) => {
  try {
    const tenantId = req.auth!.tenantId;
    const userId = req.auth!.userId;
    const { content } = sendMessageSchema.parse(req.body);

    const ticket = await prisma.ticket.findFirst({
      where: { id: req.params.id, tenantId },
      include: { contact: true, tenant: true },
    });

    if (!ticket) {
      throw new AppError('Atendimento não encontrado.', 404);
    }

    if (ticket.status === TicketStatus.CLOSED) {
      throw new AppError('Não é possível enviar mensagens em um atendimento finalizado. Reabra-o primeiro.', 400);
    }

    const sendResult = await evolutionService.sendText({
      config: {
        instanceName: ticket.tenant.evolutionInstanceName,
        apiKey: ticket.tenant.evolutionApiKey,
      },
      phone: ticket.contact.phone,
      text: content,
    });

    const now = new Date();

    const message = await prisma.message.create({
      data: {
        ticketId: ticket.id,
        externalId: sendResult.externalId,
        remoteJid: sendResult.remoteJid,
        fromMe: true,
        content,
        mediaType: MediaType.TEXT,
        status: MessageStatus.SENT,
        createdAt: now,
      },
    });

    // Se o ticket ainda estava WAITING, ao responder o agente assume automaticamente
    const updatedTicket = await prisma.ticket.update({
      where: { id: ticket.id },
      data: {
        lastMessageAt: now,
        unreadCount: 0,
        ...(!ticket.firstResponseAt ? { firstResponseAt: now } : {}),
        ...(ticket.status === TicketStatus.WAITING
          ? { status: TicketStatus.OPEN, userId, triageStep: 'COMPLETED' }
          : {}),
      },
      include: ticketWithRelationsInclude,
    });

    emitToTenant(tenantId, 'new_message', {
      ticketId: updatedTicket.id,
      message,
      ticket: updatedTicket,
    });
    emitToTenant(tenantId, 'ticket_updated', {
      ticket: updatedTicket,
      previousStatus: ticket.status,
    });

    res.status(201).json({
      message,
      ticket: updatedTicket,
      deliveredViaApi: sendResult.deliveredViaApi,
      warning: sendResult.warning,
    });
  } catch (err) {
    next(err);
  }
});

// Upload e envio de mídia (imagem, áudio ou documento/PDF) via Evolution API v2
ticketsRouter.post('/:id/media', mediaUpload.single('file'), async (req, res, next) => {
  try {
    const tenantId = req.auth!.tenantId;
    const userId = req.auth!.userId;
    const file = req.file;

    if (!file) {
      throw new AppError('Nenhum arquivo enviado.', 400);
    }

    const ticket = await prisma.ticket.findFirst({
      where: { id: req.params.id, tenantId },
      include: { contact: true, tenant: true },
    });

    if (!ticket) {
      if (file.path) fs.unlink(file.path, () => undefined);
      throw new AppError('Atendimento não encontrado.', 404);
    }

    if (ticket.status === TicketStatus.CLOSED) {
      if (file.path) fs.unlink(file.path, () => undefined);
      throw new AppError('Não é possível enviar mídias em um atendimento finalizado.', 400);
    }

    const mediaType = resolveMediaTypeFromMime(file.mimetype);
    const caption = typeof req.body?.caption === 'string' ? req.body.caption.trim() : '';
    const fileBuffer = file.buffer ?? (await fs.promises.readFile(file.path));
    const mediaBase64 = fileBuffer.toString('base64');

    const sendResult = await evolutionService.sendMedia({
      config: {
        instanceName: ticket.tenant.evolutionInstanceName,
        apiKey: ticket.tenant.evolutionApiKey,
      },
      phone: ticket.contact.phone,
      mediaType: mediaType as 'IMAGE' | 'AUDIO' | 'DOCUMENT',
      mediaBase64,
      mimeType: file.mimetype,
      fileName: file.originalname,
      caption,
    });

    const publicMediaUrl = file.filename
      ? `/uploads/${file.filename}`
      : `data:${file.mimetype};base64,${mediaBase64}`;
    const defaultLabel =
      mediaType === MediaType.IMAGE
        ? 'Imagem enviada'
        : mediaType === MediaType.AUDIO
          ? 'Áudio enviado'
          : file.originalname;

    const now = new Date();
    const message = await prisma.message.create({
      data: {
        ticketId: ticket.id,
        externalId: sendResult.externalId,
        remoteJid: sendResult.remoteJid,
        fromMe: true,
        content: caption || defaultLabel,
        mediaUrl: publicMediaUrl,
        mediaType,
        status: MessageStatus.SENT,
        createdAt: now,
      },
    });

    const updatedTicket = await prisma.ticket.update({
      where: { id: ticket.id },
      data: {
        lastMessageAt: now,
        unreadCount: 0,
        ...(!ticket.firstResponseAt ? { firstResponseAt: now } : {}),
        ...(ticket.status === TicketStatus.WAITING
          ? { status: TicketStatus.OPEN, userId, triageStep: 'COMPLETED' }
          : {}),
      },
      include: ticketWithRelationsInclude,
    });

    emitToTenant(tenantId, 'new_message', {
      ticketId: updatedTicket.id,
      message,
      ticket: updatedTicket,
    });
    emitToTenant(tenantId, 'ticket_updated', {
      ticket: updatedTicket,
      previousStatus: ticket.status,
    });

    res.status(201).json({
      message,
      ticket: updatedTicket,
      deliveredViaApi: sendResult.deliveredViaApi,
      warning: sendResult.warning,
    });
  } catch (err) {
    next(err);
  }
});

// Distribuição manual via motor Round-Robin para um ticket em espera
ticketsRouter.post('/:id/auto-assign', async (req, res, next) => {
  try {
    const tenantId = req.auth!.tenantId;
    const existing = await prisma.ticket.findFirst({
      where: { id: req.params.id, tenantId },
    });

    if (!existing) {
      throw new AppError('Atendimento não encontrado.', 404);
    }

    const assigned = await assignTicketRoundRobin(tenantId, existing.id, existing.sectorId);
    if (!assigned) {
      throw new AppError('Nenhum atendente online disponível neste setor para distribuição automática.', 409);
    }

    res.json({ ticket: assigned });
  } catch (err) {
    next(err);
  }
});

// Assumir atendimento na fila (WAITING -> OPEN)
ticketsRouter.patch('/:id/accept', async (req, res, next) => {
  try {
    const tenantId = req.auth!.tenantId;
    const userId = req.auth!.userId;

    const existing = await prisma.ticket.findFirst({
      where: { id: req.params.id, tenantId },
    });

    if (!existing) {
      throw new AppError('Atendimento não encontrado.', 404);
    }

    if (existing.status !== TicketStatus.WAITING) {
      throw new AppError('Este atendimento não está mais na fila de espera.', 409);
    }

    // Busca o setor do atendente para associar caso o ticket esteja sem setor
    const agent = await prisma.user.findUnique({
      where: { id: userId },
      select: { sectorId: true },
    });

    // Update atômico garantindo que nenhum outro atendente assumiu no mesmo milissegundo
    const atomicResult = await prisma.ticket.updateMany({
      where: {
        id: existing.id,
        tenantId,
        status: TicketStatus.WAITING,
      },
      data: {
        status: TicketStatus.OPEN,
        userId,
        unreadCount: 0,
        triageStep: 'COMPLETED',
        sectorId: existing.sectorId ?? agent?.sectorId ?? null,
      },
    });

    if (atomicResult.count === 0) {
      throw new AppError('Outro atendente acabou de assumir este atendimento.', 409);
    }

    const updatedTicket = await prisma.ticket.findUniqueOrThrow({
      where: { id: existing.id },
      include: ticketWithRelationsInclude,
    });

    emitToTenant(tenantId, 'ticket_updated', {
      ticket: updatedTicket,
      previousStatus: TicketStatus.WAITING,
      action: 'accepted',
    });

    res.json({ ticket: updatedTicket });
  } catch (err) {
    next(err);
  }
});

// Transferir atendimento para outro setor e/ou atendente
ticketsRouter.patch('/:id/transfer', async (req, res, next) => {
  try {
    const tenantId = req.auth!.tenantId;
    const body = transferTicketSchema.parse(req.body);

    const existing = await prisma.ticket.findFirst({
      where: { id: req.params.id, tenantId },
    });

    if (!existing) {
      throw new AppError('Atendimento não encontrado.', 404);
    }

    let nextSectorId = body.sectorId !== undefined ? body.sectorId : existing.sectorId;
    let nextUserId = body.userId !== undefined ? body.userId : existing.userId;

    if (nextSectorId) {
      const sector = await prisma.sector.findFirst({ where: { id: nextSectorId, tenantId } });
      if (!sector) throw new AppError('Setor de destino inválido.', 400);
    }

    if (nextUserId) {
      const targetUser = await prisma.user.findFirst({ where: { id: nextUserId, tenantId } });
      if (!targetUser) throw new AppError('Atendente de destino inválido.', 400);
      if (body.sectorId === undefined && targetUser.sectorId) {
        nextSectorId = targetUser.sectorId;
      }
    }

    // Se transferido sem atendente específico (ou moveToQueue = true), volta para a fila WAITING do setor
    const shouldMoveToQueue = body.moveToQueue === true || (body.userId === null && !nextUserId);
    const nextStatus = shouldMoveToQueue
      ? TicketStatus.WAITING
      : existing.status === TicketStatus.CLOSED
        ? TicketStatus.OPEN
        : nextUserId
          ? TicketStatus.OPEN
          : existing.status;

    const updatedTicket = await prisma.ticket.update({
      where: { id: existing.id },
      data: {
        sectorId: nextSectorId,
        userId: shouldMoveToQueue ? null : nextUserId,
        status: nextStatus,
      },
      include: ticketWithRelationsInclude,
    });

    emitToTenant(tenantId, 'ticket_updated', {
      ticket: updatedTicket,
      previousStatus: existing.status,
      action: 'transferred',
    });

    res.json({ ticket: updatedTicket });
  } catch (err) {
    next(err);
  }
});

// Finalizar atendimento (CLOSED)
ticketsRouter.patch('/:id/close', async (req, res, next) => {
  try {
    const tenantId = req.auth!.tenantId;
    const existing = await prisma.ticket.findFirst({
      where: { id: req.params.id, tenantId },
    });

    if (!existing) {
      throw new AppError('Atendimento não encontrado.', 404);
    }

    const updatedTicket = await prisma.ticket.update({
      where: { id: existing.id },
      data: {
        status: TicketStatus.CLOSED,
        unreadCount: 0,
        closedAt: new Date(),
      },
      include: ticketWithRelationsInclude,
    });

    emitToTenant(tenantId, 'ticket_updated', {
      ticket: updatedTicket,
      previousStatus: existing.status,
      action: 'closed',
    });

    res.json({ ticket: updatedTicket });
  } catch (err) {
    next(err);
  }
});

// Reabrir atendimento finalizado
ticketsRouter.patch('/:id/reopen', async (req, res, next) => {
  try {
    const tenantId = req.auth!.tenantId;
    const userId = req.auth!.userId;

    const existing = await prisma.ticket.findFirst({
      where: { id: req.params.id, tenantId },
    });

    if (!existing) {
      throw new AppError('Atendimento não encontrado.', 404);
    }

    const updatedTicket = await prisma.ticket.update({
      where: { id: existing.id },
      data: {
        status: TicketStatus.OPEN,
        userId,
        unreadCount: 0,
        closedAt: null,
      },
      include: ticketWithRelationsInclude,
    });

    emitToTenant(tenantId, 'ticket_updated', {
      ticket: updatedTicket,
      previousStatus: existing.status,
      action: 'reopened',
    });

    res.json({ ticket: updatedTicket });
  } catch (err) {
    next(err);
  }
});

// Zerar contador de não lidas ao abrir a conversa
ticketsRouter.patch('/:id/read', async (req, res, next) => {
  try {
    const tenantId = req.auth!.tenantId;
    const existing = await prisma.ticket.findFirst({
      where: { id: req.params.id, tenantId },
    });

    if (!existing) {
      throw new AppError('Atendimento não encontrado.', 404);
    }

    if (existing.unreadCount === 0) {
      const ticket = await prisma.ticket.findUnique({
        where: { id: existing.id },
        include: ticketWithRelationsInclude,
      });
      res.json({ ticket });
      return;
    }

    const updatedTicket = await prisma.ticket.update({
      where: { id: existing.id },
      data: { unreadCount: 0 },
      include: ticketWithRelationsInclude,
    });

    emitToTenant(tenantId, 'ticket_updated', {
      ticket: updatedTicket,
      previousStatus: existing.status,
      action: 'read',
    });

    res.json({ ticket: updatedTicket });
  } catch (err) {
    next(err);
  }
});
