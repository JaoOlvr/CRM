# BeeChat CRM — Multi-Atendimento Omnichannel WhatsApp (SaaS Multi-Tenant)

Base completa de um **CRM Conversacional Multi-Atendimento** focado em WhatsApp (inspirado no SevenBee), estruturado como **SaaS Multi-Tenant** com isolamento total por `Tenant`, filas em tempo real via **Socket.io** e integração com a **Evolution API v2**.

---

## Estrutura do Monorepo

```text
/
├── backend/                  # API REST + Webhook Receptor + Socket.io + Prisma ORM
│   ├── prisma/
│   │   ├── schema.prisma     # Modelagem Multi-Tenant PostgreSQL (local, Supabase ou Neon)
│   │   └── seed.ts           # Dados iniciais (Tenant demo, setores, usuários, tickets e respostas rápidas)
│   └── src/
│       ├── config/           # Variáveis de ambiente
│       ├── lib/              # Prisma singleton e Socket.io com salas por Tenant
│       ├── middlewares/      # Autenticação JWT (injeta tenantId e userId) e tratamento de erros
│       ├── services/         # Cliente Evolution API v2 e processador de Webhooks
│       └── routes/           # auth, webhooks, tickets, contacts, sectors, users, quickReplies, instance
├── frontend/                 # React + Vite + TypeScript + Tailwind CSS + Lucide + Socket.io-client
│   └── src/
│       ├── contexts/         # AuthContext
│       ├── lib/              # Cliente HTTP tipado, Socket.io e formatadores
│       └── components/       # Login, SidebarNav, TicketList, ChatWindow, ContactCrmPanel, Views secundárias
└── docker-compose.yml        # PostgreSQL 16 (+ profile opcional da Evolution API v2)
```

---

## Como Rodar Localmente

### 1. Subir o Banco de Dados (PostgreSQL)

**Opção A — Docker local:**
```bash
docker compose up -d postgres
```
*(Opcional: para subir também a Evolution API v2, use `docker compose --profile evolution up -d`)*

**Opção B — Supabase ou Neon:**
Edite `backend/.env` e cole sua `DATABASE_URL` (e `DIRECT_URL` caso use connection pooler como PgBouncer/Supabase Transaction Pooler).

### 2. Configurar e Iniciar o Backend

```bash
cd backend
npm install
npx prisma generate
npx prisma db push        # ou: npm run prisma:migrate
npm run prisma:seed       # cria tenant demo, setores, usuários e conversas de exemplo
npm run dev
```

Backend disponível em: `http://localhost:3333`  
Webhook Evolution API: `POST http://localhost:3333/api/webhooks/evolution`

### 3. Configurar e Iniciar o Frontend

```bash
cd frontend
npm install
npm run dev
```

Frontend disponível em: `http://localhost:5173`

### Credenciais Demo (após rodar `npm run prisma:seed`)
* **Administrador:** `admin@sevenbee.demo` / `123456`
* **Agente:** `agente@sevenbee.demo` / `123456`

---

## Integração com a Evolution API v2

1. Crie uma instância na sua Evolution API com o mesmo nome cadastrado no `Tenant` (padrão do seed: `sevenbee-principal`, editável na aba **Instância WhatsApp**).
2. Configure o Webhook da instância apontando para:
   ```text
   POST https://SEU_DOMINIO/api/webhooks/evolution
   ```
3. Habilite os eventos:
   * `MESSAGES_UPSERT` (`messages.upsert`)
   * `MESSAGES_UPDATE` (`messages.update`)
4. **Testando sem WhatsApp conectado:** Na aba **Instância WhatsApp** do frontend existe um painel **"Simular Mensagem Recebida (Teste de Webhook)"** que dispara o mesmo fluxo real de `messages.upsert`, criando contato, ticket na fila `WAITING` e atualizando a tela em tempo real via Socket.io.

---

## Principais Endpoints da API

* `POST /api/auth/login` | `POST /api/auth/register` | `GET /api/auth/me`
* `POST /api/webhooks/evolution` — Receptor de eventos `messages.upsert` e `messages.update`
* `GET /api/tickets` — Lista tickets filtrados por status (`OPEN`, `WAITING`, `CLOSED`), setor e busca + contadores
* `PATCH /api/tickets/:id/accept` — Assume ticket da fila `WAITING` -> `OPEN` (atômico + broadcast Socket.io)
* `PATCH /api/tickets/:id/transfer` — Transfere para outro setor e/ou atendente
* `PATCH /api/tickets/:id/close` | `PATCH /api/tickets/:id/reopen`
* `GET /api/tickets/:id/messages` | `POST /api/tickets/:id/messages` (envia texto via Evolution API v2 + salva + tempo real)
* `POST /api/tickets/:id/media` (`multipart/form-data` — envia imagens, áudios gravados e PDFs/documentos via `/message/sendMedia` e `/message/sendWhatsAppAudio`)
* `POST /api/tickets/:id/auto-assign` — Dispara distribuição Round-Robin para um ticket em espera
* `GET/PATCH /api/automation/settings` — Configura Bot de Triagem por Setor (URA) e Distribuição Automática Round-Robin
* `GET /api/analytics/overview?days=7|14|30` — Métricas de SLA (FRT, TMA), volume diário, setores, ranking de atendentes e conversão
* `GET /api/pipeline` | `POST/DELETE /api/pipeline/stages` | `POST/PATCH/DELETE /api/pipeline/deals` — Funil de Vendas Kanban com tempo real
* `GET/POST/PATCH /api/contacts` e `POST /api/contacts/:id/tickets`
* `GET/POST/PATCH/DELETE /api/sectors` e `/api/users`
* `GET/POST/DELETE /api/quick-replies` (atalhos `/` no chat)
* `GET /api/instance/status` | `GET /api/instance/qrcode` | `PATCH /api/instance/settings`
