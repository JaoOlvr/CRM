import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Kanban,
  Plus,
  Search,
  MessageSquare,
  Trash2,
  Pencil,
  X,
  GripVertical,
  Phone,
  TrendingUp,
} from 'lucide-react';
import { api } from '../lib/api';
import { getSocket } from '../lib/socket';
import { Contact, Deal, PipelineStage, Ticket, User } from '../types';
import { formatCurrencyBRL, formatPhone, getInitials, getTagColorClass } from '../lib/format';

interface PipelineKanbanViewProps {
  currentUser: User;
  users: User[];
  onOpenTicket: (ticket: Ticket) => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const STAGE_COLORS = ['#64748B', '#3B82F6', '#8B5CF6', '#F59E0B', '#10B981', '#EF4444', '#EC4899'];

export const PipelineKanbanView: React.FC<PipelineKanbanViewProps> = ({
  currentUser,
  users,
  onOpenTicket,
  onNotify,
}) => {
  const isAdmin = currentUser.role === 'ADMIN';
  const [stages, setStages] = useState<PipelineStage[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [filterUserId, setFilterUserId] = useState('');

  // Drag-and-drop state
  const [draggedDealId, setDraggedDealId] = useState<string | null>(null);
  const [dragOverStageId, setDragOverStageId] = useState<string | null>(null);

  // Modal Criar/Editar Negócio
  const [dealModalOpen, setDealModalOpen] = useState(false);
  const [editingDeal, setEditingDeal] = useState<Deal | null>(null);
  const [dealTitle, setDealTitle] = useState('');
  const [dealValue, setDealValue] = useState('0');
  const [dealContactId, setDealContactId] = useState('');
  const [dealStageId, setDealStageId] = useState('');
  const [dealUserId, setDealUserId] = useState(currentUser.id);
  const [dealNotes, setDealNotes] = useState('');
  const [savingDeal, setSavingDeal] = useState(false);

  // Modal Nova Etapa (Admin)
  const [stageModalOpen, setStageModalOpen] = useState(false);
  const [newStageName, setNewStageName] = useState('');
  const [newStageColor, setNewStageColor] = useState('#3B82F6');
  const [newStageKind, setNewStageKind] = useState<'normal' | 'won' | 'lost'>('normal');
  const [savingStage, setSavingStage] = useState(false);

  const loadPipeline = useCallback(async () => {
    setLoading(true);
    try {
      const [pipeRes, contactsRes] = await Promise.all([api.getPipeline(), api.listContacts()]);
      setStages(pipeRes.stages);
      setContacts(contactsRes.contacts);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao carregar funil de vendas', 'error');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    loadPipeline();
  }, [loadPipeline]);

  // Atualização em tempo real via Socket.io quando outro colega move/cria negócios
  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;

    const handleUpdate = () => {
      api
        .getPipeline()
        .then((res) => setStages(res.stages))
        .catch(() => undefined);
    };

    socket.on('pipeline_updated', handleUpdate);
    return () => {
      socket.off('pipeline_updated', handleUpdate);
    };
  }, []);

  const filteredStages = useMemo(() => {
    const q = search.trim().toLowerCase();
    return stages.map((stage) => ({
      ...stage,
      deals: stage.deals.filter((deal) => {
        if (filterUserId && deal.userId !== filterUserId) return false;
        if (!q) return true;
        return (
          deal.title.toLowerCase().includes(q) ||
          deal.contact.name.toLowerCase().includes(q) ||
          deal.contact.phone.includes(q.replace(/\D/g, '') || q)
        );
      }),
    }));
  }, [stages, search, filterUserId]);

  const totals = useMemo(() => {
    let openValue = 0;
    let wonValue = 0;
    let totalDeals = 0;
    for (const s of filteredStages) {
      for (const d of s.deals) {
        totalDeals += 1;
        if (s.isWon) wonValue += d.value;
        else if (!s.isLost) openValue += d.value;
      }
    }
    return { openValue, wonValue, totalDeals };
  }, [filteredStages]);

  const openCreateDeal = (defaultStageId?: string) => {
    setEditingDeal(null);
    setDealTitle('');
    setDealValue('0');
    setDealContactId(contacts[0]?.id ?? '');
    setDealStageId(defaultStageId ?? stages[0]?.id ?? '');
    setDealUserId(currentUser.id);
    setDealNotes('');
    setDealModalOpen(true);
  };

  const openEditDeal = (deal: Deal) => {
    setEditingDeal(deal);
    setDealTitle(deal.title);
    setDealValue(String(deal.value));
    setDealContactId(deal.contactId);
    setDealStageId(deal.stageId);
    setDealUserId(deal.userId ?? '');
    setDealNotes(deal.notes ?? '');
    setDealModalOpen(true);
  };

  const handleSaveDeal = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingDeal(true);
    try {
      const numericValue = Number(dealValue.replace(',', '.')) || 0;
      if (editingDeal) {
        await api.updateDeal(editingDeal.id, {
          title: dealTitle,
          value: numericValue,
          stageId: dealStageId,
          userId: dealUserId || null,
          notes: dealNotes || null,
        });
        onNotify('Negócio atualizado!', 'success');
      } else {
        await api.createDeal({
          contactId: dealContactId,
          stageId: dealStageId,
          userId: dealUserId || null,
          title: dealTitle,
          value: numericValue,
          notes: dealNotes || null,
        });
        onNotify('Oportunidade adicionada ao funil!', 'success');
      }
      setDealModalOpen(false);
      await loadPipeline();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao salvar oportunidade', 'error');
    } finally {
      setSavingDeal(false);
    }
  };

  const handleDeleteDeal = async (deal: Deal) => {
    try {
      await api.deleteDeal(deal.id);
      setStages((prev) =>
        prev.map((s) => ({ ...s, deals: s.deals.filter((d) => d.id !== deal.id) }))
      );
      onNotify('Oportunidade removida.', 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao excluir negócio', 'error');
    }
  };

  const handleDropOnStage = async (targetStageId: string) => {
    setDragOverStageId(null);
    if (!draggedDealId) return;

    const dealId = draggedDealId;
    setDraggedDealId(null);

    const sourceStage = stages.find((s) => s.deals.some((d) => d.id === dealId));
    if (!sourceStage || sourceStage.id === targetStageId) return;

    const movingDeal = sourceStage.deals.find((d) => d.id === dealId);
    if (!movingDeal) return;

    const targetStage = stages.find((s) => s.id === targetStageId);
    if (!targetStage) return;

    // Atualização otimista imediata no Kanban
    setStages((prev) =>
      prev.map((s) => {
        if (s.id === sourceStage.id) {
          return { ...s, deals: s.deals.filter((d) => d.id !== dealId) };
        }
        if (s.id === targetStageId) {
          const updatedDeal: Deal = {
            ...movingDeal,
            stageId: targetStageId,
            stage: {
              id: targetStage.id,
              tenantId: targetStage.tenantId,
              name: targetStage.name,
              color: targetStage.color,
              order: targetStage.order,
              isWon: targetStage.isWon,
              isLost: targetStage.isLost,
            },
          };
          return { ...s, deals: [updatedDeal, ...s.deals] };
        }
        return s;
      })
    );

    try {
      await api.updateDeal(dealId, { stageId: targetStageId });
      onNotify(`"${movingDeal.title}" movido para ${targetStage.name}`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao mover card', 'error');
      await loadPipeline();
    }
  };

  const handleOpenChat = async (contactId: string) => {
    try {
      const res = await api.startTicketForContact(contactId);
      onOpenTicket(res.ticket);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao abrir chat do contato', 'error');
    }
  };

  const handleCreateStage = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingStage(true);
    try {
      await api.createPipelineStage({
        name: newStageName,
        color: newStageColor,
        isWon: newStageKind === 'won',
        isLost: newStageKind === 'lost',
      });
      setStageModalOpen(false);
      setNewStageName('');
      await loadPipeline();
      onNotify('Etapa criada no funil!', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao criar etapa', 'error');
    } finally {
      setSavingStage(false);
    }
  };

  const handleDeleteStage = async (stage: PipelineStage) => {
    try {
      await api.deletePipelineStage(stage.id);
      await loadPipeline();
      onNotify(`Etapa "${stage.name}" removida.`, 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao excluir etapa', 'error');
    }
  };

  return (
    <div className="flex-1 bg-slate-50 h-full flex flex-col overflow-hidden">
      {/* Cabeçalho + Filtros + Resumo Financeiro */}
      <header className="shrink-0 bg-white border-b border-slate-200 px-6 py-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-lg font-bold text-slate-800 flex items-center gap-2">
              <Kanban className="w-5 h-5 text-emerald-600" />
              Funil de Vendas (Pipeline CRM)
            </h1>
            <p className="text-xs text-slate-500">
              Arraste os cards entre etapas para atualizar o estágio comercial e clique em Conversar para abrir o WhatsApp do lead.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {isAdmin && (
              <button
                onClick={() => setStageModalOpen(true)}
                className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition"
              >
                + Nova Etapa
              </button>
            )}
            <button
              onClick={() => openCreateDeal()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm transition"
            >
              <Plus className="w-4 h-4" />
              Novo Negócio
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 flex-wrap">
            <div className="relative w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar negócio, lead ou telefone..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-emerald-500"
              />
            </div>

            <select
              value={filterUserId}
              onChange={(e) => setFilterUserId(e.target.value)}
              className="text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-slate-700 focus:outline-none focus:border-emerald-500"
            >
              <option value="">Todos os responsáveis</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-3 text-xs">
            <div className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 font-semibold">
              {totals.totalDeals} oportunidade(s)
            </div>
            <div className="px-3 py-1.5 rounded-xl bg-blue-50 text-blue-800 font-semibold flex items-center gap-1.5">
              <TrendingUp className="w-3.5 h-3.5" />
              Em aberto: {formatCurrencyBRL(totals.openValue)}
            </div>
            <div className="px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-800 font-bold">
              Ganhos: {formatCurrencyBRL(totals.wonValue)}
            </div>
          </div>
        </div>
      </header>

      {/* Board Horizontal Kanban */}
      <div className="flex-1 overflow-x-auto overflow-y-hidden p-5">
        {loading && stages.length === 0 ? (
          <div className="h-full flex items-center justify-center text-sm text-slate-400">
            Carregando funil de vendas...
          </div>
        ) : (
          <div className="flex items-start gap-4 h-full min-w-max">
            {filteredStages.map((stage) => {
              const stageSum = stage.deals.reduce((acc, d) => acc + d.value, 0);
              const isDropTarget = dragOverStageId === stage.id;

              return (
                <div
                  key={stage.id}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (dragOverStageId !== stage.id) setDragOverStageId(stage.id);
                  }}
                  onDragLeave={() => {
                    if (dragOverStageId === stage.id) setDragOverStageId(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    handleDropOnStage(stage.id);
                  }}
                  className={`w-[300px] max-h-full flex flex-col rounded-2xl border transition ${
                    isDropTarget
                      ? 'bg-emerald-50/70 border-emerald-400 ring-2 ring-emerald-400/30'
                      : 'bg-slate-100/80 border-slate-200/80'
                  }`}
                >
                  {/* Cabeçalho da Coluna */}
                  <div className="p-3.5 border-b border-slate-200/70 bg-white/80 rounded-t-2xl">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-3 h-3 rounded-full shrink-0"
                          style={{ backgroundColor: stage.color }}
                        />
                        <h3 className="font-bold text-xs text-slate-800 truncate">{stage.name}</h3>
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-slate-200/80 text-slate-700">
                          {stage.deals.length}
                        </span>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => openCreateDeal(stage.id)}
                          title="Adicionar negócio nesta etapa"
                          className="p-1 rounded-lg text-slate-400 hover:text-emerald-600 hover:bg-emerald-50"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                        {isAdmin && stage.deals.length === 0 && (
                          <button
                            onClick={() => handleDeleteStage(stage)}
                            title="Remover etapa vazia"
                            className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <p className="text-[11px] font-bold text-slate-500 mt-1">
                      {formatCurrencyBRL(stageSum)}
                    </p>
                  </div>

                  {/* Lista de Cards */}
                  <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5 min-h-[120px]">
                    {stage.deals.length === 0 ? (
                      <div className="border border-dashed border-slate-300/80 rounded-xl p-4 text-center text-[11px] text-slate-400">
                        Arraste um negócio para cá
                      </div>
                    ) : (
                      stage.deals.map((deal) => (
                        <div
                          key={deal.id}
                          draggable
                          onDragStart={() => setDraggedDealId(deal.id)}
                          onDragEnd={() => {
                            setDraggedDealId(null);
                            setDragOverStageId(null);
                          }}
                          className={`bg-white rounded-xl p-3.5 border border-slate-200 shadow-sm cursor-grab active:cursor-grabbing hover:border-emerald-300 transition space-y-2.5 ${
                            draggedDealId === deal.id ? 'opacity-50 scale-[0.98]' : ''
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-start gap-1.5 min-w-0">
                              <GripVertical className="w-3.5 h-3.5 text-slate-300 shrink-0 mt-0.5" />
                              <h4 className="font-bold text-xs text-slate-800 leading-snug">
                                {deal.title}
                              </h4>
                            </div>
                            <div className="flex items-center gap-0.5 shrink-0">
                              <button
                                onClick={() => openEditDeal(deal)}
                                className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                                title="Editar negócio"
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                              <button
                                onClick={() => handleDeleteDeal(deal)}
                                className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                                title="Excluir negócio"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </div>

                          <div className="text-sm font-extrabold text-emerald-700">
                            {formatCurrencyBRL(deal.value)}
                          </div>

                          {/* Contato vinculado */}
                          <div className="flex items-center gap-2 pt-1 border-t border-slate-100">
                            <div className="w-7 h-7 rounded-full bg-slate-100 text-slate-700 text-[10px] font-bold flex items-center justify-center shrink-0">
                              {getInitials(deal.contact.name)}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-semibold text-slate-700 truncate">
                                {deal.contact.name}
                              </p>
                              <p className="text-[10px] text-slate-400 flex items-center gap-1 truncate">
                                <Phone className="w-2.5 h-2.5 shrink-0" />
                                {formatPhone(deal.contact.phone)}
                              </p>
                            </div>
                          </div>

                          {deal.contact.tags.length > 0 && (
                            <div className="flex flex-wrap gap-1">
                              {deal.contact.tags.slice(0, 3).map((tag) => (
                                <span
                                  key={tag}
                                  className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full border ${getTagColorClass(tag)}`}
                                >
                                  {tag}
                                </span>
                              ))}
                            </div>
                          )}

                          {/* Rodapé do Card: Responsável + Abrir Chat */}
                          <div className="flex items-center justify-between pt-1.5 border-t border-slate-100">
                            <span className="text-[10px] text-slate-500 truncate max-w-[130px]">
                              {deal.user ? `Resp.: ${deal.user.name.split(' ')[0]}` : 'Sem responsável'}
                            </span>

                            <button
                              onClick={() => handleOpenChat(deal.contact.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[11px] font-semibold transition"
                            >
                              <MessageSquare className="w-3 h-3" />
                              Chat
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal Criar / Editar Negócio */}
      {dealModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-bold text-slate-800 text-sm">
                {editingDeal ? 'Editar Oportunidade' : 'Nova Oportunidade no Funil'}
              </h3>
              <button
                onClick={() => setDealModalOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveDeal} className="p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Título do Negócio
                </label>
                <input
                  required
                  value={dealTitle}
                  onChange={(e) => setDealTitle(e.target.value)}
                  placeholder="Ex: Plano Enterprise — 10 Usuários"
                  className="w-full text-sm px-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:border-emerald-500"
                />
              </div>

              {!editingDeal && (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Contato / Lead
                  </label>
                  <select
                    required
                    value={dealContactId}
                    onChange={(e) => setDealContactId(e.target.value)}
                    className="w-full text-sm px-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:border-emerald-500"
                  >
                    <option value="">Selecione um contato...</option>
                    {contacts.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.phone})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Valor (R$)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={dealValue}
                    onChange={(e) => setDealValue(e.target.value)}
                    className="w-full text-sm px-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Etapa</label>
                  <select
                    required
                    value={dealStageId}
                    onChange={(e) => setDealStageId(e.target.value)}
                    className="w-full text-sm px-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:border-emerald-500"
                  >
                    {stages.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Responsável
                </label>
                <select
                  value={dealUserId}
                  onChange={(e) => setDealUserId(e.target.value)}
                  className="w-full text-sm px-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:border-emerald-500"
                >
                  <option value="">Sem responsável</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Observações Comerciais
                </label>
                <textarea
                  rows={3}
                  value={dealNotes}
                  onChange={(e) => setDealNotes(e.target.value)}
                  placeholder="Detalhes da negociação, próximos passos..."
                  className="w-full text-sm px-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:border-emerald-500 resize-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDealModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingDeal}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-60"
                >
                  {savingDeal ? 'Salvando...' : editingDeal ? 'Salvar Alterações' : 'Criar Negócio'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Nova Etapa (Admin) */}
      {stageModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-bold text-slate-800 text-sm">Nova Etapa do Funil</h3>
              <button
                onClick={() => setStageModalOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateStage} className="p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Nome</label>
                <input
                  required
                  value={newStageName}
                  onChange={(e) => setNewStageName(e.target.value)}
                  placeholder="Ex: Demonstração Agendada"
                  className="w-full text-sm px-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Tipo</label>
                <select
                  value={newStageKind}
                  onChange={(e) => setNewStageKind(e.target.value as 'normal' | 'won' | 'lost')}
                  className="w-full text-sm px-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:border-emerald-500"
                >
                  <option value="normal">Etapa Intermediária (Em Aberto)</option>
                  <option value="won">Etapa de Vitória (Fechado Ganho)</option>
                  <option value="lost">Etapa de Perda (Perdido)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">Cor</label>
                <div className="flex items-center gap-2">
                  {STAGE_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setNewStageColor(c)}
                      className={`w-6 h-6 rounded-full transition ${
                        newStageColor === c ? 'ring-2 ring-offset-2 ring-slate-800 scale-110' : ''
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setStageModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingStage}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white"
                >
                  {savingStage ? 'Criando...' : 'Criar Etapa'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
