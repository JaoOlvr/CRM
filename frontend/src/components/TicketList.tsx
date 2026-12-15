import React from 'react';
import { Search, Filter, Clock, CheckCircle2, MessageCircle, UserCheck } from 'lucide-react';
import { Sector, Ticket, TicketCounts, TicketStatus } from '../types';
import { formatRelativeDate, getInitials } from '../lib/format';

interface TicketListProps {
  tickets: Ticket[];
  counts: TicketCounts;
  sectors: Sector[];
  activeStatus: TicketStatus;
  onChangeStatus: (status: TicketStatus) => void;
  selectedSectorId: string;
  onChangeSectorId: (sectorId: string) => void;
  search: string;
  onChangeSearch: (search: string) => void;
  selectedTicketId: string | null;
  onSelectTicket: (ticket: Ticket) => void;
  loading: boolean;
}

const TABS: Array<{ status: TicketStatus; label: string; icon: React.FC<{ className?: string }> }> = [
  { status: 'OPEN', label: 'Atendendo', icon: MessageCircle },
  { status: 'WAITING', label: 'Aguardando', icon: Clock },
  { status: 'CLOSED', label: 'Finalizados', icon: CheckCircle2 },
];

export const TicketList: React.FC<TicketListProps> = ({
  tickets,
  counts,
  sectors,
  activeStatus,
  onChangeStatus,
  selectedSectorId,
  onChangeSectorId,
  search,
  onChangeSearch,
  selectedTicketId,
  onSelectTicket,
  loading,
}) => {
  return (
    <section className="w-[280px] lg:w-[330px] shrink-0 bg-white border-r border-slate-200 flex flex-col h-full">
      {/* Cabeçalho + Busca + Filtro de Setor */}
      <div className="p-4 border-b border-slate-200 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-800">Conversas</h2>
          <span className="text-[11px] font-medium text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">
            {counts.OPEN + counts.WAITING} ativos
          </span>
        </div>

        {/* Barra de busca */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => onChangeSearch(e.target.value)}
            placeholder="Buscar por nome ou telefone..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition"
          />
        </div>

        {/* Filtro por setor */}
        <div className="flex items-center gap-2">
          <Filter className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <select
            value={selectedSectorId}
            onChange={(e) => onChangeSectorId(e.target.value)}
            className="flex-1 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-700 focus:outline-none focus:border-emerald-500"
          >
            <option value="">Todos os setores</option>
            <option value="UNASSIGNED">Sem setor (Fila Geral)</option>
            {sectors.map((sector) => (
              <option key={sector.id} value={sector.id}>
                {sector.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Abas superiores com contadores em tempo real */}
      <div className="grid grid-cols-3 border-b border-slate-200 bg-slate-50/70">
        {TABS.map((tab) => {
          const isActive = activeStatus === tab.status;
          const count = counts[tab.status] ?? 0;
          const Icon = tab.icon;

          return (
            <button
              key={tab.status}
              onClick={() => onChangeStatus(tab.status)}
              className={`py-2.5 px-1.5 flex flex-col items-center gap-1 border-b-2 transition text-xs font-semibold ${
                isActive
                  ? 'border-emerald-600 text-emerald-700 bg-white'
                  : 'border-transparent text-slate-500 hover:text-slate-800 hover:bg-white/60'
              }`}
            >
              <div className="flex items-center gap-1">
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </div>
              <span
                className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                  tab.status === 'WAITING' && count > 0
                    ? 'bg-amber-100 text-amber-800'
                    : isActive
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-slate-200/80 text-slate-600'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Lista de Tickets */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
        {loading && tickets.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">Carregando atendimentos...</div>
        ) : tickets.length === 0 ? (
          <div className="p-8 text-center space-y-1.5">
            <p className="text-sm font-medium text-slate-600">Nenhum atendimento aqui</p>
            <p className="text-xs text-slate-400">
              {activeStatus === 'WAITING'
                ? 'A fila de espera está zerada no momento.'
                : 'Ajuste os filtros ou aguarde novas mensagens.'}
            </p>
          </div>
        ) : (
          tickets.map((ticket) => {
            const isSelected = ticket.id === selectedTicketId;
            const lastMessage = ticket.messages?.[0];

            return (
              <button
                key={ticket.id}
                onClick={() => onSelectTicket(ticket)}
                className={`w-full text-left px-3.5 py-3 flex items-start gap-3 transition relative ${
                  isSelected
                    ? 'bg-emerald-50/90 border-l-[3px] border-l-emerald-600'
                    : 'hover:bg-slate-50 border-l-[3px] border-l-transparent'
                }`}
              >
                {/* Avatar */}
                <div className="relative shrink-0">
                  {ticket.contact.profilePicUrl ? (
                    <img
                      src={ticket.contact.profilePicUrl}
                      alt={ticket.contact.name}
                      className="w-11 h-11 rounded-full object-cover border border-slate-200"
                    />
                  ) : (
                    <div className="w-11 h-11 rounded-full bg-gradient-to-br from-slate-200 to-slate-300 text-slate-700 font-semibold text-sm flex items-center justify-center">
                      {getInitials(ticket.contact.name)}
                    </div>
                  )}
                </div>

                {/* Informações do card */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm text-slate-800 truncate">
                      {ticket.contact.name}
                    </span>
                    <span className="text-[11px] text-slate-400 shrink-0">
                      {formatRelativeDate(ticket.lastMessageAt)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 mt-0.5">
                    <p className="text-xs text-slate-500 truncate">
                      {lastMessage ? (
                        <>
                          {lastMessage.fromMe && (
                            <span className="text-slate-400 font-medium">Você: </span>
                          )}
                          {lastMessage.content}
                        </>
                      ) : (
                        <span className="italic text-slate-400">Sem mensagens ainda</span>
                      )}
                    </p>

                    {ticket.unreadCount > 0 && (
                      <span className="shrink-0 min-w-[20px] h-5 px-1.5 rounded-full bg-emerald-600 text-white text-[11px] font-bold flex items-center justify-center">
                        {ticket.unreadCount}
                      </span>
                    )}
                  </div>

                  {/* Badges de setor e atendente */}
                  <div className="flex items-center gap-1.5 mt-2 flex-wrap">
                    {ticket.sector ? (
                      <span
                        className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full text-white"
                        style={{ backgroundColor: ticket.sector.color }}
                      >
                        {ticket.sector.name}
                      </span>
                    ) : (
                      <span className="inline-flex items-center text-[10px] font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-500">
                        Fila Geral
                      </span>
                    )}

                    {ticket.user && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 truncate max-w-[130px]">
                        <UserCheck className="w-2.5 h-2.5 shrink-0" />
                        {ticket.user.name.split(' ')[0]}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>
    </section>
  );
};
