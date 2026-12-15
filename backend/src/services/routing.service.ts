import { Contact, MediaType, MessageStatus, Sector, Tenant, Ticket, TicketStatus, TriageStep } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { emitToTenant } from '../lib/socket';
import { evolutionService } from './evolution.service';
import { ticketWithRelationsInclude } from '../utils/ticketInclude';

const NUMBER_EMOJIS = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣'];

// Ponteiro em memória por Tenant+Setor para desempate estrito em Round-Robin
const lastAssignedByKey = new Map<string, string>();

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function buildTriageMenuText(tenant: Pick<Tenant, 'name' | 'triageGreeting'>, sectors: Sector[]): string {
  const header =
    tenant.triageGreeting?.trim() ||
    `Olá! Bem-vindo(a) à *${tenant.name}*.\nPara agilizar seu atendimento, responda com o número do setor desejado:`;

  const lines = sectors.map((sector, idx) => {
    const marker = NUMBER_EMOJIS[idx] ?? `${idx + 1}.`;
    return `${marker} *${sector.name}*`;
  });

  return `${header}\n\n${lines.join('\n')}`;
}

function matchSectorFromReply(reply: string, sectors: Sector[]): Sector | null {
  const normalized = normalizeText(reply);
  if (!normalized) return null;

  // Tenta extrair número explícito (ex: "1", "1.", "opção 2", "2 - suporte")
  const digitMatch = normalized.match(/^(?:opcao\s*)?(\d{1,2})\b/);
  if (digitMatch) {
    const idx = Number(digitMatch[1]) - 1;
    if (idx >= 0 && idx < sectors.length) {
      return sectors[idx];
    }
  }

  // Fallback: match pelo nome do setor
  for (const sector of sectors) {
    const sectorNorm = normalizeText(sector.name);
    if (normalized === sectorNorm || normalized.includes(sectorNorm)) {
      return sector;
    }
  }

  return null;
}

async function sendAutomatedBotMessage(params: {
  tenant: Tenant;
  ticketId: string;
  contact: Contact;
  text: string;
}) {
  const sendResult = await evolutionService.sendText({
    config: {
      instanceName: params.tenant.evolutionInstanceName,
      apiKey: params.tenant.evolutionApiKey,
    },
    phone: params.contact.phone,
    text: params.text,
  });

  const now = new Date();
  const message = await prisma.message.create({
    data: {
      ticketId: params.ticketId,
      externalId: sendResult.externalId,
      remoteJid: sendResult.remoteJid,
      fromMe: true,
      content: params.text,
      mediaType: MediaType.TEXT,
      status: MessageStatus.SENT,
      createdAt: now,
    },
  });

  const updatedTicket = await prisma.ticket.update({
    where: { id: params.ticketId },
    data: { lastMessageAt: now },
    include: ticketWithRelationsInclude,
  });

  emitToTenant(params.tenant.id, 'new_message', {
    ticketId: updatedTicket.id,
    message,
    ticket: updatedTicket,
  });
  emitToTenant(params.tenant.id, 'ticket_updated', {
    ticket: updatedTicket,
    action: 'bot_reply',
  });

  return { message, ticket: updatedTicket };
}

/**
 * Distribuição automática (Round-Robin balanceado por menor carga ativa entre agentes online).
 */
export async function assignTicketRoundRobin(
  tenantId: string,
  ticketId: string,
  sectorId: string | null
) {
  const onlineUsers = await prisma.user.findMany({
    where: {
      tenantId,
      isOnline: true,
      ...(sectorId ? { OR: [{ sectorId }, { sectorId: null }] } : {}),
    },
    include: {
      tickets: {
        where: { status: TicketStatus.OPEN },
        select: { id: true, updatedAt: true },
      },
    },
    orderBy: { createdAt: 'asc' },
  });

  if (onlineUsers.length === 0) {
    return null;
  }

  // Prioriza agentes explicitamente vinculados ao setor antes de agentes sem setor fixo
  const sectorSpecialists = sectorId
    ? onlineUsers.filter((u) => u.sectorId === sectorId)
    : onlineUsers;
  const pool = sectorSpecialists.length > 0 ? sectorSpecialists : onlineUsers;

  const rrKey = `${tenantId}:${sectorId ?? 'general'}`;
  const lastUserId = lastAssignedByKey.get(rrKey);

  // Ordena por menor quantidade de tickets OPEN; em empate aplica rotação Round-Robin
  const sorted = [...pool].sort((a, b) => {
    const loadDiff = a.tickets.length - b.tickets.length;
    if (loadDiff !== 0) return loadDiff;

    if (lastUserId) {
      if (a.id === lastUserId && b.id !== lastUserId) return 1;
      if (b.id === lastUserId && a.id !== lastUserId) return -1;
    }

    return a.id.localeCompare(b.id);
  });

  const chosen = sorted[0];
  if (!chosen) return null;

  const result = await prisma.ticket.updateMany({
    where: {
      id: ticketId,
      tenantId,
      status: TicketStatus.WAITING,
    },
    data: {
      status: TicketStatus.OPEN,
      userId: chosen.id,
      sectorId: sectorId ?? chosen.sectorId ?? null,
    },
  });

  if (result.count === 0) {
    return null;
  }

  lastAssignedByKey.set(rrKey, chosen.id);

  const updatedTicket = await prisma.ticket.findUniqueOrThrow({
    where: { id: ticketId },
    include: ticketWithRelationsInclude,
  });

  emitToTenant(tenantId, 'ticket_updated', {
    ticket: updatedTicket,
    previousStatus: TicketStatus.WAITING,
    action: 'auto_assigned',
  });

  return updatedTicket;
}

/**
 * Executa a automação de entrada (Bot de Triagem por Setor + Distribuição Round-Robin).
 */
export async function handleInboundAutomation(params: {
  tenant: Tenant;
  ticket: Ticket;
  contact: Contact;
  incomingText: string;
  isNewTicket: boolean;
}) {
  const { tenant, ticket, contact, incomingText, isNewTicket } = params;

  if (ticket.status !== TicketStatus.WAITING) {
    return;
  }

  // 1. Fluxo do Bot de Triagem (URA) quando ativado e o ticket ainda não possui setor
  if (tenant.triageBotEnabled && !ticket.sectorId) {
    const sectors = await prisma.sector.findMany({
      where: { tenantId: tenant.id },
      orderBy: { createdAt: 'asc' },
    });

    if (sectors.length > 0) {
      // Primeiro contato no ticket -> envia menu numerado
      if (isNewTicket || ticket.triageStep === TriageStep.NONE) {
        await prisma.ticket.update({
          where: { id: ticket.id },
          data: { triageStep: TriageStep.AWAITING_SECTOR },
        });

        const menuText = buildTriageMenuText(tenant, sectors);
        await sendAutomatedBotMessage({
          tenant,
          ticketId: ticket.id,
          contact,
          text: menuText,
        });
        return;
      }

      // Cliente respondendo ao menu de triagem
      if (ticket.triageStep === TriageStep.AWAITING_SECTOR) {
        const matchedSector = matchSectorFromReply(incomingText, sectors);

        if (!matchedSector) {
          const validOptions = sectors.map((s, i) => `${i + 1} - ${s.name}`).join('\n');
          await sendAutomatedBotMessage({
            tenant,
            ticketId: ticket.id,
            contact,
            text: `Não consegui identificar a opção escolhida. Por favor, responda apenas com o número desejado:\n\n${validOptions}`,
          });
          return;
        }

        // Roteia ticket para o setor escolhido
        await prisma.ticket.update({
          where: { id: ticket.id },
          data: {
            sectorId: matchedSector.id,
            triageStep: TriageStep.COMPLETED,
          },
        });

        let assignedAgentName: string | null = null;
        if (tenant.autoAssignEnabled) {
          const assigned = await assignTicketRoundRobin(tenant.id, ticket.id, matchedSector.id);
          assignedAgentName = assigned?.user?.name ?? null;
        }

        const confirmText = assignedAgentName
          ? `Perfeito! Encaminhamos seu atendimento para o setor *${matchedSector.name}*. Em instantes *${assignedAgentName}* continuará por aqui.`
          : `Perfeito! Encaminhamos seu atendimento para a fila do setor *${matchedSector.name}*. Um de nossos especialistas responderá em breve.`;

        await sendAutomatedBotMessage({
          tenant,
          ticketId: ticket.id,
          contact,
          text: confirmText,
        });
        return;
      }
    }
  }

  // 2. Se o bot está desligado (ou ticket já tem setor) e Round-Robin está ativo, distribui na hora
  if (tenant.autoAssignEnabled && !ticket.userId) {
    await assignTicketRoundRobin(tenant.id, ticket.id, ticket.sectorId);
  }
}
