import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAdmin, requireAuth } from '../middlewares/auth.middleware';
import { AppError } from '../middlewares/error.middleware';
import { evolutionService } from '../services/evolution.service';
import { processEvolutionWebhook } from '../services/webhook.service';
import { env } from '../config/env';

export const instanceRouter = Router();
instanceRouter.use(requireAuth);

const updateInstanceSchema = z.object({
  evolutionInstanceName: z.string().trim().min(2).optional(),
  evolutionApiKey: z.string().trim().min(2).optional(),
});

const simulateInboundSchema = z.object({
  phone: z.string().trim().min(8),
  name: z.string().trim().min(1),
  content: z.string().trim().min(1),
});

instanceRouter.get('/status', async (req, res, next) => {
  try {
    const tenant = await prisma.tenant.findUnique({
      where: { id: req.auth!.tenantId },
    });

    if (!tenant) {
      throw new AppError('Tenant não encontrado.', 404);
    }

    const status = await evolutionService.getConnectionState({
      instanceName: tenant.evolutionInstanceName,
      apiKey: tenant.evolutionApiKey,
    });

    res.json({
      ...status,
      evolutionApiUrl: env.evolutionApiUrl,
      webhookUrl: `${req.protocol}://${req.get('host')}/api/webhooks/evolution`,
      hasCustomApiKey: Boolean(tenant.evolutionApiKey),
    });
  } catch (err) {
    next(err);
  }
});

instanceRouter.get('/qrcode', async (req, res, next) => {
  try {
    const tenant = await prisma.tenant.findUnique({
      where: { id: req.auth!.tenantId },
    });

    if (!tenant) {
      throw new AppError('Tenant não encontrado.', 404);
    }

    const qr = await evolutionService.getQrCode({
      instanceName: tenant.evolutionInstanceName,
      apiKey: tenant.evolutionApiKey,
    });

    res.json(qr);
  } catch (err) {
    next(err);
  }
});

instanceRouter.patch('/settings', requireAdmin, async (req, res, next) => {
  try {
    const body = updateInstanceSchema.parse(req.body);
    const tenant = await prisma.tenant.update({
      where: { id: req.auth!.tenantId },
      data: {
        ...(body.evolutionInstanceName ? { evolutionInstanceName: body.evolutionInstanceName } : {}),
        ...(body.evolutionApiKey ? { evolutionApiKey: body.evolutionApiKey } : {}),
      },
      select: {
        id: true,
        name: true,
        slug: true,
        evolutionInstanceName: true,
      },
    });

    res.json({ tenant });
  } catch (err) {
    next(err);
  }
});

// Simulador de webhook inbound da Evolution API v2 para testar o fluxo em tempo real
instanceRouter.post('/simulate-inbound', async (req, res, next) => {
  try {
    const body = simulateInboundSchema.parse(req.body);
    const tenant = await prisma.tenant.findUnique({
      where: { id: req.auth!.tenantId },
    });

    if (!tenant) {
      throw new AppError('Tenant não encontrado.', 404);
    }

    const cleanPhone = body.phone.replace(/\D/g, '');
    const simulatedPayload = {
      event: 'messages.upsert',
      instance: tenant.evolutionInstanceName,
      data: {
        key: {
          remoteJid: `${cleanPhone}@s.whatsapp.net`,
          fromMe: false,
          id: `SIM-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        },
        pushName: body.name,
        message: {
          conversation: body.content,
        },
        messageTimestamp: Math.floor(Date.now() / 1000),
      },
    };

    const result = await processEvolutionWebhook(simulatedPayload);
    res.status(201).json({ ok: true, result });
  } catch (err) {
    next(err);
  }
});
