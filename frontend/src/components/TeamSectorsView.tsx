import React, { useState } from 'react';
import { Layers, Users, Zap, Plus, Trash2, Shield } from 'lucide-react';
import { api } from '../lib/api';
import { QuickReply, Sector, User, UserRole } from '../types';

interface TeamSectorsViewProps {
  currentUser: User;
  sectors: Sector[];
  users: User[];
  quickReplies: QuickReply[];
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const SECTOR_COLORS = ['#10B981', '#3B82F6', '#8B5CF6', '#F59E0B', '#EF4444', '#EC4899', '#06B6D4'];

export const TeamSectorsView: React.FC<TeamSectorsViewProps> = ({
  currentUser,
  sectors,
  users,
  quickReplies,
  onRefresh,
  onNotify,
}) => {
  const isAdmin = currentUser.role === 'ADMIN';

  // Novo setor
  const [sectorName, setSectorName] = useState('');
  const [sectorColor, setSectorColor] = useState('#10B981');

  // Novo atendente
  const [agentName, setAgentName] = useState('');
  const [agentEmail, setAgentEmail] = useState('');
  const [agentPassword, setAgentPassword] = useState('');
  const [agentRole, setAgentRole] = useState<UserRole>('AGENT');
  const [agentSectorId, setAgentSectorId] = useState('');

  // Nova resposta rápida
  const [qrShortcut, setQrShortcut] = useState('');
  const [qrTitle, setQrTitle] = useState('');
  const [qrContent, setQrContent] = useState('');

  const handleCreateSector = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.createSector({ name: sectorName, color: sectorColor });
      setSectorName('');
      await onRefresh();
      onNotify('Setor criado com sucesso!', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao criar setor', 'error');
    }
  };

  const handleDeleteSector = async (id: string) => {
    try {
      await api.deleteSector(id);
      await onRefresh();
      onNotify('Setor removido.', 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao excluir setor', 'error');
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.createUser({
        name: agentName,
        email: agentEmail,
        password: agentPassword,
        role: agentRole,
        sectorId: agentSectorId || null,
      });
      setAgentName('');
      setAgentEmail('');
      setAgentPassword('');
      setAgentSectorId('');
      await onRefresh();
      onNotify('Membro adicionado à equipe!', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao criar usuário', 'error');
    }
  };

  const handleDeleteUser = async (id: string) => {
    try {
      await api.deleteUser(id);
      await onRefresh();
      onNotify('Usuário removido.', 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao excluir usuário', 'error');
    }
  };

  const handleCreateQuickReply = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.createQuickReply({
        shortcut: qrShortcut,
        title: qrTitle,
        content: qrContent,
      });
      setQrShortcut('');
      setQrTitle('');
      setQrContent('');
      await onRefresh();
      onNotify('Resposta rápida cadastrada!', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao criar resposta rápida', 'error');
    }
  };

  const handleDeleteQuickReply = async (id: string) => {
    try {
      await api.deleteQuickReply(id);
      await onRefresh();
      onNotify('Resposta rápida removida.', 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao remover resposta rápida', 'error');
    }
  };

  return (
    <div className="flex-1 bg-slate-50 h-full overflow-y-auto p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        <div>
          <h1 className="text-xl font-bold text-slate-800">Setores, Equipe e Respostas Rápidas</h1>
          <p className="text-xs text-slate-500">
            Organize filas de atendimento por departamento, gerencie agentes e configure atalhos de produtividade (`/`).
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Setores / Filas */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-emerald-600" />
              <h2 className="font-bold text-sm text-slate-800">Setores (Filas)</h2>
            </div>

            <div className="space-y-2">
              {sectors.map((sector) => (
                <div
                  key={sector.id}
                  className="flex items-center justify-between px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-100"
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className="w-3.5 h-3.5 rounded-full shrink-0"
                      style={{ backgroundColor: sector.color }}
                    />
                    <span className="text-sm font-semibold text-slate-700">{sector.name}</span>
                    <span className="text-[11px] text-slate-400">
                      ({sector._count?.tickets ?? 0} tickets)
                    </span>
                  </div>
                  {isAdmin && (
                    <button
                      onClick={() => handleDeleteSector(sector.id)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50"
                      title="Excluir setor"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            {isAdmin && (
              <form onSubmit={handleCreateSector} className="pt-3 border-t border-slate-100 space-y-3">
                <div className="flex gap-2">
                  <input
                    required
                    value={sectorName}
                    onChange={(e) => setSectorName(e.target.value)}
                    placeholder="Novo setor (ex: Financeiro)"
                    className="flex-1 text-xs px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500"
                  />
                  <button
                    type="submit"
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Adicionar
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-slate-500">Cor:</span>
                  {SECTOR_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setSectorColor(c)}
                      className={`w-5 h-5 rounded-full transition ${
                        sectorColor === c ? 'ring-2 ring-offset-2 ring-slate-800 scale-110' : ''
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </form>
            )}
          </div>

          {/* Equipe de Atendentes */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-emerald-600" />
              <h2 className="font-bold text-sm text-slate-800">Equipe ({users.length})</h2>
            </div>

            <div className="space-y-2 max-h-60 overflow-y-auto">
              {users.map((u) => (
                <div
                  key={u.id}
                  className="flex items-center justify-between px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-100"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          u.isOnline ? 'bg-emerald-500' : 'bg-slate-300'
                        }`}
                      />
                      <span className="text-sm font-semibold text-slate-700 truncate">{u.name}</span>
                      {u.role === 'ADMIN' && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-200 text-slate-700">
                          <Shield className="w-2.5 h-2.5" /> Admin
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400 truncate">
                      {u.email} • {u.sector?.name ?? 'Sem setor fixo'}
                    </p>
                  </div>

                  {isAdmin && u.id !== currentUser.id && (
                    <button
                      onClick={() => handleDeleteUser(u.id)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50"
                      title="Remover usuário"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            {isAdmin && (
              <form onSubmit={handleCreateUser} className="pt-3 border-t border-slate-100 space-y-2.5">
                <p className="text-xs font-semibold text-slate-600">Adicionar Novo Atendente</p>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    required
                    value={agentName}
                    onChange={(e) => setAgentName(e.target.value)}
                    placeholder="Nome"
                    className="text-xs px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500"
                  />
                  <input
                    required
                    type="email"
                    value={agentEmail}
                    onChange={(e) => setAgentEmail(e.target.value)}
                    placeholder="E-mail"
                    className="text-xs px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    required
                    type="password"
                    minLength={6}
                    value={agentPassword}
                    onChange={(e) => setAgentPassword(e.target.value)}
                    placeholder="Senha (6+)"
                    className="text-xs px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500"
                  />
                  <select
                    value={agentSectorId}
                    onChange={(e) => setAgentSectorId(e.target.value)}
                    className="text-xs px-2.5 py-2 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500"
                  >
                    <option value="">Setor...</option>
                    {sectors.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={agentRole}
                    onChange={(e) => setAgentRole(e.target.value as UserRole)}
                    className="text-xs px-2.5 py-2 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500"
                  >
                    <option value="AGENT">Agente</option>
                    <option value="ADMIN">Admin</option>
                  </select>
                </div>
                <button
                  type="submit"
                  className="w-full py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
                >
                  Cadastrar Membro
                </button>
              </form>
            )}
          </div>
        </div>

        {/* Respostas Rápidas (/) */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Zap className="w-4 h-4 text-amber-500" />
            <h2 className="font-bold text-sm text-slate-800">Respostas Rápidas (Atalho /)</h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {quickReplies.map((qr) => (
              <div
                key={qr.id}
                className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex items-start justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded">
                      /{qr.shortcut}
                    </span>
                    <span className="text-xs font-semibold text-slate-700 truncate">{qr.title}</span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1 line-clamp-2">{qr.content}</p>
                </div>
                <button
                  onClick={() => handleDeleteQuickReply(qr.id)}
                  className="p-1 text-slate-400 hover:text-rose-600 shrink-0"
                  title="Excluir"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          <form onSubmit={handleCreateQuickReply} className="pt-3 border-t border-slate-100 grid grid-cols-1 md:grid-cols-4 gap-2.5">
            <input
              required
              value={qrShortcut}
              onChange={(e) => setQrShortcut(e.target.value)}
              placeholder="Atalho (ex: pix)"
              className="text-xs px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500"
            />
            <input
              required
              value={qrTitle}
              onChange={(e) => setQrTitle(e.target.value)}
              placeholder="Título (ex: Chave PIX)"
              className="text-xs px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500"
            />
            <input
              required
              value={qrContent}
              onChange={(e) => setQrContent(e.target.value)}
              placeholder="Conteúdo da mensagem..."
              className="md:col-span-2 text-xs px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500"
            />
            <button
              type="submit"
              className="md:col-span-4 justify-self-end px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
            >
              Adicionar Resposta Rápida
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
