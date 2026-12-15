import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  Clock,
  CheckCircle2,
  TrendingUp,
  Users,
  Layers,
  RefreshCw,
  MessageSquare,
  Award,
} from 'lucide-react';
import { api } from '../lib/api';
import { AnalyticsOverviewResponse } from '../types';
import { formatCurrencyBRL, formatMinutesReadable } from '../lib/format';

interface DashboardViewProps {
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({ onNotify }) => {
  const [days, setDays] = useState<7 | 14 | 30>(7);
  const [data, setData] = useState<AnalyticsOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const loadAnalytics = async (selectedDays: number) => {
    setLoading(true);
    try {
      const res = await api.getAnalyticsOverview(selectedDays);
      setData(res);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao carregar métricas', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAnalytics(days);
  }, [days]);

  const maxDaily = data
    ? Math.max(1, ...data.dailyVolume.map((d) => Math.max(d.opened, d.closed)))
    : 1;

  const totalSectorTickets = data
    ? Math.max(1, data.sectorBreakdown.reduce((sum, s) => sum + s.total, 0))
    : 1;

  return (
    <div className="flex-1 bg-slate-50 h-full overflow-y-auto p-6">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Cabeçalho */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-emerald-600" />
              Dashboard de Métricas & SLA
            </h1>
            <p className="text-xs text-slate-500">
              Acompanhe tempo de primeira resposta (FRT), resolução (TMA), produtividade por agente e conversão do funil.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-xl bg-white border border-slate-200 p-1">
              {([7, 14, 30] as const).map((period) => (
                <button
                  key={period}
                  onClick={() => setDays(period)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${
                    days === period
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {period} dias
                </button>
              ))}
            </div>
            <button
              onClick={() => loadAnalytics(days)}
              className="p-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-600"
              title="Atualizar dados"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {loading && !data ? (
          <div className="p-12 text-center text-sm text-slate-400">Calculando indicadores...</div>
        ) : (
          data && (
            <>
              {/* 4 Cards Principais de KPI */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {/* Atendimentos & Fila */}
                <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-500">
                      Tickets ({data.periodDays}d)
                    </span>
                    <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                      <MessageSquare className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="text-2xl font-bold text-slate-900">
                    {data.summary.periodTickets}
                  </div>
                  <div className="flex items-center gap-2 text-[11px] font-medium text-slate-500">
                    <span className="text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">
                      {data.summary.currentQueue.OPEN} abertos
                    </span>
                    <span className="text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded">
                      {data.summary.currentQueue.WAITING} fila
                    </span>
                  </div>
                </div>

                {/* FRT & SLA */}
                <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-500">
                      1ª Resposta Média (FRT)
                    </span>
                    <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                      <Clock className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="text-2xl font-bold text-slate-900">
                    {formatMinutesReadable(data.summary.avgFirstResponseMinutes)}
                  </div>
                  <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                    <span>Meta ≤ {data.slaTargetMinutes}m</span>
                    {data.summary.slaComplianceRate !== null && (
                      <span
                        className={`font-bold px-1.5 py-0.5 rounded ${
                          data.summary.slaComplianceRate >= 80
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {data.summary.slaComplianceRate}% no SLA
                      </span>
                    )}
                  </div>
                </div>

                {/* TMA */}
                <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-500">
                      Tempo de Resolução (TMA)
                    </span>
                    <div className="w-8 h-8 rounded-lg bg-violet-50 text-violet-600 flex items-center justify-center">
                      <CheckCircle2 className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="text-2xl font-bold text-slate-900">
                    {formatMinutesReadable(data.summary.avgResolutionMinutes)}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {data.summary.currentQueue.CLOSED} atendimentos finalizados no total
                  </div>
                </div>

                {/* Pipeline & Conversão */}
                <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-500">
                      Receita Ganha (Funil)
                    </span>
                    <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
                      <TrendingUp className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="text-2xl font-bold text-slate-900">
                    {formatCurrencyBRL(data.pipelineSummary.wonValue)}
                  </div>
                  <div className="text-[11px] text-slate-500 flex items-center justify-between">
                    <span>Em aberto: {formatCurrencyBRL(data.pipelineSummary.openPipelineValue)}</span>
                    {data.pipelineSummary.conversionRate !== null && (
                      <span className="font-bold text-emerald-700">
                        {data.pipelineSummary.conversionRate}% conv.
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Gráfico Diário + Setores */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Volume Diário */}
                <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="font-bold text-sm text-slate-800">
                        Volume Diário de Atendimentos
                      </h2>
                      <p className="text-[11px] text-slate-400">
                        Tickets abertos vs. finalizados nos últimos {data.periodDays} dias
                      </p>
                    </div>
                    <div className="flex items-center gap-3 text-[11px] font-medium text-slate-500">
                      <span className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" /> Abertos
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-sm bg-slate-800" /> Finalizados
                      </span>
                    </div>
                  </div>

                  <div className="h-52 flex items-end gap-1.5 pt-4 border-b border-slate-100 pb-2">
                    {data.dailyVolume.map((day) => {
                      const openPct = Math.round((day.opened / maxDaily) * 100);
                      const closedPct = Math.round((day.closed / maxDaily) * 100);
                      return (
                        <div
                          key={day.date}
                          className="flex-1 h-full flex flex-col items-center justify-end gap-1 group"
                        >
                          <div className="w-full flex-1 flex items-end justify-center gap-1">
                            <div
                              title={`${day.label}: ${day.opened} abertos`}
                              className="w-full max-w-[18px] bg-emerald-500/90 hover:bg-emerald-600 rounded-t transition-all"
                              style={{ height: `${Math.max(day.opened > 0 ? 8 : 2, openPct)}%` }}
                            />
                            <div
                              title={`${day.label}: ${day.closed} finalizados`}
                              className="w-full max-w-[18px] bg-slate-800/85 hover:bg-slate-900 rounded-t transition-all"
                              style={{ height: `${Math.max(day.closed > 0 ? 8 : 2, closedPct)}%` }}
                            />
                          </div>
                          <span className="text-[10px] text-slate-400 font-medium truncate">
                            {data.periodDays <= 14 ? day.label : day.label.slice(0, 2)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Distribuição por Setor */}
                <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm">
                  <div className="flex items-center gap-2">
                    <Layers className="w-4 h-4 text-emerald-600" />
                    <h2 className="font-bold text-sm text-slate-800">Volume por Setor</h2>
                  </div>

                  <div className="space-y-3.5">
                    {data.sectorBreakdown.length === 0 ? (
                      <p className="text-xs text-slate-400">Sem tickets neste período.</p>
                    ) : (
                      data.sectorBreakdown.map((sec) => {
                        const pct = Math.round((sec.total / totalSectorTickets) * 100);
                        return (
                          <div key={sec.sectorId} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold text-slate-700 flex items-center gap-1.5">
                                <span
                                  className="w-2.5 h-2.5 rounded-full"
                                  style={{ backgroundColor: sec.color }}
                                />
                                {sec.name}
                              </span>
                              <span className="text-slate-500 font-medium">
                                {sec.total} ({pct}%)
                              </span>
                            </div>
                            <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                              <div
                                className="h-full rounded-full transition-all"
                                style={{ width: `${pct}%`, backgroundColor: sec.color }}
                              />
                            </div>
                            <div className="flex gap-2 text-[10px] text-slate-400">
                              <span>{sec.open} ativos</span>
                              <span>• {sec.waiting} fila</span>
                              <span>• {sec.closed} fechados</span>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>

              {/* Tabela de Produtividade da Equipe */}
              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
                <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Award className="w-4 h-4 text-emerald-600" />
                    <h2 className="font-bold text-sm text-slate-800">
                      Desempenho por Atendente ({data.periodDays} dias)
                    </h2>
                  </div>
                  <span className="text-xs text-slate-400 flex items-center gap-1">
                    <Users className="w-3.5 h-3.5" /> {data.agentPerformance.length} membros
                  </span>
                </div>

                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      <th className="py-3 px-5">Atendente</th>
                      <th className="py-3 px-4">Em Aberto</th>
                      <th className="py-3 px-4">Finalizados</th>
                      <th className="py-3 px-4">Mensagens Enviadas</th>
                      <th className="py-3 px-5 text-right">1ª Resposta Média (FRT)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {data.agentPerformance.map((agent) => (
                      <tr key={agent.userId} className="hover:bg-slate-50/70">
                        <td className="py-3 px-5 font-semibold text-slate-800 flex items-center gap-2">
                          <span
                            className={`w-2 h-2 rounded-full ${
                              agent.isOnline ? 'bg-emerald-500' : 'bg-slate-300'
                            }`}
                          />
                          {agent.name}
                        </td>
                        <td className="py-3 px-4 text-slate-600">{agent.openTickets}</td>
                        <td className="py-3 px-4">
                          <span className="font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                            {agent.closedTickets}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-600">{agent.messagesSent}</td>
                        <td className="py-3 px-5 text-right font-mono font-semibold text-slate-700">
                          {formatMinutesReadable(agent.avgFirstResponseMinutes)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )
        )}
      </div>
    </div>
  );
};
