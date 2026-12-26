import { io, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '@shatranj/shared';
import { getSocketAuth } from './client';

export type ArenaSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

let socketInstance: ArenaSocket | null = null;

export function getArenaSocket(): ArenaSocket {
  if (!socketInstance) {
    const url = import.meta.env.VITE_SOCKET_URL || undefined;
    socketInstance = io(url, {
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 600,
      reconnectionDelayMax: 4000,
      transports: ['polling', 'websocket'],
      auth: () => getSocketAuth(),
    });
  }
  return socketInstance;
}
