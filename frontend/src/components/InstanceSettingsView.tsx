import React, { useEffect, useState } from 'react';
import {
  QrCode,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Copy,
  Send,
  Settings,
  Webhook,
} from 'lucide-react';
import { api } from '../lib/api';
import { InstanceQrResponse, InstanceStatusResponse, Tenant, User } from '../types';

interface InstanceSettingsViewProps {
  tenant: Tenant;
  currentUser: User;
  onUpdateTenant: (tenant: Tenant) => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const InstanceSettingsView: React.FC<InstanceSettingsViewProps> = ({
  tenant,
  currentUser,
  onUpdateTenant,
  onNotify,
}) => {
  const [status, setStatus] = useState<InstanceStatusResponse | null>(null);
  const [qr, setQr] = useState<InstanceQrResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [loadingQr, setLoadingQr] = useState(false);

  // Edição de configuração (ADMIN)
  const [instanceName, setInstanceName] = useState(tenant.evolutionInstanceName);
  const [apiKey, setApiKey] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);

  // Simulador de webhook inbound
  const [simName, setSimName] = useState('Lucas Andrade');
  const [simPhone, setSimPhone] = useState('5511944332211');
  const [simContent, setSimContent] = useState('Olá! Gostaria de receber um orçamento pelo WhatsApp.');
  const [simulating, setSimulating] = useState(false);

  const loadStatus = async () => {
    setLoadingStatus(true);
    try {
      const res = await api.getInstanceStatus();
      setStatus(res);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao consultar status da instância', 'error');
    } finally {
      setLoadingStatus(false);
    }
  };

  const loadQrCode = async () => {
    setLoadingQr(true);
    try {
      const res = await api.getInstanceQrCode();
      setQr(res);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao buscar QR Code', 'error');
    } finally {
      setLoadingQr(false);
    }
  };

  useEffect(() => {
    loadStatus();
  }, [tenant.evolutionInstanceName]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await api.updateInstanceSettings({
        evolutionInstanceName: instanceName,
        evolutionApiKey: apiKey.trim() || undefined,
      });
      onUpdateTenant(res.tenant);
      setApiKey('');
      onNotify('Configurações da instância atualizadas!', 'success');
      await loadStatus();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao salvar configurações', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSimulateWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    setSimulating(true);
    try {
      await api.simulateInboundMessage({
        name: simName,
        phone: simPhone,
        content: simContent,
      });
      onNotify('Webhook messages.upsert simulado! Confira a fila de atendimento.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro na simulação', 'error');
    } finally {
      setSimulating(false);
    }
  };

  const copyWebhookUrl = () => {
    if (!status?.webhookUrl) return;
    navigator.clipboard.writeText(status.webhookUrl);
    onNotify('URL do Webhook copiada!', 'info');
  };

  return (
    <div className="flex-1 bg-slate-50 h-full overflow-y-auto p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-800">Instância WhatsApp (Evolution API v2)</h1>
            <p className="text-xs text-slate-500">
              Acompanhe a conexão do WhatsApp da empresa <strong>{tenant.name}</strong>, gere o QR Code e teste eventos de webhook.
            </p>
          </div>
          <button
            onClick={loadStatus}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-xs font-semibold text-slate-700"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingStatus ? 'animate-spin' : ''}`} />
            Atualizar Status
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Status + QR Code */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <QrCode className="w-4 h-4 text-emerald-600" />
                <h2 className="font-bold text-sm text-slate-800">Status da Conexão</h2>
              </div>

              {status && (
                <span
                  className={`inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-full ${
                    status.connected
                      ? 'bg-emerald-100 text-emerald-800'
                      : status.state === 'connecting'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-rose-100 text-rose-800'
                  }`}
                >
                  {status.connected ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" /> Conectado
                    </>
                  ) : (
                    <>
                      <AlertCircle className="w-3.5 h-3.5" />{' '}
                      {status.state === 'unreachable'
                        ? 'Evolution API offline'
                        : status.state === 'connecting'
                          ? 'Aguardando QR Code'
                          : 'Desconectado'}
                    </>
                  )}
                </span>
              )}
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Instância:</span>
                <span className="font-mono font-semibold text-slate-800">
                  {tenant.evolutionInstanceName}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Servidor Evolution:</span>
                <span className="font-mono text-slate-700">{status?.evolutionApiUrl ?? '—'}</span>
              </div>
            </div>

            {/* Área de QR Code */}
            <div className="border-2 border-dashed border-slate-200 rounded-2xl p-6 flex flex-col items-center justify-center text-center min-h-[240px] bg-slate-50/50">
              {qr?.qrcodeBase64 ? (
                <>
                  <img
                    src={
                      qr.qrcodeBase64.startsWith('data:')
                        ? qr.qrcodeBase64
                        : `data:image/png;base64,${qr.qrcodeBase64}`
                    }
                    alt="QR Code WhatsApp"
                    className="w-48 h-48 rounded-xl border border-slate-200 bg-white p-2 shadow-sm"
                  />
                  {qr.pairingCode && (
                    <p className="mt-2 text-xs font-mono bg-white px-3 py-1 rounded-lg border border-slate-200">
                      Código de pareamento: <strong>{qr.pairingCode}</strong>
                    </p>
                  )}
                </>
              ) : (
                <>
                  <QrCode className="w-12 h-12 text-slate-300 mb-2" />
                  <p className="text-xs text-slate-500 max-w-xs">
                    {qr?.message ||
                      'Clique no botão abaixo para solicitar o QR Code de pareamento diretamente na Evolution API v2.'}
                  </p>
                </>
              )}

              <button
                onClick={loadQrCode}
                disabled={loadingQr}
                className="mt-4 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold transition"
              >
                {loadingQr ? 'Consultando Evolution API...' : 'Gerar / Atualizar QR Code'}
              </button>
            </div>
          </div>

          {/* Webhook + Configurações + Simulador */}
          <div className="space-y-6">
            {/* Webhook URL */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Webhook className="w-4 h-4 text-emerald-600" />
                <h2 className="font-bold text-sm text-slate-800">Endpoint Webhook Receptor</h2>
              </div>
              <p className="text-xs text-slate-500">
                Configure esta URL na Evolution API v2 marcando os eventos{' '}
                <code className="bg-slate-100 px-1 py-0.5 rounded text-slate-700">messages.upsert</code> e{' '}
                <code className="bg-slate-100 px-1 py-0.5 rounded text-slate-700">messages.update</code>.
              </p>
              <div className="flex items-center gap-2">
                <input
                  readOnly
                  value={status?.webhookUrl ?? 'http://localhost:3333/api/webhooks/evolution'}
                  className="flex-1 text-xs font-mono bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-700"
                />
                <button
                  onClick={copyWebhookUrl}
                  className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-1"
                >
                  <Copy className="w-3.5 h-3.5" /> Copiar
                </button>
              </div>
            </div>

            {/* Simulador de Mensagem Recebida (Dev / QA) */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Send className="w-4 h-4 text-emerald-600" />
                <h2 className="font-bold text-sm text-slate-800">
                  Simular Mensagem Recebida (Teste de Webhook)
                </h2>
              </div>
              <p className="text-xs text-slate-500">
                Dispara o fluxo real de <code className="bg-slate-100 px-1 rounded">messages.upsert</code>{' '}
                no backend para validar criação de contato, fila de espera e atualização em tempo real via Socket.io.
              </p>
              <form onSubmit={handleSimulateWebhook} className="space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <input
                    required
                    value={simName}
                    onChange={(e) => setSimName(e.target.value)}
                    placeholder="Nome do lead"
                    className="text-xs px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500"
                  />
                  <input
                    required
                    value={simPhone}
                    onChange={(e) => setSimPhone(e.target.value)}
                    placeholder="5511999990000"
                    className="text-xs px-3 py-2 border border-slate-200 rounded-xl font-mono focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <input
                  required
                  value={simContent}
                  onChange={(e) => setSimContent(e.target.value)}
                  placeholder="Texto da mensagem simulada..."
                  className="w-full text-xs px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500"
                />
                <button
                  type="submit"
                  disabled={simulating}
                  className="w-full py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold transition"
                >
                  {simulating ? 'Disparando...' : 'Simular Recebimento via Webhook'}
                </button>
              </form>
            </div>

            {/* Configurações do Tenant (Admin) */}
            {currentUser.role === 'ADMIN' && (
              <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <Settings className="w-4 h-4 text-slate-600" />
                  <h2 className="font-bold text-sm text-slate-800">Credenciais da Instância</h2>
                </div>
                <form onSubmit={handleSaveSettings} className="space-y-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      Nome da Instância na Evolution API
                    </label>
                    <input
                      required
                      value={instanceName}
                      onChange={(e) => setInstanceName(e.target.value)}
                      className="w-full text-xs font-mono px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      API Key da Instância (deixe em branco para manter a atual)
                    </label>
                    <input
                      type="password"
                      value={apiKey}
                      onChange={(e) => setApiKey(e.target.value)}
                      placeholder="••••••••••••••••"
                      className="w-full text-xs font-mono px-3 py-2 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={savingSettings}
                    className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
                  >
                    {savingSettings ? 'Salvando...' : 'Salvar Credenciais'}
                  </button>
                </form>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
