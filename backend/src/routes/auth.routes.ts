import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt, { SignOptions } from 'jsonwebtoken';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { env } from '../config/env';
import { requireAuth } from '../middlewares/auth.middleware';
import { AppError } from '../middlewares/error.middleware';

export const authRouter = Router();

const loginSchema = z.object({
  email: z.string().email('E-mail inválido'),
  password: z.string().min(4, 'Senha inválida'),
});

const registerSchema = z.object({
  companyName: z.string().min(2, 'Nome da empresa obrigatório'),
  evolutionInstanceName: z.string().min(2, 'Nome da instância obrigatório').optional(),
  name: z.string().min(2, 'Nome do usuário obrigatório'),
  email: z.string().email('E-mail inválido'),
  password: z.string().min(6, 'A senha deve ter ao menos 6 caracteres'),
});

function signToken(payload: {
  userId: string;
  tenantId: string;
  role: 'ADMIN' | 'AGENT';
  email: string;
}) {
  return jwt.sign(payload, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn as SignOptions['expiresIn'],
  });
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

authRouter.post('/login', async (req, res, next) => {
  try {
    const { email, password } = loginSchema.parse(req.body);

    const user = await prisma.user.findUnique({
      where: { email: email.toLowerCase().trim() },
      include: {
        tenant: true,
        sector: true,
      },
    });

    if (!user) {
      throw new AppError('Credenciais inválidas.', 401);
    }

    const validPassword = await bcrypt.compare(password, user.passwordHash);
    if (!validPassword) {
      throw new AppError('Credenciais inválidas.', 401);
    }

    const token = signToken({
      userId: user.id,
      tenantId: user.tenantId,
      role: user.role,
      email: user.email,
    });

    res.json({
      token,
      user: {
        id: user.id,
        tenantId: user.tenantId,
        name: user.name,
        email: user.email,
        role: user.role,
        sectorId: user.sectorId,
        sector: user.sector,
        isOnline: user.isOnline,
      },
      tenant: {
        id: user.tenant.id,
        name: user.tenant.name,
        slug: user.tenant.slug,
        evolutionInstanceName: user.tenant.evolutionInstanceName,
      },
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/register', async (req, res, next) => {
  try {
    const body = registerSchema.parse(req.body);
    const normalizedEmail = body.email.toLowerCase().trim();

    const existingUser = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (existingUser) {
      throw new AppError('Já existe uma conta cadastrada com este e-mail.', 409);
    }

    const baseSlug = slugify(body.companyName) || 'empresa';
    const uniqueSuffix = Math.random().toString(36).slice(2, 6);
    const slug = `${baseSlug}-${uniqueSuffix}`;
    const instanceName = body.evolutionInstanceName?.trim() || slug;
    const passwordHash = await bcrypt.hash(body.password, 10);

    const created = await prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.create({
        data: {
          name: body.companyName.trim(),
          slug,
          evolutionInstanceName: instanceName,
          evolutionApiKey: env.evolutionApiKey || 'change-me',
        },
      });

      const defaultSector = await tx.sector.create({
        data: {
          tenantId: tenant.id,
          name: 'Comercial',
          color: '#10B981',
        },
      });

      await tx.sector.create({
        data: {
          tenantId: tenant.id,
          name: 'Suporte',
          color: '#3B82F6',
        },
      });

      const user = await tx.user.create({
        data: {
          tenantId: tenant.id,
          name: body.name.trim(),
          email: normalizedEmail,
          passwordHash,
          role: 'ADMIN',
          sectorId: defaultSector.id,
          isOnline: true,
        },
        include: { sector: true },
      });

      await tx.quickReply.createMany({
        data: [
          {
            tenantId: tenant.id,
            shortcut: 'boasvindas',
            title: 'Saudação Inicial',
            content: 'Olá! Como podemos ajudar você hoje?',
          },
          {
            tenantId: tenant.id,
            shortcut: 'encerrar',
            title: 'Encerramento',
            content: 'Obrigado pelo contato! Qualquer dúvida estamos à disposição.',
          },
        ],
      });

      await tx.pipelineStage.createMany({
        data: [
          { tenantId: tenant.id, name: 'Novo Lead', color: '#64748B', order: 0 },
          { tenantId: tenant.id, name: 'Qualificação', color: '#3B82F6', order: 1 },
          { tenantId: tenant.id, name: 'Proposta Enviada', color: '#8B5CF6', order: 2 },
          { tenantId: tenant.id, name: 'Negociação', color: '#F59E0B', order: 3 },
          { tenantId: tenant.id, name: 'Fechado Ganho', color: '#10B981', order: 4, isWon: true },
          { tenantId: tenant.id, name: 'Perdido', color: '#EF4444', order: 5, isLost: true },
        ],
      });

      return { tenant, user };
    });

    const token = signToken({
      userId: created.user.id,
      tenantId: created.tenant.id,
      role: created.user.role,
      email: created.user.email,
    });

    res.status(201).json({
      token,
      user: {
        id: created.user.id,
        tenantId: created.user.tenantId,
        name: created.user.name,
        email: created.user.email,
        role: created.user.role,
        sectorId: created.user.sectorId,
        sector: created.user.sector,
        isOnline: created.user.isOnline,
      },
      tenant: {
        id: created.tenant.id,
        name: created.tenant.name,
        slug: created.tenant.slug,
        evolutionInstanceName: created.tenant.evolutionInstanceName,
      },
    });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/me', requireAuth, async (req, res, next) => {
  try {
    const user = await prisma.user.findFirst({
      where: { id: req.auth!.userId, tenantId: req.auth!.tenantId },
      include: { tenant: true, sector: true },
    });

    if (!user) {
      throw new AppError('Usuário não encontrado.', 404);
    }

    res.json({
      user: {
        id: user.id,
        tenantId: user.tenantId,
        name: user.name,
        email: user.email,
        role: user.role,
        sectorId: user.sectorId,
        sector: user.sector,
        isOnline: user.isOnline,
      },
      tenant: {
        id: user.tenant.id,
        name: user.tenant.name,
        slug: user.tenant.slug,
        evolutionInstanceName: user.tenant.evolutionInstanceName,
      },
    });
  } catch (err) {
    next(err);
  }
});
