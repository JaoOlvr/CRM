import React, { useState } from 'react';
import { X, ArrowRightLeft } from 'lucide-react';
import { Sector, Ticket, User } from '../types';

interface TransferModalProps {
  ticket: Ticket;
  sectors: Sector[];
  users: User[];
  onClose: () => void;
  onConfirm: (payload: { sectorId: string | null; userId: string | null; moveToQueue: boolean }) => Promise<void>;
}

export const TransferModal: React.FC<TransferModalProps> = ({
  ticket,
  sectors,
  users,
  onClose,
  onConfirm,
}) => {
  const [sectorId, setSectorId] = useState<string>(ticket.sectorId ?? '');
  const [userId, setUserId] = useState<string>(ticket.userId ?? '');
  const [moveToQueue, setMoveToQueue] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await onConfirm({
        sectorId: sectorId || null,
        userId: moveToQueue ? null : userId || null,
        moveToQueue: moveToQueue || !userId,
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ArrowRightLeft className="w-4 h-4 text-emerald-600" />
            <h3 className="font-bold text-slate-800 text-sm">Transferir Atendimento</h3>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <p className="text-xs text-slate-500">
            Transferindo conversa com <strong className="text-slate-700">{ticket.contact.name}</strong>.
          </p>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">Setor / Fila</label>
            <select
              value={sectorId}
              onChange={(e) => setSectorId(e.target.value)}
              className="w-full text-sm border border-slate-300 rounded-xl px-3 py-2 focus:outline-none focus:border-emerald-500"
            >
              <option value="">Sem setor (Fila Geral)</option>
              {sectors.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              Atendente de destino
            </label>
            <select
              value={moveToQueue ? '' : userId}
              disabled={moveToQueue}
              onChange={(e) => setUserId(e.target.value)}
              className="w-full text-sm border border-slate-300 rounded-xl px-3 py-2 focus:outline-none focus:border-emerald-500 disabled:bg-slate-100 disabled:text-slate-400"
            >
              <option value="">Enviar para fila do setor (sem atendente)</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} {u.isOnline ? '• Online' : '• Offline'}
                </option>
              ))}
            </select>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={moveToQueue}
              onChange={(e) => setMoveToQueue(e.target.checked)}
              className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
            />
            Devolver para a aba <strong>Aguardando</strong> (fila de espera)
          </label>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 transition"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-60 transition"
            >
              {submitting ? 'Transferindo...' : 'Confirmar Transferência'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
