import React, { useEffect, useState } from 'react';
import {
  Phone,
  Tag,
  Plus,
  X,
  Save,
  StickyNote,
  History,
  Check,
  User as UserIcon,
  Briefcase,
  ArrowUpRight,
} from 'lucide-react';
import { Contact, Ticket, TicketStatus } from '../types';
import {
  formatCurrencyBRL,
  formatPhone,
  formatRelativeDate,
  getInitials,
  getTagColorClass,
} from '../lib/format';

interface ContactHistoryItem {
  id: string;
  status: TicketStatus;
  createdAt: string;
  lastMessageAt: string;
  sector: { id: string; name: string; color: string } | null;
  user: { id: string; name: string } | null;
}

interface ContactDealItem {
  id: string;
  title: string;
  value: number;
  stage: { id: string; name: string; color: string; isWon: boolean; isLost: boolean };
  user: { id: string; name: string } | null;
}

interface ContactCrmPanelProps {
  ticket: Ticket;
  contactHistory: ContactHistoryItem[];
  contactDeals: ContactDealItem[];
  onQuickCreateDeal: (payload: { contactId: string; title: string; value: number }) => Promise<void>;
  onOpenPipeline: () => void;
  onSaveContact: (
    contactId: string,
    payload: { name?: string; phone?: string; notes?: string | null; tags?: string[] }
  ) => Promise<Contact>;
}

const PRESET_TAGS = ['Lead Quente', 'VIP', 'Proposta Enviada', 'Suporte', 'Cliente', 'Agendamento'];

const STATUS_LABELS: Record<TicketStatus, { label: string; cls: string }> = {
  OPEN: { label: 'Em Atendimento', cls: 'bg-emerald-100 text-emerald-800' },
  WAITING: { label: 'Aguardando', cls: 'bg-amber-100 text-amber-800' },
  CLOSED: { label: 'Finalizado', cls: 'bg-slate-100 text-slate-600' },
};

export const ContactCrmPanel: React.FC<ContactCrmPanelProps> = ({
  ticket,
  contactHistory,
  contactDeals,
  onQuickCreateDeal,
  onOpenPipeline,
  onSaveContact,
}) => {
  const { contact } = ticket;
  const [name, setName] = useState(contact.name);
  const [phone, setPhone] = useState(contact.phone);
  const [notes, setNotes] = useState(contact.notes ?? '');
  const [tags, setTags] = useState<string[]>(contact.tags ?? []);
  const [newTag, setNewTag] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState(false);

  // Formulário rápido de Negócio no Funil
  const [showDealForm, setShowDealForm] = useState(false);
  const [quickDealTitle, setQuickDealTitle] = useState('');
  const [quickDealValue, setQuickDealValue] = useState('');
  const [creatingDeal, setCreatingDeal] = useState(false);

  useEffect(() => {
    setName(contact.name);
    setPhone(contact.phone);
    setNotes(contact.notes ?? '');
    setTags(contact.tags ?? []);
    setSavedFeedback(false);
  }, [contact.id, contact.name, contact.phone, contact.notes, contact.tags]);

  const persist = async (nextPayload: {
    name?: string;
    phone?: string;
    notes?: string | null;
    tags?: string[];
  }) => {
    setSaving(true);
    try {
      await onSaveContact(contact.id, nextPayload);
      setSavedFeedback(true);
      setTimeout(() => setSavedFeedback(false), 2000);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    await persist({ name: name.trim(), phone: phone.trim(), notes });
  };

  const handleAddTag = async (tagValue: string) => {
    const clean = tagValue.trim();
    if (!clean || tags.includes(clean)) {
      setNewTag('');
      return;
    }
    const updated = [...tags, clean];
    setTags(updated);
    setNewTag('');
    await persist({ tags: updated });
  };

  const handleRemoveTag = async (tagToRemove: string) => {
    const updated = tags.filter((t) => t !== tagToRemove);
    setTags(updated);
    await persist({ tags: updated });
  };

  return (
    <aside className="hidden xl:flex w-[300px] shrink-0 bg-white border-l border-slate-200 flex-col h-full overflow-y-auto">
      {/* Cabeçalho do Lead */}
      <div className="p-5 border-b border-slate-200 flex flex-col items-center text-center">
        {contact.profilePicUrl ? (
          <img
            src={contact.profilePicUrl}
            alt={contact.name}
            className="w-16 h-16 rounded-full object-cover border-2 border-emerald-100 mb-2.5"
          />
        ) : (
          <div className="w-16 h-16 rounded-full bg-gradient-to-br from-emerald-500 to-teal-600 text-white font-bold text-lg flex items-center justify-center mb-2.5 shadow-sm">
            {getInitials(contact.name)}
          </div>
        )}
        <h3 className="font-bold text-slate-800 text-sm">{contact.name}</h3>
        <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
          <Phone className="w-3 h-3" />
          {formatPhone(contact.phone)}
        </p>
        <span
          className={`mt-2.5 text-[10px] font-bold px-2.5 py-0.5 rounded-full ${STATUS_LABELS[ticket.status].cls}`}
        >
          {STATUS_LABELS[ticket.status].label}
        </span>
      </div>

      {/* Dados cadastrais + Anotações */}
      <form onSubmit={handleSaveDetails} className="p-4 border-b border-slate-200 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
            <UserIcon className="w-3.5 h-3.5" />
            Dados do Lead
          </span>
          {savedFeedback && (
            <span className="text-[11px] font-semibold text-emerald-600 flex items-center gap-1">
              <Check className="w-3 h-3" /> Salvo
            </span>
          )}
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-500 mb-1">Nome</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full text-xs px-2.5 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-500"
          />
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-500 mb-1">WhatsApp</label>
          <input
            type="text"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="w-full text-xs px-2.5 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-500 font-mono"
          />
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-500 mb-1 flex items-center gap-1">
            <StickyNote className="w-3 h-3" /> Anotações Internas
          </label>
          <textarea
            rows={4}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Registre observações comerciais, interesse, contexto do cliente..."
            className="w-full text-xs px-2.5 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-500 resize-none"
          />
        </div>

        <button
          type="submit"
          disabled={saving}
          className="w-full py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition"
        >
          <Save className="w-3.5 h-3.5" />
          {saving ? 'Salvando...' : 'Salvar Dados do CRM'}
        </button>
      </form>

      {/* Etiquetas (Tags coloridas) */}
      <div className="p-4 border-b border-slate-200 space-y-2.5">
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
          <Tag className="w-3.5 h-3.5" />
          Etiquetas
        </span>

        <div className="flex flex-wrap gap-1.5">
          {tags.length === 0 ? (
            <span className="text-xs text-slate-400 italic">Nenhuma etiqueta adicionada</span>
          ) : (
            tags.map((tag) => (
              <span
                key={tag}
                className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full border ${getTagColorClass(tag)}`}
              >
                {tag}
                <button
                  type="button"
                  onClick={() => handleRemoveTag(tag)}
                  className="hover:opacity-70"
                  title="Remover etiqueta"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))
          )}
        </div>

        <div className="flex gap-1.5">
          <input
            type="text"
            value={newTag}
            onChange={(e) => setNewTag(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddTag(newTag);
              }
            }}
            placeholder="Nova etiqueta..."
            className="flex-1 text-xs px-2.5 py-1.5 border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-500"
          />
          <button
            type="button"
            onClick={() => handleAddTag(newTag)}
            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white"
            title="Adicionar etiqueta"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Sugestões rápidas de etiquetas */}
        <div className="flex flex-wrap gap-1 pt-1">
          {PRESET_TAGS.filter((t) => !tags.includes(t)).map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => handleAddTag(preset)}
              className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 transition"
            >
              + {preset}
            </button>
          ))}
        </div>
      </div>

      {/* Negócios no Funil (Pipeline CRM) */}
      <div className="p-4 border-b border-slate-200 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
            <Briefcase className="w-3.5 h-3.5" />
            Funil de Vendas ({contactDeals.length})
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setShowDealForm((prev) => !prev)}
              className="text-[11px] font-semibold text-emerald-700 hover:text-emerald-800 px-1.5 py-0.5 rounded hover:bg-emerald-50"
            >
              + Negócio
            </button>
            <button
              type="button"
              onClick={onOpenPipeline}
              title="Abrir quadro Kanban"
              className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {showDealForm && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!quickDealTitle.trim()) return;
              setCreatingDeal(true);
              try {
                await onQuickCreateDeal({
                  contactId: contact.id,
                  title: quickDealTitle.trim(),
                  value: Number(quickDealValue.replace(',', '.')) || 0,
                });
                setQuickDealTitle('');
                setQuickDealValue('');
                setShowDealForm(false);
              } finally {
                setCreatingDeal(false);
              }
            }}
            className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2"
          >
            <input
              required
              value={quickDealTitle}
              onChange={(e) => setQuickDealTitle(e.target.value)}
              placeholder="Título (ex: Plano Pro)"
              className="w-full text-xs px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-500"
            />
            <div className="flex gap-1.5">
              <input
                type="number"
                step="0.01"
                min="0"
                value={quickDealValue}
                onChange={(e) => setQuickDealValue(e.target.value)}
                placeholder="Valor R$"
                className="flex-1 text-xs px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-500"
              />
              <button
                type="submit"
                disabled={creatingDeal}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-60"
              >
                {creatingDeal ? '...' : 'Criar'}
              </button>
            </div>
          </form>
        )}

        {contactDeals.length === 0 ? (
          <p className="text-xs text-slate-400 italic">Nenhuma oportunidade vinculada</p>
        ) : (
          <div className="space-y-2">
            {contactDeals.map((deal) => (
              <div
                key={deal.id}
                className="p-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800 truncate">
                    {deal.title}
                  </span>
                  <span className="text-xs font-bold text-emerald-700 shrink-0">
                    {formatCurrencyBRL(deal.value)}
                  </span>
                </div>
                <span
                  className="inline-block text-[10px] font-bold px-2 py-0.5 rounded-full text-white"
                  style={{ backgroundColor: deal.stage.color }}
                >
                  {deal.stage.name}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Histórico de Atendimentos */}
      <div className="p-4 space-y-2.5">
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
          <History className="w-3.5 h-3.5" />
          Histórico de Tickets ({contactHistory.length})
        </span>

        <div className="space-y-2">
          {contactHistory.map((item) => (
            <div
              key={item.id}
              className={`p-2.5 rounded-xl border text-xs ${
                item.id === ticket.id
                  ? 'border-emerald-200 bg-emerald-50/50'
                  : 'border-slate-100 bg-slate-50/60'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${STATUS_LABELS[item.status].cls}`}>
                  {STATUS_LABELS[item.status].label}
                </span>
                <span className="text-[10px] text-slate-400">
                  {formatRelativeDate(item.lastMessageAt)}
                </span>
              </div>
              <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-600">
                <span>{item.sector?.name ?? 'Fila Geral'}</span>
                <span className="text-slate-400">{item.user?.name ?? 'Sem atendente'}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </aside>
  );
};
