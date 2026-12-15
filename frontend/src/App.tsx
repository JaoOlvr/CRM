import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { api } from './lib/api';
import { connectSocket, disconnectSocket, getSocket, isSocketDisabled } from './lib/socket';
import {
  ActiveNavTab,
  Contact,
  Message,
  MessageStatus,
  QuickReply,
  Sector,
  Ticket,
  TicketCounts,
  TicketStatus,
  User,
} from './types';
import { LoginPage } from './components/LoginPage';
import { SidebarNav } from './components/SidebarNav';
import { TicketList } from './components/TicketList';
import { ChatWindow } from './components/ChatWindow';
import { ContactCrmPanel } from './components/ContactCrmPanel';
import { TransferModal } from './components/TransferModal';
import { ContactsView } from './components/ContactsView';
import { TeamSectorsView } from './components/TeamSectorsView';
import { AutomationView } from './components/AutomationView';
import { InstanceSettingsView } from './components/InstanceSettingsView';
import { DashboardView } from './components/DashboardView';
import { PipelineKanbanView } from './components/PipelineKanbanView';

interface ToastItem {
  id: number;
  message: string;
  type: 'success' | 'error' | 'info';
}

const WorkspaceApp: React.FC = () => {
  const { user, tenant, token, loading, logout, updateTenant } = useAuth();

  const [activeNav, setActiveNav] = useState<ActiveNavTab>('chat');
  const [socketConnected, setSocketConnected] = useState(false);

  // Dados principais
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [counts, setCounts] = useState<TicketCounts>({ OPEN: 0, WAITING: 0, CLOSED: 0 });
  const [sectors, setSectors] = useState<Sector[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [quickReplies, setQuickReplies] = useState<QuickReply[]>([]);

  // Filtros de tickets
  const [activeStatus, setActiveStatus] = useState<TicketStatus>('OPEN');
  const [selectedSectorId, setSelectedSectorId] = useState<string>('');
  const [search, setSearch] = useState<string>('');
  const [loadingTickets, setLoadingTickets] = useState(false);

  // Conversa selecionada
  const [selectedTicket, setSelectedTicket] = useState<Ticket | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [contactHistory, setContactHistory] = useState<
    Array<{
      id: string;
      status: TicketStatus;
      createdAt: string;
      lastMessageAt: string;
      sector: { id: string; name: string; color: string } | null;
      user: { id: string; name: string } | null;
    }>
  >([]);
  const [contactDeals, setContactDeals] = useState<
    Array<{
      id: string;
      title: string;
      value: number;
      stage: { id: string; name: string; color: string; isWon: boolean; isLost: boolean };
      user: { id: string; name: string } | null;
    }>
  >([]);
  const [showCrmPanel, setShowCrmPanel] = useState(true);
  const [showTransferModal, setShowTransferModal] = useState(false);

  // Toasts
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  // Refs para callbacks do Socket.io sem stale closure
  const selectedTicketIdRef = useRef<string | null>(null);
  const filtersRef = useRef({ activeStatus, selectedSectorId, search });

  useEffect(() => {
    selectedTicketIdRef.current = selectedTicket?.id ?? null;
  }, [selectedTicket?.id]);

  useEffect(() => {
    filtersRef.current = { activeStatus, selectedSectorId, search };
  }, [activeStatus, selectedSectorId, search]);

  const notify = useCallback((message: string, type: 'success' | 'error' | 'info' = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  }, []);

  const fetchMetadata = useCallback(async () => {
    try {
      const [sectorsRes, usersRes, qrRes] = await Promise.all([
        api.listSectors(),
        api.listUsers(),
        api.listQuickReplies(),
      ]);
      setSectors(sectorsRes.sectors);
      setUsers(usersRes.users);
      setQuickReplies(qrRes.quickReplies);
    } catch (err) {
      console.error('Erro ao carregar metadados:', err);
    }
  }, []);

  const fetchTickets = useCallback(
    async (overrides?: { status?: TicketStatus; sectorId?: string; search?: string }) => {
      setLoadingTickets(true);
      try {
        const currentFilters = {
          status: overrides?.status ?? filtersRef.current.activeStatus,
          sectorId: overrides?.sectorId ?? filtersRef.current.selectedSectorId,
          search: overrides?.search ?? filtersRef.current.search,
        };
        const res = await api.listTickets({
          status: currentFilters.status,
          sectorId: currentFilters.sectorId || undefined,
          search: currentFilters.search || undefined,
        });
        setTickets(res.tickets);
        setCounts(res.counts);
      } catch (err) {
        console.error('Erro ao listar tickets:', err);
      } finally {
        setLoadingTickets(false);
      }
    },
    []
  );

  const loadSelectedTicketData = useCallback(async (ticket: Ticket) => {
    setSelectedTicket(ticket);
    setLoadingMessages(true);
    try {
      const [messagesRes, detailRes] = await Promise.all([
        api.listMessages(ticket.id),
        api.getTicketDetail(ticket.id),
      ]);
      setMessages(messagesRes.messages);
      setSelectedTicket(detailRes.ticket);
      setContactHistory(detailRes.contactTickets);
      setContactDeals(detailRes.contactDeals ?? []);

      if (ticket.status === 'OPEN' && ticket.unreadCount > 0) {
        await api.markTicketRead(ticket.id);
      }
    } catch (err) {
      console.error('Erro ao carregar mensagens:', err);
    } finally {
      setLoadingMessages(false);
    }
  }, []);

  // Carrega metadados quando autenticado
  useEffect(() => {
    if (!token) return;
    fetchMetadata();
  }, [token, fetchMetadata]);

  // Recarrega tickets quando mudam os filtros
  useEffect(() => {
    if (!token) return;
    const timer = setTimeout(() => {
      fetchTickets({ status: activeStatus, sectorId: selectedSectorId, search });
    }, 150);
    return () => clearTimeout(timer);
  }, [token, activeStatus, selectedSectorId, search, fetchTickets]);

  // Conexão Socket.io isolada por Tenant
  useEffect(() => {
    if (!token) {
      disconnectSocket();
      setSocketConnected(false);
      return;
    }

    const socket = connectSocket(token);
    if (!socket) {
      setSocketConnected(true); // Modo sincronização HTTP ativa (Vercel Serverless)
      return;
    }

    socket.on('connect', () => setSocketConnected(true));
    socket.on('disconnect', () => setSocketConnected(false));
    socket.on('connect_error', () => setSocketConnected(false));

    socket.on('new_message', (payload: { ticketId: string; message: Message; ticket: Ticket }) => {
      if (selectedTicketIdRef.current === payload.ticketId) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === payload.message.id)) return prev;
          return [...prev, payload.message];
        });
        setSelectedTicket(payload.ticket);
      }
    });

    socket.on('ticket_updated', (payload: { ticket: Ticket; isNew?: boolean; action?: string }) => {
      if (selectedTicketIdRef.current === payload.ticket.id) {
        setSelectedTicket(payload.ticket);
      }
      if (payload.isNew && payload.ticket.status === 'WAITING') {
        notify(`Novo atendimento na fila: ${payload.ticket.contact.name}`, 'info');
      }
      // Recarrega a lista e contadores respeitando os filtros ativos
      fetchTickets();
    });

    socket.on(
      'message_updated',
      (payload: { ticketId: string; messageId: string; status: MessageStatus }) => {
        if (selectedTicketIdRef.current === payload.ticketId) {
          setMessages((prev) =>
            prev.map((m) => (m.id === payload.messageId ? { ...m, status: payload.status } : m))
          );
        }
      }
    );

    socket.on('contact_updated', (payload: { contact: Contact }) => {
      setTickets((prev) =>
        prev.map((t) =>
          t.contactId === payload.contact.id ? { ...t, contact: payload.contact } : t
        )
      );
      setSelectedTicket((prev) =>
        prev && prev.contactId === payload.contact.id ? { ...prev, contact: payload.contact } : prev
      );
    });

    socket.on('user_status', (payload: { userId: string; isOnline: boolean }) => {
      setUsers((prev) =>
        prev.map((u) => (u.id === payload.userId ? { ...u, isOnline: payload.isOnline } : u))
      );
    });

    return () => {
      socket.removeAllListeners();
      disconnectSocket();
      setSocketConnected(false);
    };
  }, [token, fetchTickets, notify]);

  // Polling inteligente automático (4s) quando WebSocket não está disponível (ex.: Vercel Serverless)
  useEffect(() => {
    if (!token) return;

    const timer = window.setInterval(async () => {
      // Só faz polling se o WebSocket não estiver conectado (ex.: backend rodando na Vercel Serverless)
      if (!isSocketDisabled() && getSocket()?.connected) {
        return;
      }

      try {
        const res = await api.listTickets({
          status: filtersRef.current.activeStatus,
          sectorId: filtersRef.current.selectedSectorId || undefined,
          search: filtersRef.current.search || undefined,
        });
        setTickets(res.tickets);
        setCounts(res.counts);

        const currentId = selectedTicketIdRef.current;
        if (currentId) {
          const msgsRes = await api.listMessages(currentId);
          setMessages(msgsRes.messages);
        }
      } catch {
        // Silencioso no polling em background
      }
    }, 4000);

    return () => window.clearInterval(timer);
  }, [token, socketConnected]);

  const handleSendMessage = async (content: string) => {
    if (!selectedTicket) return;
    try {
      const res = await api.sendMessage(selectedTicket.id, content);
      setMessages((prev) => {
        if (prev.some((m) => m.id === res.message.id)) return prev;
        return [...prev, res.message];
      });
      setSelectedTicket(res.ticket);
      if (res.warning) {
        notify(res.warning, 'info');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao enviar mensagem', 'error');
      throw err;
    }
  };

  const handleSendMedia = async (file: File, caption?: string) => {
    if (!selectedTicket) return;
    try {
      const res = await api.sendMedia(selectedTicket.id, file, caption);
      setMessages((prev) => {
        if (prev.some((m) => m.id === res.message.id)) return prev;
        return [...prev, res.message];
      });
      setSelectedTicket(res.ticket);
      if (res.warning) {
        notify(res.warning, 'info');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao enviar mídia', 'error');
      throw err;
    }
  };

  const handleAutoAssignTicket = async () => {
    if (!selectedTicket) return;
    try {
      const res = await api.autoAssignTicket(selectedTicket.id);
      setSelectedTicket(res.ticket);
      setActiveStatus('OPEN');
      notify(
        `Ticket distribuído automaticamente para ${res.ticket.user?.name ?? 'agente online'}!`,
        'success'
      );
      fetchTickets({ status: 'OPEN' });
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Não foi possível distribuir automaticamente',
        'error'
      );
    }
  };

  const handleAcceptTicket = async () => {
    if (!selectedTicket) return;
    try {
      const res = await api.acceptTicket(selectedTicket.id);
      setSelectedTicket(res.ticket);
      setActiveStatus('OPEN');
      notify(`Você assumiu o atendimento de ${res.ticket.contact.name}`, 'success');
      fetchTickets({ status: 'OPEN' });
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Não foi possível assumir o atendimento', 'error');
    }
  };

  const handleTransferTicket = async (payload: {
    sectorId: string | null;
    userId: string | null;
    moveToQueue: boolean;
  }) => {
    if (!selectedTicket) return;
    try {
      const res = await api.transferTicket(selectedTicket.id, payload);
      setSelectedTicket(res.ticket);
      notify('Atendimento transferido com sucesso!', 'success');
      fetchTickets();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao transferir atendimento', 'error');
    }
  };

  const handleCloseTicket = async () => {
    if (!selectedTicket) return;
    try {
      const res = await api.closeTicket(selectedTicket.id);
      setSelectedTicket(res.ticket);
      notify('Atendimento finalizado.', 'info');
      fetchTickets();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao finalizar atendimento', 'error');
    }
  };

  const handleReopenTicket = async () => {
    if (!selectedTicket) return;
    try {
      const res = await api.reopenTicket(selectedTicket.id);
      setSelectedTicket(res.ticket);
      setActiveStatus('OPEN');
      notify('Atendimento reaberto!', 'success');
      fetchTickets({ status: 'OPEN' });
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao reabrir atendimento', 'error');
    }
  };

  const handleSaveContact = async (
    contactId: string,
    payload: { name?: string; phone?: string; notes?: string | null; tags?: string[] }
  ) => {
    try {
      const res = await api.updateContact(contactId, payload);
      setSelectedTicket((prev) =>
        prev && prev.contactId === contactId ? { ...prev, contact: res.contact } : prev
      );
      setTickets((prev) =>
        prev.map((t) => (t.contactId === contactId ? { ...t, contact: res.contact } : t))
      );
      return res.contact;
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao atualizar contato', 'error');
      throw err;
    }
  };

  const handleQuickCreateDeal = async (payload: {
    contactId: string;
    title: string;
    value: number;
  }) => {
    try {
      const pipe = await api.getPipeline();
      const firstStage = pipe.stages[0];
      if (!firstStage) {
        notify('Nenhuma etapa de funil configurada.', 'error');
        return;
      }
      const res = await api.createDeal({
        contactId: payload.contactId,
        stageId: firstStage.id,
        title: payload.title,
        value: payload.value,
      });
      setContactDeals((prev) => [
        {
          id: res.deal.id,
          title: res.deal.title,
          value: res.deal.value,
          stage: res.deal.stage,
          user: res.deal.user ? { id: res.deal.user.id, name: res.deal.user.name } : null,
        },
        ...prev,
      ]);
      notify(`Negócio "${res.deal.title}" criado em ${firstStage.name}!`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao criar negócio', 'error');
      throw err;
    }
  };

  const handleOpenTicketFromContacts = (ticket: Ticket) => {
    setActiveNav('chat');
    setActiveStatus(ticket.status);
    loadSelectedTicketData(ticket);
    fetchTickets({ status: ticket.status });
  };

  if (loading) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-slate-950 text-emerald-400 text-sm font-medium">
        Carregando BeeChat CRM...
      </div>
    );
  }

  if (!user || !tenant) {
    return <LoginPage />;
  }

  return (
    <div className="h-screen w-screen flex overflow-hidden bg-slate-100">
      {/* 1. Barra Lateral Esquerda (Navegação) */}
      <SidebarNav
        activeTab={activeNav}
        onChangeTab={setActiveNav}
        user={user}
        tenant={tenant}
        socketConnected={socketConnected}
        waitingCount={counts.WAITING}
        onLogout={logout}
      />

      {/* Conteúdo Principal */}
      {activeNav === 'chat' && (
        <div className="flex-1 flex min-w-0 h-full">
          {/* 2. Coluna de Lista de Tickets */}
          <TicketList
            tickets={tickets}
            counts={counts}
            sectors={sectors}
            activeStatus={activeStatus}
            onChangeStatus={setActiveStatus}
            selectedSectorId={selectedSectorId}
            onChangeSectorId={setSelectedSectorId}
            search={search}
            onChangeSearch={setSearch}
            selectedTicketId={selectedTicket?.id ?? null}
            onSelectTicket={loadSelectedTicketData}
            loading={loadingTickets}
          />

          {/* 3. Área Central (Janela de Chat) */}
          <ChatWindow
            ticket={selectedTicket}
            messages={messages}
            loadingMessages={loadingMessages}
            quickReplies={quickReplies}
            showCrmPanel={showCrmPanel}
            onToggleCrmPanel={() => setShowCrmPanel((prev) => !prev)}
            onSendMessage={handleSendMessage}
            onSendMedia={handleSendMedia}
            onAcceptTicket={handleAcceptTicket}
            onAutoAssignTicket={handleAutoAssignTicket}
            onOpenTransfer={() => setShowTransferModal(true)}
            onCloseTicket={handleCloseTicket}
            onReopenTicket={handleReopenTicket}
          />

          {/* 4. Painel Direito (CRM do Lead) */}
          {selectedTicket && showCrmPanel && (
            <ContactCrmPanel
              ticket={selectedTicket}
              contactHistory={contactHistory}
              contactDeals={contactDeals}
              onQuickCreateDeal={handleQuickCreateDeal}
              onOpenPipeline={() => setActiveNav('pipeline')}
              onSaveContact={handleSaveContact}
            />
          )}
        </div>
      )}

      {activeNav === 'pipeline' && (
        <PipelineKanbanView
          currentUser={user}
          users={users}
          onOpenTicket={handleOpenTicketFromContacts}
          onNotify={notify}
        />
      )}

      {activeNav === 'dashboard' && <DashboardView onNotify={notify} />}

      {activeNav === 'contacts' && (
        <ContactsView onOpenTicket={handleOpenTicketFromContacts} onNotify={notify} />
      )}

      {activeNav === 'team' && (
        <TeamSectorsView
          currentUser={user}
          sectors={sectors}
          users={users}
          quickReplies={quickReplies}
          onRefresh={fetchMetadata}
          onNotify={notify}
        />
      )}

      {activeNav === 'automation' && (
        <AutomationView currentUser={user} onNotify={notify} />
      )}

      {activeNav === 'instance' && (
        <InstanceSettingsView
          tenant={tenant}
          currentUser={user}
          onUpdateTenant={updateTenant}
          onNotify={notify}
        />
      )}

      {/* Modal de Transferência */}
      {showTransferModal && selectedTicket && (
        <TransferModal
          ticket={selectedTicket}
          sectors={sectors}
          users={users}
          onClose={() => setShowTransferModal(false)}
          onConfirm={handleTransferTicket}
        />
      )}

      {/* Notificações Toast */}
      {toasts.length > 0 && (
        <div className="fixed bottom-4 right-4 z-50 space-y-2 max-w-sm">
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`px-4 py-3 rounded-xl shadow-lg text-xs font-semibold border backdrop-blur ${
                toast.type === 'success'
                  ? 'bg-emerald-600 text-white border-emerald-500'
                  : toast.type === 'error'
                    ? 'bg-rose-600 text-white border-rose-500'
                    : 'bg-slate-900 text-white border-slate-700'
              }`}
            >
              {toast.message}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export function App() {
  return (
    <AuthProvider>
      <WorkspaceApp />
    </AuthProvider>
  );
}

export default App;
