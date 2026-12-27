import { io } from 'socket.io-client';
import { getStoredToken } from './api.js';

const WS_BASE = (import.meta.env.VITE_WS_URL || window.location.origin).replace(/\/$/, '');

/**
 * Create a Socket.IO connection bound to `/ws?matchId=<id>&since=<seq>`.
 */
export function createMatchSocket({ matchId, since = 0 }) {
  const token = getStoredToken();
  return io(WS_BASE, {
    path: '/ws',
    query: {
      matchId,
      since: String(Math.max(0, Number(since) || 0)),
    },
    auth: token ? { token } : undefined,
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 800,
    reconnectionDelayMax: 5000,
  });
}

