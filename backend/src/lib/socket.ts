import { Server as HttpServer } from 'http';
import { Server as SocketIOServer, Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { prisma } from './prisma';

export interface AuthTokenPayload {
  userId: string;
  tenantId: string;
  role: 'ADMIN' | 'AGENT';
  email: string;
}

interface AuthenticatedSocket extends Socket {
  data: {
    auth?: AuthTokenPayload;
  };
}

let ioInstance: SocketIOServer | null = null;

// Controla múltiplas abas conectadas do mesmo usuário antes de marcar offline
const userConnectionCount = new Map<string, number>();

export function getTenantRoom(tenantId: string): string {
  return `tenant:${tenantId}`;
}

export function initSocket(httpServer: HttpServer): SocketIOServer {
  ioInstance = new SocketIOServer(httpServer, {
    cors: {
      origin: env.frontendUrl.split(',').map((u) => u.trim()),
      credentials: true,
    },
  });

  ioInstance.use((socket: AuthenticatedSocket, next) => {
    const rawToken =
      (socket.handshake.auth?.token as string | undefined) ||
      (socket.handshake.headers.authorization?.replace(/^Bearer\s+/i, '') as string | undefined);

    if (!rawToken) {
      return next(new Error('Token de autenticação ausente no Socket.io'));
    }

    try {
      const payload = jwt.verify(rawToken, env.jwtSecret) as AuthTokenPayload;
      socket.data.auth = payload;
      return next();
    } catch {
      return next(new Error('Token inválido ou expirado'));
    }
  });

  ioInstance.on('connection', async (socket: AuthenticatedSocket) => {
    const auth = socket.data.auth;
    if (!auth) {
      socket.disconnect(true);
      return;
    }

    const room = getTenantRoom(auth.tenantId);
    await socket.join(room);

    const prevCount = userConnectionCount.get(auth.userId) ?? 0;
    userConnectionCount.set(auth.userId, prevCount + 1);

    if (prevCount === 0) {
      try {
        await prisma.user.update({
          where: { id: auth.userId },
          data: { isOnline: true },
        });
        ioInstance?.to(room).emit('user_status', {
          userId: auth.userId,
          isOnline: true,
        });
      } catch (err) {
        console.error('Erro ao atualizar status online do usuário:', err);
      }
    }

    socket.on('disconnect', async () => {
      const current = (userConnectionCount.get(auth.userId) ?? 1) - 1;
      if (current <= 0) {
        userConnectionCount.delete(auth.userId);
        try {
          await prisma.user.update({
            where: { id: auth.userId },
            data: { isOnline: false },
          });
          ioInstance?.to(room).emit('user_status', {
            userId: auth.userId,
            isOnline: false,
          });
        } catch (err) {
          console.error('Erro ao atualizar status offline do usuário:', err);
        }
      } else {
        userConnectionCount.set(auth.userId, current);
      }
    });
  });

  return ioInstance;
}

export function getIO(): SocketIOServer {
  if (!ioInstance) {
    throw new Error('Socket.io ainda não foi inicializado.');
  }
  return ioInstance;
}

export function emitToTenant(tenantId: string, event: string, payload: unknown): void {
  if (!ioInstance) return;
  ioInstance.to(getTenantRoom(tenantId)).emit(event, payload);
}
