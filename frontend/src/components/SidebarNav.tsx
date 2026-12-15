import React from 'react';
import {
  MessageSquare,
  BarChart3,
  Kanban,
  Users,
  Layers,
  Bot,
  QrCode,
  LogOut,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { ActiveNavTab, Tenant, User } from '../types';
import { getInitials } from '../lib/format';

interface SidebarNavProps {
  activeTab: ActiveNavTab;
  onChangeTab: (tab: ActiveNavTab) => void;
  user: User;
  tenant: Tenant;
  socketConnected: boolean;
  waitingCount: number;
  onLogout: () => void;
}

export const SidebarNav: React.FC<SidebarNavProps> = ({
  activeTab,
  onChangeTab,
  user,
  tenant,
  socketConnected,
  waitingCount,
  onLogout,
}) => {
  const navItems: Array<{
    id: ActiveNavTab;
    label: string;
    icon: React.FC<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'chat', label: 'Atendimentos', icon: MessageSquare, badge: waitingCount },
    { id: 'pipeline', label: 'Funil de Vendas (Kanban)', icon: Kanban },
    { id: 'dashboard', label: 'Dashboard & SLA', icon: BarChart3 },
    { id: 'contacts', label: 'Contatos', icon: Users },
    { id: 'team', label: 'Setores e Equipe', icon: Layers },
    { id: 'automation', label: 'Automação (URA & Fila)', icon: Bot },
    { id: 'instance', label: 'Instância WhatsApp', icon: QrCode },
  ];

  return (
    <aside className="w-[72px] shrink-0 bg-slate-900 text-slate-300 flex flex-col items-center py-4 justify-between border-r border-slate-800 select-none">
      {/* Topo: Logo + Navegação */}
      <div className="flex flex-col items-center gap-6 w-full">
        <div
          title={`${tenant.name} (${tenant.evolutionInstanceName})`}
          className="w-11 h-11 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white font-bold flex items-center justify-center shadow-lg shadow-emerald-950/50 text-sm tracking-tight"
        >
          BC
        </div>

        <nav className="flex flex-col items-center gap-2 w-full px-2">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onChangeTab(item.id)}
                title={item.label}
                className={`relative w-12 h-12 rounded-xl flex items-center justify-center transition ${
                  isActive
                    ? 'bg-emerald-600 text-white shadow-md shadow-emerald-900/40'
                    : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon className="w-5 h-5" />
                {item.badge !== undefined && item.badge > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 rounded-full bg-amber-500 text-slate-950 text-[10px] font-bold flex items-center justify-center ring-2 ring-slate-900">
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Rodapé: Status tempo real + Avatar + Sair */}
      <div className="flex flex-col items-center gap-3">
        <div
          title={socketConnected ? 'Tempo real conectado (Socket.io)' : 'Reconectando tempo real...'}
          className={`w-9 h-9 rounded-lg flex items-center justify-center ${
            socketConnected ? 'bg-emerald-500/15 text-emerald-400' : 'bg-rose-500/15 text-rose-400'
          }`}
        >
          {socketConnected ? <Wifi className="w-4 h-4" /> : <WifiOff className="w-4 h-4" />}
        </div>

        <div
          title={`${user.name} (${user.role === 'ADMIN' ? 'Administrador' : 'Atendente'})`}
          className="relative w-10 h-10 rounded-full bg-slate-700 text-white text-xs font-semibold flex items-center justify-center border border-slate-600"
        >
          {getInitials(user.name)}
          <span
            className={`absolute bottom-0 right-0 w-3 h-3 rounded-full ring-2 ring-slate-900 ${
              socketConnected ? 'bg-emerald-400' : 'bg-slate-500'
            }`}
          />
        </div>

        <button
          onClick={onLogout}
          title="Sair"
          className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition"
        >
          <LogOut className="w-4 h-4" />
        </button>
      </div>
    </aside>
  );
};
