import bcrypt from 'bcryptjs';
import { PrismaClient, TicketStatus, UserRole, MessageStatus, MediaType } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('Iniciando seed do CRM Conversacional Multi-Tenant...');

  const tenant = await prisma.tenant.upsert({
    where: { slug: 'sevenbee-demo' },
    update: {},
    create: {
      name: 'SevenBee Demo Corp',
      slug: 'sevenbee-demo',
      evolutionInstanceName: 'sevenbee-principal',
      evolutionApiKey: process.env.EVOLUTION_API_KEY || 'dev-evolution-api-key',
      triageBotEnabled: true,
      triageGreeting:
        'Olá! Bem-vindo(a) à *SevenBee Demo Corp*.\nPara agilizar seu atendimento, digite o número do setor desejado:',
      autoAssignEnabled: false,
    },
  });

  const [comercial, suporte, agendamento] = await Promise.all([
    prisma.sector.upsert({
      where: { tenantId_name: { tenantId: tenant.id, name: 'Comercial' } },
      update: {},
      create: { tenantId: tenant.id, name: 'Comercial', color: '#10B981' },
    }),
    prisma.sector.upsert({
      where: { tenantId_name: { tenantId: tenant.id, name: 'Suporte' } },
      update: {},
      create: { tenantId: tenant.id, name: 'Suporte', color: '#3B82F6' },
    }),
    prisma.sector.upsert({
      where: { tenantId_name: { tenantId: tenant.id, name: 'Agendamento' } },
      update: {},
      create: { tenantId: tenant.id, name: 'Agendamento', color: '#8B5CF6' },
    }),
  ]);

  const passwordHash = await bcrypt.hash('123456', 10);

  const admin = await prisma.user.upsert({
    where: { email: 'admin@sevenbee.demo' },
    update: {},
    create: {
      tenantId: tenant.id,
      name: 'Ana Silva (Admin)',
      email: 'admin@sevenbee.demo',
      passwordHash,
      role: UserRole.ADMIN,
      sectorId: comercial.id,
      isOnline: true,
    },
  });

  const agent = await prisma.user.upsert({
    where: { email: 'agente@sevenbee.demo' },
    update: {},
    create: {
      tenantId: tenant.id,
      name: 'Carlos Mendes',
      email: 'agente@sevenbee.demo',
      passwordHash,
      role: UserRole.AGENT,
      sectorId: suporte.id,
      isOnline: true,
    },
  });

  const quickReplies = [
    {
      shortcut: 'boasvindas',
      title: 'Saudação Inicial',
      content: 'Olá! Seja muito bem-vindo(a) ao nosso atendimento. Como posso ajudar você hoje?',
    },
    {
      shortcut: 'proposta',
      title: 'Envio de Proposta',
      content: 'Perfeito! Vou preparar a proposta personalizada com os valores e te envio em até 15 minutos por aqui mesmo.',
    },
    {
      shortcut: 'agendar',
      title: 'Confirmar Agendamento',
      content: 'Temos horários disponíveis amanhã às 10h00 e às 15h30. Qual opção fica melhor para você?',
    },
    {
      shortcut: 'encerrar',
      title: 'Encerramento Cordial',
      content: 'Foi um prazer atender você! Vou finalizar este protocolo, mas sempre que precisar basta nos chamar novamente.',
    },
  ];

  for (const qr of quickReplies) {
    await prisma.quickReply.upsert({
      where: { tenantId_shortcut: { tenantId: tenant.id, shortcut: qr.shortcut } },
      update: {},
      create: { tenantId: tenant.id, ...qr },
    });
  }

  const existingTickets = await prisma.ticket.count({ where: { tenantId: tenant.id } });
  if (existingTickets === 0) {
    const contact1 = await prisma.contact.upsert({
      where: { tenantId_phone: { tenantId: tenant.id, phone: '5511988776655' } },
      update: {},
      create: {
        tenantId: tenant.id,
        name: 'Mariana Costa',
        phone: '5511988776655',
        notes: 'Lead interessada no plano Enterprise com 10 atendentes simultâneos.',
        tags: ['Lead Quente', 'VIP', 'WhatsApp'],
      },
    });

    const contact2 = await prisma.contact.upsert({
      where: { tenantId_phone: { tenantId: tenant.id, phone: '5521977665544' } },
      update: {},
      create: {
        tenantId: tenant.id,
        name: 'Rafael Oliveira',
        phone: '5521977665544',
        notes: 'Cliente ativo desde Jan/2026. Dúvida na integração de webhook.',
        tags: ['Cliente', 'Suporte Técnico'],
      },
    });

    const contact3 = await prisma.contact.upsert({
      where: { tenantId_phone: { tenantId: tenant.id, phone: '5531966554433' } },
      update: {},
      create: {
        tenantId: tenant.id,
        name: 'Juliana Ferreira',
        phone: '5531966554433',
        notes: 'Solicitou demonstração do CRM.',
        tags: ['Demo', 'Agendamento'],
      },
    });

    const now = Date.now();

    // Ticket OPEN (em atendimento com Admin)
    await prisma.ticket.create({
      data: {
        tenantId: tenant.id,
        contactId: contact1.id,
        userId: admin.id,
        sectorId: comercial.id,
        status: TicketStatus.OPEN,
        unreadCount: 0,
        createdAt: new Date(now - 15 * 60 * 1000),
        firstResponseAt: new Date(now - 10 * 60 * 1000),
        lastMessageAt: new Date(now - 3 * 60 * 1000),
        messages: {
          create: [
            {
              remoteJid: '5511988776655@s.whatsapp.net',
              fromMe: false,
              content: 'Olá! Vi o site de vocês e gostaria de saber mais sobre o CRM para WhatsApp.',
              mediaType: MediaType.TEXT,
              status: MessageStatus.READ,
              createdAt: new Date(now - 15 * 60 * 1000),
            },
            {
              remoteJid: '5511988776655@s.whatsapp.net',
              fromMe: true,
              content: 'Olá Mariana! Tudo bem? Sou a Ana do time Comercial. Quantos atendentes vocês pretendem conectar no mesmo número?',
              mediaType: MediaType.TEXT,
              status: MessageStatus.READ,
              createdAt: new Date(now - 10 * 60 * 1000),
            },
            {
              remoteJid: '5511988776655@s.whatsapp.net',
              fromMe: false,
              content: 'Somos uma equipe de 10 pessoas divididas entre Comercial e Suporte. Vocês têm fila por setor?',
              mediaType: MediaType.TEXT,
              status: MessageStatus.READ,
              createdAt: new Date(now - 3 * 60 * 1000),
            },
          ],
        },
      },
    });

    // Ticket WAITING (na fila geral aguardando atendente assumir)
    await prisma.ticket.create({
      data: {
        tenantId: tenant.id,
        contactId: contact2.id,
        userId: null,
        sectorId: suporte.id,
        status: TicketStatus.WAITING,
        unreadCount: 2,
        lastMessageAt: new Date(now - 1 * 60 * 1000),
        messages: {
          create: [
            {
              remoteJid: '5521977665544@s.whatsapp.net',
              fromMe: false,
              content: 'Boa tarde! Estou configurando o webhook da Evolution API v2.',
              mediaType: MediaType.TEXT,
              status: MessageStatus.DELIVERED,
              createdAt: new Date(now - 4 * 60 * 1000),
            },
            {
              remoteJid: '5521977665544@s.whatsapp.net',
              fromMe: false,
              content: 'Alguém do suporte consegue validar se o evento messages.upsert está chegando certinho?',
              mediaType: MediaType.TEXT,
              status: MessageStatus.DELIVERED,
              createdAt: new Date(now - 1 * 60 * 1000),
            },
          ],
        },
      },
    });

    // Ticket CLOSED (finalizado)
    await prisma.ticket.create({
      data: {
        tenantId: tenant.id,
        contactId: contact3.id,
        userId: agent.id,
        sectorId: agendamento.id,
        status: TicketStatus.CLOSED,
        unreadCount: 0,
        createdAt: new Date(now - 130 * 60 * 1000),
        firstResponseAt: new Date(now - 125 * 60 * 1000),
        closedAt: new Date(now - 120 * 60 * 1000),
        lastMessageAt: new Date(now - 120 * 60 * 1000),
        messages: {
          create: [
            {
              remoteJid: '5531966554433@s.whatsapp.net',
              fromMe: false,
              content: 'Quero agendar uma demonstração para quinta-feira às 14h.',
              mediaType: MediaType.TEXT,
              status: MessageStatus.READ,
              createdAt: new Date(now - 130 * 60 * 1000),
            },
            {
              remoteJid: '5531966554433@s.whatsapp.net',
              fromMe: true,
              content: 'Confirmado, Juliana! Enviei o convite no seu e-mail. Nos vemos quinta às 14h!',
              mediaType: MediaType.TEXT,
              status: MessageStatus.READ,
              createdAt: new Date(now - 120 * 60 * 1000),
            },
          ],
        },
      },
    });
  }

  // Estágios padrão do Funil de Vendas (Kanban)
  const defaultStages = [
    { name: 'Novo Lead', color: '#64748B', order: 0, isWon: false, isLost: false },
    { name: 'Qualificação', color: '#3B82F6', order: 1, isWon: false, isLost: false },
    { name: 'Proposta Enviada', color: '#8B5CF6', order: 2, isWon: false, isLost: false },
    { name: 'Negociação', color: '#F59E0B', order: 3, isWon: false, isLost: false },
    { name: 'Fechado Ganho', color: '#10B981', order: 4, isWon: true, isLost: false },
    { name: 'Perdido', color: '#EF4444', order: 5, isWon: false, isLost: true },
  ];

  const stages = [];
  for (const s of defaultStages) {
    const stage = await prisma.pipelineStage.upsert({
      where: { tenantId_name: { tenantId: tenant.id, name: s.name } },
      update: {},
      create: { tenantId: tenant.id, ...s },
    });
    stages.push(stage);
  }

  const existingDeals = await prisma.deal.count({ where: { tenantId: tenant.id } });
  if (existingDeals === 0) {
    const contacts = await prisma.contact.findMany({ where: { tenantId: tenant.id } });
    const cMariana = contacts.find((c) => c.phone === '5511988776655');
    const cRafael = contacts.find((c) => c.phone === '5521977665544');
    const cJuliana = contacts.find((c) => c.phone === '5531966554433');

    if (cMariana && stages[2]) {
      await prisma.deal.create({
        data: {
          tenantId: tenant.id,
          contactId: cMariana.id,
          stageId: stages[2].id,
          userId: admin.id,
          title: 'Plano Enterprise — 10 Atendentes',
          value: 4800,
          notes: 'Aguardando aprovação da diretoria até sexta-feira.',
        },
      });
    }

    if (cRafael && stages[1]) {
      await prisma.deal.create({
        data: {
          tenantId: tenant.id,
          contactId: cRafael.id,
          stageId: stages[1].id,
          userId: agent.id,
          title: 'Upgrade API + Múltiplas Instâncias',
          value: 1950,
          notes: 'Validando integração de webhook Evolution v2.',
        },
      });
    }

    if (cJuliana && stages[4]) {
      await prisma.deal.create({
        data: {
          tenantId: tenant.id,
          contactId: cJuliana.id,
          stageId: stages[4].id,
          userId: admin.id,
          title: 'Licença Anual BeeChat Pro',
          value: 3200,
          notes: 'Contrato assinado após demonstração.',
        },
      });
    }
  }

  console.log('Seed concluído com sucesso!');
  console.log('Credenciais Demo:');
  console.log('  Admin:  admin@sevenbee.demo / 123456');
  console.log('  Agente: agente@sevenbee.demo / 123456');
}

main()
  .catch((error) => {
    console.error('Erro ao executar seed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
