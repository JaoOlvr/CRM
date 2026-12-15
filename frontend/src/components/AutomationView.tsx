import React, { useEffect, useState } from 'react';
import {
  Bot,
  Shuffle,
  Save,
  Sparkles,
  Users,
  CheckCircle2,
  Send,
  RefreshCw,
} from 'lucide-react';
import { api } from '../lib/api';
import { AutomationStateResponse, User } from '../types';

interface AutomationViewProps {
  currentUser: User;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const AutomationView: React.FC<AutomationViewProps> = ({ currentUser, onNotify }) => {
  const isAdmin = currentUser.role === 'ADMIN';
  const [data, setData] = useState<AutomationStateResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [triageBotEnabled, setTriageBotEnabled] = useState(true);
  const [triageGreeting, setTriageGreeting] = useState('');
  const [autoAssignEnabled, setAutoAssignEnabled] = useState(false);

  // Simulador rápido do Bot de Triagem
  const [testPhone, setTestPhone] = useState('5511955443322');
  const [testName, setTestName] = useState('Beatriz Almeida');
  const [testMessage, setTestMessage] = useState('Oi, preciso de ajuda!');
  const [simulating, setSimulating] = useState(false);

  const loadState = async () => {
    setLoading(true);
    try {
      const res = await api.getAutomationSettings();
      setData(res);
      setTriageBotEnabled(res.settings.triageBotEnabled);
      setTriageGreeting(res.settings.triageGreeting);
      setAutoAssignEnabled(res.settings.autoAssignEnabled);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao carregar automações', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadState();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;

    setSaving(true);
    try {
      const res = await api.updateAutomationSettings({
        triageBotEnabled,
        triageGreeting,
        autoAssignEnabled,
      });
      setData((prev) =>
        prev ? { ...prev, settings: res.settings, menuPreview: res.menuPreview } : prev
      );
      onNotify('Regras de automação e distribuição salvas!', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao salvar automações', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSimulateBotFlow = async (customText?: string) => {
    setSimulating(true);
    try {
      await api.simulateInboundMessage({
        name: testName,
        phone: testPhone,
        content: customText ?? testMessage,
      });
      onNotify(
        customText
          ? `Resposta "${customText}" enviada ao Bot! Confira a aba Chat.`
          : 'Mensagem inicial enviada ao Bot de Triagem! Confira a aba Chat.',
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao simular mensagem', 'error');
    } finally {
      setSimulating(false);
    }
  };

  const liveMenuPreview = (() => {
    const sectors = data?.sectors ?? [];
    const header =
      triageGreeting.trim() ||
      'Olá! Bem-vindo(a).\nPara agilizar seu atendimento, responda com o número do setor desejado:';
    const emojis = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣'];
    const lines = sectors.map((s, idx) => `${emojis[idx] ?? `${idx + 1}.`} *${s.name}*`);
    return sectors.length > 0 ? `${header}\n\n${lines.join('\n')}` : header;
  })();

  if (loading && !data) {
    return (
      <div className="flex-1 bg-slate-50 flex items-center justify-center text-sm text-slate-400">
        Carregando motor de automação...
      </div>
    );
  }

  return (
    <div className="flex-1 bg-slate-50 h-full overflow-y-auto p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-800">
              Automação: Bot de Triagem (URA) & Distribuição Round-Robin
            </h1>
            <p className="text-xs text-slate-500">
              Automatize o menu inicial de setores no WhatsApp e distribua tickets igualmente entre os atendentes online.
            </p>
          </div>
          <button
            onClick={loadState}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-xs font-semibold text-slate-700"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Atualizar
          </button>
        </div>

        <form onSubmit={handleSave} className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Coluna Esquerda: Controles */}
          <div className="space-y-5">
            {/* Card Bot de Triagem */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                    <Bot className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="font-bold text-sm text-slate-800">Bot de Triagem por Setor (URA)</h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Envia automaticamente o menu numerado dos setores quando um novo lead entra em contato e direciona a conversa pela resposta.
                    </p>
                  </div>
                </div>

                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    disabled={!isAdmin}
                    checked={triageBotEnabled}
                    onChange={(e) => setTriageBotEnabled(e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-200 rounded-full peer peer-checked:bg-emerald-600 after:content-[''] after:absolute after:top-0.5 after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:after:translate-x-full" />
                </label>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                  Mensagem de Boas-vindas (cabeçalho do menu)
                </label>
                <textarea
                  rows={4}
                  disabled={!isAdmin}
                  value={triageGreeting}
                  onChange={(e) => setTriageGreeting(e.target.value)}
                  placeholder="Olá! Bem-vindo(a)! Para agilizar seu atendimento, digite o número do setor desejado:"
                  className="w-full text-xs px-3 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500 disabled:bg-slate-50 resize-none"
                />
                <p className="text-[11px] text-slate-400 mt-1">
                  As opções numeradas são geradas automaticamente com base nos setores cadastrados em <strong>Setores e Equipe</strong>.
                </p>
              </div>
            </div>

            {/* Card Distribuição Round-Robin */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                    <Shuffle className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="font-bold text-sm text-slate-800">
                      Distribuição Automática (Round-Robin)
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Assim que o ticket tem setor (ou imediatamente se a URA estiver desativada), o sistema atribui ao atendente <strong>online</strong> do setor com menor carga ativa.
                    </p>
                  </div>
                </div>

                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    disabled={!isAdmin}
                    checked={autoAssignEnabled}
                    onChange={(e) => setAutoAssignEnabled(e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-200 rounded-full peer peer-checked:bg-indigo-600 after:content-[''] after:top-0.5 after:left-[2px] after:absolute after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:after:translate-x-full" />
                </label>
              </div>

              {/* Agentes online elegíveis */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100 space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
                  <span className="flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-emerald-600" />
                    Atendentes Online Elegíveis ({data?.onlineAgents.length ?? 0})
                  </span>
                </div>
                {data && data.onlineAgents.length > 0 ? (
                  <div className="space-y-1.5">
                    {data.onlineAgents.map((agent) => {
                      const sector = data.sectors.find((s) => s.id === agent.sectorId);
                      return (
                        <div
                          key={agent.id}
                          className="flex items-center justify-between text-xs bg-white px-2.5 py-1.5 rounded-lg border border-slate-100"
                        >
                          <div className="flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full bg-emerald-500" />
                            <span className="font-medium text-slate-700">{agent.name}</span>
                            {sector && (
                              <span
                                className="text-[10px] font-semibold px-1.5 py-0.5 rounded text-white"
                                style={{ backgroundColor: sector.color }}
                              >
                                {sector.name}
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] text-slate-500">
                            {agent._count.tickets} aberto(s)
                          </span>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400">
                    Nenhum atendente conectado no momento. Novos tickets ficarão na fila <strong>Aguardando</strong>.
                  </p>
                )}
              </div>
            </div>

            {isAdmin && (
              <button
                type="submit"
                disabled={saving}
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold shadow-sm flex items-center justify-center gap-2 transition"
              >
                <Save className="w-4 h-4" />
                {saving ? 'Salvando configurações...' : 'Salvar Regras de Automação'}
              </button>
            )}
          </div>

          {/* Coluna Direita: Preview WhatsApp + Simulador do Fluxo */}
          <div className="space-y-5">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-emerald-600" />
                  Prévia da Mensagem no WhatsApp
                </span>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                    triageBotEnabled
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {triageBotEnabled ? 'Ativo' : 'Pausado'}
                </span>
              </div>

              <div className="chat-wallpaper rounded-xl p-4 border border-slate-200 space-y-2.5">
                <div className="flex justify-start">
                  <div className="bg-white border border-slate-200 rounded-2xl rounded-tl-sm px-3.5 py-2 text-xs text-slate-700 max-w-[80%] shadow-sm">
                    Olá, tudo bem? Gostaria de atendimento.
                  </div>
                </div>

                <div className="flex justify-end">
                  <div className="bg-emerald-100 border border-emerald-200 rounded-2xl rounded-tr-sm px-3.5 py-2.5 text-xs text-slate-800 max-w-[85%] shadow-sm whitespace-pre-wrap leading-relaxed">
                    {liveMenuPreview}
                  </div>
                </div>

                {data && data.sectors.length > 0 && (
                  <>
                    <div className="flex justify-start">
                      <div className="bg-white border border-slate-200 rounded-2xl rounded-tl-sm px-3.5 py-2 text-xs text-slate-700 shadow-sm">
                        1
                      </div>
                    </div>
                    <div className="flex justify-end">
                      <div className="bg-emerald-100 border border-emerald-200 rounded-2xl rounded-tr-sm px-3.5 py-2 text-xs text-slate-800 max-w-[85%] shadow-sm">
                        Perfeito! Encaminhamos seu atendimento para{' '}
                        {autoAssignEnabled ? 'um especialista online do setor ' : 'a fila do setor '}
                        <strong>{data.sectors[0].name}</strong>.
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Testador interativo de URA + Round-Robin */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <h2 className="font-bold text-sm text-slate-800">Testar Fluxo do Bot ao Vivo</h2>
              </div>
              <p className="text-xs text-slate-500">
                Envie um primeiro contato simulado e depois clique em uma opção numérica para ver a URA rotear o setor (e distribuir via Round-Robin se ativo).
              </p>

              <div className="grid grid-cols-2 gap-2">
                <input
                  value={testName}
                  onChange={(e) => setTestName(e.target.value)}
                  placeholder="Nome do lead"
                  className="text-xs px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500"
                />
                <input
                  value={testPhone}
                  onChange={(e) => setTestPhone(e.target.value)}
                  placeholder="5511955443322"
                  className="text-xs font-mono px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="flex gap-2">
                <input
                  value={testMessage}
                  onChange={(e) => setTestMessage(e.target.value)}
                  placeholder="Mensagem inicial do cliente..."
                  className="flex-1 text-xs px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500"
                />
                <button
                  type="button"
                  disabled={simulating}
                  onClick={() => handleSimulateBotFlow()}
                  className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" /> 1º Contato
                </button>
              </div>

              {data && data.sectors.length > 0 && (
                <div className="pt-1 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-slate-500 mr-1">Simular resposta do menu:</span>
                  {data.sectors.map((s, idx) => (
                    <button
                      key={s.id}
                      type="button"
                      disabled={simulating}
                      onClick={() => handleSimulateBotFlow(String(idx + 1))}
                      className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 transition"
                    >
                      Responder &ldquo;{idx + 1}&rdquo; ({s.name})
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
