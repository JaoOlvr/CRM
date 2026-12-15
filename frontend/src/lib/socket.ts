import { io, Socket } from 'socket.io-client';

const SOCKET_URL = (
  import.meta.env.VITE_SOCKET_URL ||
  import.meta.env.VITE_API_URL ||
  window.location.origin
).replace(/\/+$/, '');

// Na Vercel Serverless (domínios *.vercel.app ou quando VITE_DISABLE_SOCKET=true),
// evita tentativas infinitas de WebSocket e ativa automaticamente o polling inteligente.
export function isSocketDisabled(): boolean {
  if (import.meta.env.VITE_DISABLE_SOCKET === 'true') return true;
  if (SOCKET_URL.includes('.vercel.app')) return true;
  return false;
}

let socket: Socket | null = null;

export function connectSocket(token: string): Socket | null {
  if (isSocketDisabled()) {
    return null;
  }

  if (socket) {
    socket.disconnect();
  }

  socket = io(SOCKET_URL, {
    auth: { token },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: 3,
    reconnectionDelay: 2000,
  });

  return socket;
}

export function disconnectSocket(): void {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}

export function getSocket(): Socket | null {
  return socket;
}
