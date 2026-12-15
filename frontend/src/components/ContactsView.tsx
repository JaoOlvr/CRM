import React, { useEffect, useState } from 'react';
import { Search, Plus, MessageSquare, Phone, Tag, X } from 'lucide-react';
import { api } from '../lib/api';
import { Contact, Ticket } from '../types';
import { formatPhone, getInitials, getTagColorClass } from '../lib/format';

interface ContactsViewProps {
  onOpenTicket: (ticket: Ticket) => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const ContactsView: React.FC<ContactsViewProps> = ({ onOpenTicket, onNotify }) => {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [creating, setCreating] = useState(false);

  const loadContacts = async (query = '') => {
    setLoading(true);
    try {
      const res = await api.listContacts(query);
      setContacts(res.contacts);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao listar contatos', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      loadContacts(search);
    }, 200);
    return () => clearTimeout(timer);
  }, [search]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await api.createContact({
        name: newName,
        phone: newPhone,
        notes: newNotes || undefined,
      });
      setContacts((prev) => [res.contact, ...prev]);
      setShowCreate(false);
      setNewName('');
      setNewPhone('');
      setNewNotes('');
      onNotify('Contato criado com sucesso!', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao criar contato', 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleStartChat = async (contact: Contact) => {
    try {
      const res = await api.startTicketForContact(contact.id);
      onOpenTicket(res.ticket);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao abrir conversa', 'error');
    }
  };

  return (
    <div className="flex-1 bg-slate-50 h-full overflow-y-auto p-6">
      <div className="max-w-5xl mx-auto space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-800">Contatos e Leads</h1>
            <p className="text-xs text-slate-500">
              Base de clientes isolada por empresa (Multi-Tenant). Clique em &ldquo;Conversar&rdquo; para iniciar um atendimento.
            </p>
          </div>
          <button
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm transition"
          >
            <Plus className="w-4 h-4" />
            Novo Contato
          </button>
        </div>

        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nome, telefone ou etiqueta..."
            className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500"
          />
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
          {loading ? (
            <div className="p-10 text-center text-sm text-slate-400">Carregando contatos...</div>
          ) : contacts.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-400">Nenhum contato encontrado.</div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4">Contato</th>
                  <th className="py-3 px-4">WhatsApp</th>
                  <th className="py-3 px-4">Etiquetas</th>
                  <th className="py-3 px-4">Tickets</th>
                  <th className="py-3 px-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {contacts.map((contact) => (
                  <tr key={contact.id} className="hover:bg-slate-50/70 transition">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-full bg-emerald-100 text-emerald-800 font-bold text-xs flex items-center justify-center shrink-0">
                          {getInitials(contact.name)}
                        </div>
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-800 truncate">{contact.name}</div>
                          {contact.notes && (
                            <div className="text-xs text-slate-400 truncate max-w-xs">
                              {contact.notes}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs font-mono text-slate-600">
                      <span className="inline-flex items-center gap-1.5">
                        <Phone className="w-3.5 h-3.5 text-slate-400" />
                        {formatPhone(contact.phone)}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap gap-1">
                        {contact.tags.length === 0 ? (
                          <span className="text-xs text-slate-400">—</span>
                        ) : (
                          contact.tags.map((tag) => (
                            <span
                              key={tag}
                              className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border ${getTagColorClass(tag)}`}
                            >
                              <Tag className="w-2.5 h-2.5" />
                              {tag}
                            </span>
                          ))
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-500">
                      {contact._count?.tickets ?? 0}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        onClick={() => handleStartChat(contact)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold transition"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        Conversar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Modal Criar Contato */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-bold text-slate-800 text-sm">Novo Contato</h3>
              <button onClick={() => setShowCreate(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Nome</label>
                <input
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Ex: Fernanda Lima"
                  className="w-full text-sm px-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  WhatsApp (DDI + DDD + Número)
                </label>
                <input
                  required
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  placeholder="5511999998888"
                  className="w-full text-sm px-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:border-emerald-500 font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Anotações</label>
                <textarea
                  rows={3}
                  value={newNotes}
                  onChange={(e) => setNewNotes(e.target.value)}
                  placeholder="Observações sobre o lead..."
                  className="w-full text-sm px-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:border-emerald-500 resize-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-60"
                >
                  {creating ? 'Salvando...' : 'Criar Contato'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
