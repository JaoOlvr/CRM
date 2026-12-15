import { MediaType, MessageStatus, TicketStatus } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { emitToTenant } from '../lib/socket';
import { ticketWithRelationsInclude } from '../utils/ticketInclude';
import { handleInboundAutomation } from './routing.service';

interface ExtractedMessage {
  content: string;
  mediaType: MediaType;
  mediaUrl: string | null;
}

function extractMessageContent(rawMessage: Record<string, any> | undefined): ExtractedMessage {
  if (!rawMessage) {
    return { content: '', mediaType: MediaType.TEXT, mediaUrl: null };
  }

  // Desembrulha ephemeralMessage / viewOnceMessage da Evolution API v2 (Baileys)
  const msg =
    rawMessage.ephemeralMessage?.message ??
    rawMessage.viewOnceMessage?.message ??
    rawMessage.viewOnceMessageV2?.message ??
    rawMessage;

  if (typeof msg.conversation === 'string') {
    return { content: msg.conversation, mediaType: MediaType.TEXT, mediaUrl: null };
  }

  if (msg.extendedTextMessage?.text) {
    return { content: String(msg.extendedTextMessage.text), mediaType: MediaType.TEXT, mediaUrl: null };
  }

  if (msg.imageMessage) {
    return {
      content: msg.imageMessage.caption || '[Imagem]',
      mediaType: MediaType.IMAGE,
      mediaUrl: msg.imageMessage.url || msg.mediaUrl || null,
    };
  }

  if (msg.audioMessage) {
    return {
      content: '[Áudio]',
      mediaType: MediaType.AUDIO,
      mediaUrl: msg.audioMessage.url || msg.mediaUrl || null,
    };
  }

  if (msg.documentMessage) {
    return {
      content: msg.documentMessage.fileName || msg.documentMessage.caption || '[Documento]',
      mediaType: MediaType.DOCUMENT,
      mediaUrl: msg.documentMessage.url || msg.mediaUrl || null,
    };
  }

  if (msg.videoMessage) {
    return {
      content: msg.videoMessage.caption || '[Vídeo]',
      mediaType: MediaType.DOCUMENT,
      mediaUrl: msg.videoMessage.url || msg.mediaUrl || null,
    };
  }

  if (msg.buttonsResponseMessage?.selectedDisplayText) {
    return {
      content: String(msg.buttonsResponseMessage.selectedDisplayText),
      mediaType: MediaType.TEXT,
      mediaUrl: null,
    };
  }

  if (msg.listResponseMessage?.title) {
    return {
      content: String(msg.listResponseMessage.title),
      mediaType: MediaType.TEXT,
      mediaUrl: null,
    };
  }

  return { content: '[Mensagem não suportada]', mediaType: MediaType.TEXT, mediaUrl: null };
}

function mapEvolutionStatus(rawStatus: unknown): MessageStatus | null {
  if (typeof rawStatus === 'number') {
    if (rawStatus >= 4) return MessageStatus.READ;
    if (rawStatus === 3) return MessageStatus.DELIVERED;
    if (rawStatus === 2) return MessageStatus.SENT;
    return null;
  }

  const normalized = String(rawStatus ?? '').toUpperCase();
  if (normalized === 'READ' || normalized === 'PLAYED') return MessageStatus.READ;
  if (normalized === 'DELIVERY_ACK' || normalized === 'DELIVERED') return MessageStatus.DELIVERED;
  if (normalized === 'SERVER_ACK' || normalized === 'SENT') return MessageStatus.SENT;
  return null;
}

function extractPhoneFromJid(remoteJid: string): string {
  return remoteJid.split('@')[0].replace(/\D/g, '');
}

export async function processEvolutionWebhook(payload: Record<string, any>) {
  const rawEvent = String(payload.event ?? '').toLowerCase().replace(/_/g, '.');
  const instanceName = String(payload.instance ?? payload.instanceName ?? '').trim();

  if (!instanceName) {
    return { ignored: true, reason: 'Instância não informada no payload.' };
  }

  const tenant = await prisma.tenant.findUnique({
    where: { evolutionInstanceName: instanceName },
  });

  if (!tenant) {
    return { ignored: true, reason: `Tenant não encontrado para a instância "${instanceName}".` };
  }

  if (rawEvent === 'messages.upsert') {
    const items = Array.isArray(payload.data) ? payload.data : payload.data ? [payload.data] : [];
    const processed: string[] = [];

    for (const item of items) {
      const key = item?.key ?? {};
      const remoteJid = String(key.remoteJid ?? '');

      // Ignora grupos e transmissões de status
      if (!remoteJid || remoteJid.endsWith('@g.us') || remoteJid === 'status@broadcast') {
        continue;
      }

      const phone = extractPhoneFromJid(remoteJid);
      if (!phone) continue;

      const fromMe = Boolean(key.fromMe);
      const externalId = key.id ? String(key.id) : null;
      const pushName = typeof item.pushName === 'string' && item.pushName.trim() ? item.pushName.trim() : null;
      const profilePicUrl = typeof item.profilePicUrl === 'string' ? item.profilePicUrl : undefined;

      const extracted = extractMessageContent(item.message);
      if (!extracted.content && !extracted.mediaUrl) {
        continue;
      }

      const timestampMs = item.messageTimestamp
        ? Number(item.messageTimestamp) > 1e12
          ? Number(item.messageTimestamp)
          : Number(item.messageTimestamp) * 1000
        : Date.now();
      const messageDate = new Date(timestampMs);

      // 1. Cria ou atualiza o Contact (único por tenant + phone)
      const existingContact = await prisma.contact.findUnique({
        where: { tenantId_phone: { tenantId: tenant.id, phone } },
      });

      const contact = existingContact
        ? await prisma.contact.update({
            where: { id: existingContact.id },
            data: {
              // Só atualiza o nome se não for mensagem enviada por nós e o contato ainda estiver com o telefone como nome
              ...(!fromMe && pushName && existingContact.name === existingContact.phone
                ? { name: pushName }
                : {}),
              ...(profilePicUrl ? { profilePicUrl } : {}),
            },
          })
        : await prisma.contact.create({
            data: {
              tenantId: tenant.id,
              phone,
              name: (!fromMe && pushName) ? pushName : phone,
              profilePicUrl: profilePicUrl ?? null,
              tags: [],
            },
          });

      // 2. Busca Ticket ativo (WAITING ou OPEN) para este contato
      let ticket = await prisma.ticket.findFirst({
        where: {
          tenantId: tenant.id,
          contactId: contact.id,
          status: { in: [TicketStatus.WAITING, TicketStatus.OPEN] },
        },
        orderBy: { updatedAt: 'desc' },
      });

      const isNewTicket = !ticket;
      if (!ticket) {
        ticket = await prisma.ticket.create({
          data: {
            tenantId: tenant.id,
            contactId: contact.id,
            userId: null,
            sectorId: null,
            status: TicketStatus.WAITING,
            unreadCount: fromMe ? 0 : 1,
            lastMessageAt: messageDate,
          },
        });
      }

      // 3. Evita duplicação caso o webhook seja reentregue ou já salvo no POST /messages
      if (externalId) {
        const duplicate = await prisma.message.findFirst({
          where: { ticketId: ticket.id, externalId },
        });
        if (duplicate) {
          continue;
        }
      }

      // 4. Salva a mensagem
      const savedMessage = await prisma.message.create({
        data: {
          ticketId: ticket.id,
          externalId,
          remoteJid,
          fromMe,
          content: extracted.content,
          mediaUrl: extracted.mediaUrl,
          mediaType: extracted.mediaType,
          status: fromMe ? MessageStatus.SENT : MessageStatus.DELIVERED,
          createdAt: messageDate,
        },
      });

      // 5. Atualiza metadados do ticket (se já existia)
      const updatedTicket = await prisma.ticket.update({
        where: { id: ticket.id },
        data: {
          lastMessageAt: messageDate,
          ...(!isNewTicket && !fromMe ? { unreadCount: { increment: 1 } } : {}),
        },
        include: ticketWithRelationsInclude,
      });

      // 6. Emite eventos em tempo real apenas para a sala do Tenant
      emitToTenant(tenant.id, 'new_message', {
        ticketId: updatedTicket.id,
        message: savedMessage,
        ticket: updatedTicket,
      });
      emitToTenant(tenant.id, 'ticket_updated', {
        ticket: updatedTicket,
        isNew: isNewTicket,
      });

      // 7. Executa Bot de Triagem (URA) e/ou Distribuição Round-Robin em mensagens recebidas de clientes
      if (!fromMe) {
        try {
          await handleInboundAutomation({
            tenant,
            ticket: updatedTicket,
            contact,
            incomingText: extracted.content,
            isNewTicket,
          });
        } catch (autoErr) {
          console.error('[Automation] Erro ao executar triagem/roteamento:', autoErr);
        }
      }

      processed.push(savedMessage.id);
    }

    return { ignored: false, event: 'messages.upsert', processedCount: processed.length };
  }

  if (rawEvent === 'messages.update') {
    const items = Array.isArray(payload.data) ? payload.data : payload.data ? [payload.data] : [];
    let updatedCount = 0;

    for (const item of items) {
      const externalId = item?.key?.id ?? item?.keyId ?? item?.id;
      const newStatus = mapEvolutionStatus(item?.update?.status ?? item?.status);

      if (!externalId || !newStatus) continue;

      const message = await prisma.message.findFirst({
        where: {
          externalId: String(externalId),
          ticket: { tenantId: tenant.id },
        },
      });

      if (!message) continue;

      const updated = await prisma.message.update({
        where: { id: message.id },
        data: { status: newStatus },
      });

      emitToTenant(tenant.id, 'message_updated', {
        ticketId: updated.ticketId,
        messageId: updated.id,
        status: updated.status,
      });

      updatedCount += 1;
    }

    return { ignored: false, event: 'messages.update', updatedCount };
  }

  return { ignored: true, reason: `Evento "${rawEvent}" não tratado.` };
}
