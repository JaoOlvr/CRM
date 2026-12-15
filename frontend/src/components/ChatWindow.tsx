import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCheck,
  Send,
  UserPlus,
  ArrowRightLeft,
  CheckCircle2,
  RotateCcw,
  PanelRight,
  Zap,
  FileText,
  Mic,
  Image as ImageIcon,
  MessageSquare,
  Paperclip,
  X,
  Trash2,
  Download,
  Shuffle,
} from 'lucide-react';
import { Message, QuickReply, Ticket } from '../types';
import { formatPhone, formatTime, getInitials } from '../lib/format';
import { resolveMediaUrl } from '../lib/api';

interface ChatWindowProps {
  ticket: Ticket | null;
  messages: Message[];
  loadingMessages: boolean;
  quickReplies: QuickReply[];
  showCrmPanel: boolean;
  onToggleCrmPanel: () => void;
  onSendMessage: (content: string) => Promise<void>;
  onSendMedia: (file: File, caption?: string) => Promise<void>;
  onAcceptTicket: () => Promise<void>;
  onAutoAssignTicket: () => Promise<void>;
  onOpenTransfer: () => void;
  onCloseTicket: () => Promise<void>;
  onReopenTicket: () => Promise<void>;
}

const StatusTicks: React.FC<{ status: Message['status'] }> = ({ status }) => {
  if (status === 'READ') {
    return <CheckCheck className="w-3.5 h-3.5 text-sky-500 inline-block" />;
  }
  if (status === 'DELIVERED') {
    return <CheckCheck className="w-3.5 h-3.5 text-slate-400 inline-block" />;
  }
  return <Check className="w-3.5 h-3.5 text-slate-400 inline-block" />;
};

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const ChatWindow: React.FC<ChatWindowProps> = ({
  ticket,
  messages,
  loadingMessages,
  quickReplies,
  showCrmPanel,
  onToggleCrmPanel,
  onSendMessage,
  onSendMedia,
  onAcceptTicket,
  onAutoAssignTicket,
  onOpenTransfer,
  onCloseTicket,
  onReopenTicket,
}) => {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [activeQuickIndex, setActiveQuickIndex] = useState(0);

  // Anexo selecionado
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [pendingPreviewUrl, setPendingPreviewUrl] = useState<string | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  // Gravação de áudio (MediaRecorder)
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [recordingError, setRecordingError] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<number | null>(null);
  const cancelRecordingRef = useRef<boolean>(false);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, ticket?.id]);

  useEffect(() => {
    setDraft('');
    clearPendingFile();
    stopRecording(true);
  }, [ticket?.id]);

  useEffect(() => {
    return () => {
      if (pendingPreviewUrl) URL.revokeObjectURL(pendingPreviewUrl);
      if (recordingTimerRef.current) window.clearInterval(recordingTimerRef.current);
    };
  }, [pendingPreviewUrl]);

  const clearPendingFile = () => {
    if (pendingPreviewUrl) {
      URL.revokeObjectURL(pendingPreviewUrl);
    }
    setPendingFile(null);
    setPendingPreviewUrl(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (pendingPreviewUrl) URL.revokeObjectURL(pendingPreviewUrl);
    setPendingFile(file);
    if (file.type.startsWith('image/')) {
      setPendingPreviewUrl(URL.createObjectURL(file));
    } else {
      setPendingPreviewUrl(null);
    }
    textareaRef.current?.focus();
  };

  const startRecording = async () => {
    setRecordingError(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setRecordingError('Seu navegador não suporta gravação de áudio.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/ogg;codecs=opus')
          ? 'audio/ogg;codecs=opus'
          : 'audio/webm';

      const recorder = new MediaRecorder(stream, { mimeType: preferredMime });
      audioChunksRef.current = [];
      cancelRecordingRef.current = false;

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (recordingTimerRef.current) {
          window.clearInterval(recordingTimerRef.current);
          recordingTimerRef.current = null;
        }
        setIsRecording(false);
        setRecordingSeconds(0);

        if (cancelRecordingRef.current || audioChunksRef.current.length === 0) {
          return;
        }

        const ext = preferredMime.includes('ogg') ? 'ogg' : 'webm';
        const blob = new Blob(audioChunksRef.current, { type: preferredMime.split(';')[0] });
        const audioFile = new File([blob], `audio-${Date.now()}.${ext}`, {
          type: preferredMime.split(';')[0],
        });

        setSending(true);
        try {
          await onSendMedia(audioFile);
        } finally {
          setSending(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      setRecordingSeconds(0);
      recordingTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);
    } catch {
      setRecordingError('Permissão do microfone negada ou microfone indisponível.');
    }
  };

  const stopRecording = (cancel: boolean) => {
    cancelRecordingRef.current = cancel;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      setIsRecording(false);
      setRecordingSeconds(0);
      if (recordingTimerRef.current) {
        window.clearInterval(recordingTimerRef.current);
        recordingTimerRef.current = null;
      }
    }
  };

  // Filtro de respostas rápidas quando o texto começa com "/"
  const showQuickMenu = !pendingFile && draft.startsWith('/');
  const quickQuery = showQuickMenu ? draft.slice(1).toLowerCase() : '';

  const filteredQuickReplies = useMemo(() => {
    if (!showQuickMenu) return [];
    return quickReplies.filter(
      (qr) =>
        qr.shortcut.toLowerCase().includes(quickQuery) ||
        qr.title.toLowerCase().includes(quickQuery) ||
        qr.content.toLowerCase().includes(quickQuery)
    );
  }, [quickReplies, quickQuery, showQuickMenu]);

  useEffect(() => {
    setActiveQuickIndex(0);
  }, [quickQuery, showQuickMenu]);

  const applyQuickReply = (qr: QuickReply) => {
    setDraft(qr.content);
    textareaRef.current?.focus();
  };

  const handleSend = async () => {
    if (sending || !ticket || ticket.status === 'CLOSED') return;

    if (pendingFile) {
      const fileToSend = pendingFile;
      const caption = draft.trim();
      setSending(true);
      clearPendingFile();
      setDraft('');
      try {
        await onSendMedia(fileToSend, caption || undefined);
      } catch {
        setDraft(caption);
      } finally {
        setSending(false);
        textareaRef.current?.focus();
      }
      return;
    }

    const trimmed = draft.trim();
    if (!trimmed) return;

    setSending(true);
    setDraft('');
    try {
      await onSendMessage(trimmed);
    } catch {
      setDraft(trimmed);
    } finally {
      setSending(false);
      textareaRef.current?.focus();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (showQuickMenu && filteredQuickReplies.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveQuickIndex((prev) => (prev + 1) % filteredQuickReplies.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveQuickIndex(
          (prev) => (prev - 1 + filteredQuickReplies.length) % filteredQuickReplies.length
        );
        return;
      }
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        applyQuickReply(filteredQuickReplies[activeQuickIndex]);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setDraft('');
        return;
      }
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const runAction = async (fn: () => Promise<void>) => {
    setActionBusy(true);
    try {
      await fn();
    } finally {
      setActionBusy(false);
    }
  };

  if (!ticket) {
    return (
      <main className="flex-1 bg-slate-50 flex flex-col items-center justify-center p-8 text-center">
        <div className="w-16 h-16 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center mb-4">
          <MessageSquare className="w-8 h-8" />
        </div>
        <h3 className="text-lg font-bold text-slate-800">Central de Atendimento BeeChat</h3>
        <p className="text-sm text-slate-500 max-w-sm mt-1">
          Selecione uma conversa na lista ao lado para visualizar o histórico completo, assumir um
          ticket da fila ou enviar textos, imagens, áudios e documentos pelo WhatsApp.
        </p>
      </main>
    );
  }

  return (
    <main className="flex-1 flex flex-col h-full min-w-0 bg-slate-100">
      {/* Cabeçalho do Chat */}
      <header className="h-[68px] shrink-0 bg-white border-b border-slate-200 px-5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          {ticket.contact.profilePicUrl ? (
            <img
              src={ticket.contact.profilePicUrl}
              alt={ticket.contact.name}
              className="w-10 h-10 rounded-full object-cover border border-slate-200 shrink-0"
            />
          ) : (
            <div className="w-10 h-10 rounded-full bg-emerald-100 text-emerald-800 font-bold text-sm flex items-center justify-center shrink-0">
              {getInitials(ticket.contact.name)}
            </div>
          )}

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="font-bold text-sm text-slate-800 truncate">{ticket.contact.name}</h3>
              {ticket.sector && (
                <span
                  className="text-[10px] font-semibold px-2 py-0.5 rounded-full text-white shrink-0"
                  style={{ backgroundColor: ticket.sector.color }}
                >
                  {ticket.sector.name}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 truncate">
              {formatPhone(ticket.contact.phone)}
              {ticket.user ? ` • Atendente: ${ticket.user.name}` : ' • Na fila de espera'}
            </p>
          </div>
        </div>

        {/* Botões de Ação */}
        <div className="flex items-center gap-2 shrink-0">
          {ticket.status === 'WAITING' && (
            <>
              <button
                disabled={actionBusy}
                onClick={() => runAction(onAcceptTicket)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm transition disabled:opacity-60"
              >
                <UserPlus className="w-3.5 h-3.5" />
                Assumir
              </button>

              <button
                disabled={actionBusy}
                onClick={() => runAction(onAutoAssignTicket)}
                title="Distribuir automaticamente via Round-Robin para um agente online"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-semibold transition disabled:opacity-60"
              >
                <Shuffle className="w-3.5 h-3.5" />
                Distribuir
              </button>
            </>
          )}

          {ticket.status !== 'CLOSED' && (
            <>
              <button
                disabled={actionBusy}
                onClick={onOpenTransfer}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition disabled:opacity-60"
              >
                <ArrowRightLeft className="w-3.5 h-3.5" />
                Transferir
              </button>

              <button
                disabled={actionBusy}
                onClick={() => runAction(onCloseTicket)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold transition disabled:opacity-60"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Finalizar
              </button>
            </>
          )}

          {ticket.status === 'CLOSED' && (
            <button
              disabled={actionBusy}
              onClick={() => runAction(onReopenTicket)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition disabled:opacity-60"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reabrir Atendimento
            </button>
          )}

          <button
            onClick={onToggleCrmPanel}
            title={showCrmPanel ? 'Ocultar painel do CRM' : 'Exibir painel do CRM'}
            className={`p-2 rounded-xl border transition ${
              showCrmPanel
                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                : 'bg-white border-slate-200 text-slate-500 hover:text-slate-700'
            }`}
          >
            <PanelRight className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Histórico de Mensagens */}
      <div className="flex-1 overflow-y-auto px-6 py-5 space-y-3 chat-wallpaper">
        {loadingMessages ? (
          <div className="text-center text-xs text-slate-500 py-8">Carregando histórico...</div>
        ) : messages.length === 0 ? (
          <div className="text-center text-xs text-slate-500 bg-white/80 backdrop-blur rounded-xl px-4 py-3 max-w-sm mx-auto border border-slate-200">
            Nenhuma mensagem trocada ainda. Envie uma saudação ou anexo para iniciar o atendimento.
          </div>
        ) : (
          messages.map((msg) => {
            const mediaSrc = resolveMediaUrl(msg.mediaUrl);
            const hideDefaultMediaText =
              (msg.mediaType === 'IMAGE' && (msg.content === 'Imagem enviada' || msg.content === '[Imagem]')) ||
              (msg.mediaType === 'AUDIO' && (msg.content === 'Áudio enviado' || msg.content === '[Áudio]'));

            return (
              <div
                key={msg.id}
                className={`flex ${msg.fromMe ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[72%] rounded-2xl px-3.5 py-2.5 shadow-sm text-sm leading-relaxed relative ${
                    msg.fromMe
                      ? 'bg-emerald-100 text-slate-900 rounded-tr-sm border border-emerald-200/70'
                      : 'bg-white text-slate-800 rounded-tl-sm border border-slate-200/80'
                  }`}
                >
                  {/* Imagem */}
                  {msg.mediaType === 'IMAGE' && (
                    <div className="mb-1.5">
                      {mediaSrc ? (
                        <button
                          type="button"
                          onClick={() => setLightboxUrl(mediaSrc)}
                          className="block rounded-xl overflow-hidden border border-slate-200/80 hover:opacity-95 transition"
                        >
                          <img
                            src={mediaSrc}
                            alt={msg.content || 'Imagem'}
                            className="max-h-64 max-w-full object-cover"
                          />
                        </button>
                      ) : (
                        <div className="flex items-center gap-1.5 text-xs text-slate-500 bg-slate-100 px-2.5 py-1.5 rounded-lg">
                          <ImageIcon className="w-4 h-4" /> Imagem recebida
                        </div>
                      )}
                    </div>
                  )}

                  {/* Áudio */}
                  {msg.mediaType === 'AUDIO' && (
                    <div className="mb-1.5">
                      {mediaSrc ? (
                        <audio controls src={mediaSrc} className="w-64 max-w-full h-10" />
                      ) : (
                        <div className="flex items-center gap-1.5 text-xs text-slate-500 bg-slate-100 px-2.5 py-1.5 rounded-lg">
                          <Mic className="w-4 h-4" /> Mensagem de áudio
                        </div>
                      )}
                    </div>
                  )}

                  {/* Documento / PDF */}
                  {msg.mediaType === 'DOCUMENT' && (
                    <div className="mb-1.5 flex items-center justify-between gap-3 text-xs text-slate-700 bg-white/75 border border-slate-200/70 px-3 py-2.5 rounded-xl">
                      <div className="flex items-center gap-2 min-w-0">
                        <FileText className="w-5 h-5 text-emerald-600 shrink-0" />
                        <span className="font-medium truncate">{msg.content || 'Documento'}</span>
                      </div>
                      {mediaSrc && (
                        <a
                          href={mediaSrc}
                          target="_blank"
                          rel="noreferrer"
                          download
                          className="p-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 shrink-0"
                          title="Baixar arquivo"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  )}

                  {!hideDefaultMediaText && msg.mediaType !== 'DOCUMENT' && (
                    <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                  )}

                  <div className="mt-1 flex items-center justify-end gap-1 text-[10px] text-slate-500">
                    <span>{formatTime(msg.createdAt)}</span>
                    {msg.fromMe && <StatusTicks status={msg.status} />}
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Caixa de Envio + Anexo + Gravador de Áudio + Respostas Rápidas ("/") */}
      <footer className="bg-white border-t border-slate-200 p-3.5 relative space-y-2.5">
        {/* Popover de Respostas Rápidas */}
        {showQuickMenu && (
          <div className="absolute bottom-full left-4 right-4 mb-2 bg-white rounded-xl shadow-xl border border-slate-200 overflow-hidden z-20 max-h-64 overflow-y-auto">
            <div className="px-3 py-2 bg-slate-50 border-b border-slate-100 flex items-center justify-between text-[11px] font-semibold text-slate-500">
              <span className="flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-amber-500" />
                Respostas Rápidas (Enter para inserir)
              </span>
              <span>Esc para fechar</span>
            </div>
            {filteredQuickReplies.length === 0 ? (
              <div className="px-4 py-3 text-xs text-slate-400">
                Nenhuma resposta rápida encontrada para &ldquo;{draft}&rdquo;.
              </div>
            ) : (
              filteredQuickReplies.map((qr, idx) => (
                <button
                  key={qr.id}
                  type="button"
                  onClick={() => applyQuickReply(qr)}
                  className={`w-full text-left px-3.5 py-2.5 border-b border-slate-50 last:border-0 transition ${
                    idx === activeQuickIndex ? 'bg-emerald-50' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded">
                      /{qr.shortcut}
                    </span>
                    <span className="text-xs font-semibold text-slate-700">{qr.title}</span>
                  </div>
                  <p className="text-xs text-slate-500 truncate mt-0.5">{qr.content}</p>
                </button>
              ))
            )}
          </div>
        )}

        {/* Erro de microfone */}
        {recordingError && (
          <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
            <span>{recordingError}</span>
            <button onClick={() => setRecordingError(null)} className="text-rose-500 hover:text-rose-700">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Preview do arquivo anexado */}
        {pendingFile && (
          <div className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-emerald-50/80 border border-emerald-200">
            <div className="flex items-center gap-3 min-w-0">
              {pendingPreviewUrl ? (
                <img
                  src={pendingPreviewUrl}
                  alt={pendingFile.name}
                  className="w-11 h-11 rounded-lg object-cover border border-emerald-200 shrink-0"
                />
              ) : (
                <div className="w-10 h-10 rounded-lg bg-white border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
                  {pendingFile.type.startsWith('audio/') ? (
                    <Mic className="w-5 h-5" />
                  ) : (
                    <FileText className="w-5 h-5" />
                  )}
                </div>
              )}
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-800 truncate">{pendingFile.name}</p>
                <p className="text-[11px] text-slate-500">
                  {formatFileSize(pendingFile.size)} • Adicione uma legenda opcional abaixo ou clique em Enviar
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={clearPendingFile}
              className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-white transition"
              title="Remover anexo"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          accept="image/*,audio/*,.pdf,.doc,.docx,.xls,.xlsx,.txt,.csv,.zip,.mp4"
          onChange={handleFileSelected}
        />

        {ticket.status === 'CLOSED' ? (
          <div className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-xl px-4 py-3">
            <span className="text-xs text-slate-600 font-medium">
              Este atendimento está finalizado. Reabra-o para voltar a enviar mensagens.
            </span>
            <button
              disabled={actionBusy}
              onClick={() => runAction(onReopenTicket)}
              className="text-xs font-semibold text-emerald-700 hover:text-emerald-800"
            >
              Reabrir agora
            </button>
          </div>
        ) : isRecording ? (
          <div className="flex items-center justify-between gap-3 bg-rose-50 border border-rose-200 rounded-xl px-4 py-2.5">
            <div className="flex items-center gap-2.5 text-rose-700">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-600 animate-pulse" />
              <span className="text-xs font-bold">Gravando áudio</span>
              <span className="text-xs font-mono bg-white px-2 py-0.5 rounded border border-rose-200">
                {formatDuration(recordingSeconds)}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => stopRecording(true)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold"
              >
                <Trash2 className="w-3.5 h-3.5" /> Cancelar
              </button>
              <button
                type="button"
                onClick={() => stopRecording(false)}
                className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
              >
                <Send className="w-3.5 h-3.5" /> Enviar Áudio
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-end gap-2">
            {/* Atalho Respostas Rápidas */}
            <button
              type="button"
              onClick={() => {
                clearPendingFile();
                setDraft((prev) => (prev.startsWith('/') ? '' : '/'));
                textareaRef.current?.focus();
              }}
              title="Respostas rápidas (atalho /)"
              className={`h-10 w-10 shrink-0 rounded-xl flex items-center justify-center border transition ${
                showQuickMenu
                  ? 'bg-amber-50 border-amber-300 text-amber-600'
                  : 'bg-slate-50 border-slate-200 text-slate-500 hover:text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Zap className="w-4 h-4" />
            </button>

            {/* Botão Anexar Mídia */}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Anexar imagem, PDF, documento ou áudio"
              className={`h-10 w-10 shrink-0 rounded-xl flex items-center justify-center border transition ${
                pendingFile
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                  : 'bg-slate-50 border-slate-200 text-slate-500 hover:text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Paperclip className="w-4 h-4" />
            </button>

            {/* Campo de texto / legenda */}
            <div className="flex-1 relative">
              <textarea
                ref={textareaRef}
                rows={1}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={
                  pendingFile
                    ? 'Legenda opcional (Enter para enviar)...'
                    : ticket.status === 'WAITING'
                      ? 'Escreva para assumir e responder (/ respostas rápidas)...'
                      : 'Digite sua mensagem... (/ para respostas rápidas)'
                }
                className="w-full resize-none h-10 max-h-32 px-3.5 py-2.5 text-sm leading-5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
              />
            </div>

            {/* Botão Microfone (quando não há texto nem anexo) ou Enviar */}
            {!draft.trim() && !pendingFile ? (
              <button
                type="button"
                disabled={sending}
                onClick={startRecording}
                title="Gravar mensagem de áudio"
                className="h-10 px-3.5 shrink-0 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-semibold text-xs flex items-center gap-1.5 shadow-sm transition"
              >
                <Mic className="w-4 h-4" />
                Áudio
              </button>
            ) : (
              <button
                type="button"
                disabled={sending}
                onClick={handleSend}
                className="h-10 px-4 shrink-0 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold text-xs flex items-center gap-1.5 shadow-sm transition"
              >
                <Send className="w-4 h-4" />
                {sending ? 'Enviando...' : 'Enviar'}
              </button>
            )}
          </div>
        )}
      </footer>

      {/* Lightbox de Imagem */}
      {lightboxUrl && (
        <div
          onClick={() => setLightboxUrl(null)}
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-6"
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            className="absolute top-5 right-5 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxUrl}
            alt="Visualização ampliada"
            className="max-h-[85vh] max-w-[90vw] rounded-xl shadow-2xl object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </main>
  );
};
