import { Server } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { getAllowedOrigins } from '../config/env.js';
import { getRedisClients } from '../config/redis.js';
import { verifyToken } from '../middleware/auth.js';
import { findMatchById } from '../repositories/matchRepository.js';
import { getBallsSince, streamBallsSince } from '../repositories/ballRepository.js';
import { findUserById } from '../repositories/userRepository.js';
import { rawWsHub } from './rawWsServer.js';

let ioInstance = null;

/**
 * Per-socket replay state on the local Node instance.
 * Guarantees race-safe replay-to-live handoff:
 *   - While a socket is in `replaying` state, any locally emitted live ball event is queued
 *     in `socket.data.pendingBalls` instead of being emitted out of order.
 *   - Once the DB replay completes, missed balls are flushed strictly in ascending `seq`,
 *     then queued live events with `seq > lastReplayedSeq` are flushed ascending,
 *     and only then is the socket transitioned to `live` mode.
 */
function deliverBallToLocalSocket(socket, ballEvent) {
  if (socket.data.replayState === 'replaying') {
    socket.data.pendingBalls.push(ballEvent);
    return;
  }
  if (ballEvent.seq <= (socket.data.lastSentSeq || 0)) {
    return;
  }
  socket.data.lastSentSeq = ballEvent.seq;
  socket.emit('ball', ballEvent);
}

function getRoomName(matchId) {
  return `match:${matchId}`;
}

export function createSocketServer(httpServer) {
  const allowedOrigins = getAllowedOrigins();

  const io = new Server(httpServer, {
    path: '/ws',
    cors: {
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(new Error('WebSocket CORS origin denied'));
      },
      credentials: true,
    },
    transports: ['websocket', 'polling'],
    pingInterval: 20000,
    pingTimeout: 20000,
  });

  // Attach Redis adapter when Redis is available for multi-instance fan-out
  const redis = getRedisClients();
  if (redis?.pubClient && redis?.subClient) {
    io.adapter(createAdapter(redis.pubClient, redis.subClient));
    console.log('[ws] Socket.IO Redis adapter attached for multi-instance event distribution');
  } else {
    console.warn('[ws] Running Socket.IO with in-memory adapter (single-instance mode)');
  }

  // Handshake authentication & query validation
  io.use(async (socket, next) => {
    try {
      const matchId = String(socket.handshake.query.matchId || 'demo').trim();
      if (!matchId || matchId.length > 80) {
        return next(new Error('Invalid matchId'));
      }

      const rawSince = socket.handshake.query.since;
      let since = 0;
      if (rawSince !== undefined && rawSince !== '') {
        if (!/^\d+$/.test(String(rawSince))) {
          return next(new Error('Invalid since sequence parameter'));
        }
        since = Number(rawSince);
      }

      const match = await findMatchById(matchId);
      if (!match) {
        return next(new Error(`Match "${matchId}" not found`));
      }

      // Public match viewing is allowed; attach authenticated user if a valid token is provided
      const token =
        socket.handshake.auth?.token ||
        (typeof socket.handshake.headers.authorization === 'string'
          ? socket.handshake.headers.authorization.replace(/^Bearer\s+/i, '')
          : '');

      if (token) {
        try {
          const payload = verifyToken(token);
          const user = await findUserById(payload.sub);
          if (user) socket.data.user = user;
        } catch {
          // Invalid token still allows read-only public match feed; privileged actions remain blocked
          socket.data.user = null;
        }
      }

      socket.data.matchId = matchId;
      socket.data.since = since;
      socket.data.replayState = 'replaying';
      socket.data.pendingBalls = [];
      socket.data.lastSentSeq = since;
      return next();
    } catch (err) {
      return next(err);
    }
  });

  io.on('connection', async (socket) => {
    const matchId = socket.data.matchId;
    const since = socket.data.since;
    const room = getRoomName(matchId);

    // Join the match room immediately so no event emitted during replay is missed
    socket.join(room);

    try {
      let highSeq = since;

      // 1. Stream ALL persisted replay deliveries strictly in ascending sequence order (zero 500-ball gap)
      const { count } = await streamBallsSince(matchId, since, (ball) => {
        if (ball.seq > highSeq) {
          highSeq = ball.seq;
          socket.emit('ball', { ...ball, replay: true });
        }
      });

      // 2. Drain any live deliveries buffered while the replay query was executing
      const buffered = socket.data.pendingBalls
        .filter((b) => b.seq > highSeq)
        .sort((a, b) => a.seq - b.seq);

      const seen = new Set();
      for (const liveBall of buffered) {
        if (seen.has(liveBall.seq) || liveBall.seq <= highSeq) continue;
        seen.add(liveBall.seq);
        highSeq = liveBall.seq;
        socket.emit('ball', liveBall);
      }

      socket.data.pendingBalls = [];
      socket.data.lastSentSeq = highSeq;
      socket.data.replayState = 'live';

      socket.emit('replay_complete', {
        type: 'replay_complete',
        matchId,
        since,
        replayedCount: count,
        lastSeq: highSeq,
      });
    } catch (err) {
      console.error(`[ws] Replay failed for match="${matchId}" since=${since}:`, err.message);
      socket.data.replayState = 'live';
      socket.emit('error_event', {
        type: 'error',
        message: 'Failed to replay missed deliveries',
      });
    }

    // Allow client to request an explicit catch-up gap fill if needed
    socket.on('sync_since', async (payload, ack) => {
      try {
        const requested = Number(payload?.since ?? 0);
        if (!Number.isInteger(requested) || requested < 0) {
          if (typeof ack === 'function') ack({ error: 'Invalid sequence number' });
          return;
        }
        const balls = await getBallsSince(matchId, requested);
        if (typeof ack === 'function') {
          ack({ balls });
        }
      } catch {
        if (typeof ack === 'function') ack({ error: 'Failed to fetch missed deliveries' });
      }
    });
  });

  // Dual-protocol HTTP upgrade dispatcher on `/ws`:
  //   - Requests with `EIO=` query parameter -> Socket.IO (existing frontend & socket.io-client tests)
  //   - Requests without `EIO=` on `/ws`     -> Native raw WebSocket (`ws` / browser `WebSocket`)
  const socketIoUpgradeListeners = httpServer.listeners('upgrade').slice();
  httpServer.removeAllListeners('upgrade');
  httpServer.on('upgrade', (req, socket, head) => {
    const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = parsedUrl.pathname.replace(/\/+$/, '') || '/';
    const isSocketIo = parsedUrl.searchParams.has('EIO');

    if (pathname === '/ws' && !isSocketIo) {
      rawWsHub.handleUpgrade(req, socket, head);
      return;
    }

    for (const listener of socketIoUpgradeListeners) {
      listener.call(httpServer, req, socket, head);
    }
  });

  io.on('close', () => rawWsHub.close());

  ioInstance = io;
  return io;
}

export function getIO() {
  return ioInstance;
}

/**
 * Broadcast a committed ball event to all sockets in the match room.
 * Uses local replay-aware delivery so reconnecting sockets on this node never see
 * out-of-order or duplicate events, AND publishes through Redis adapter to peer nodes.
 */
export async function broadcastBallEvent(matchId, ballEvent) {
  if (!ioInstance) return;
  const room = getRoomName(matchId);

  // Deliver to local Socket.IO sockets respecting per-socket replay buffer
  const localSocketIds = ioInstance.sockets.adapter.rooms.get(room) || new Set();
  for (const sid of localSocketIds) {
    const socket = ioInstance.sockets.sockets.get(sid);
    if (socket) {
      deliverBallToLocalSocket(socket, ballEvent);
    }
  }

  // Deliver to local native raw WebSocket clients respecting per-socket replay buffer
  rawWsHub.broadcastBall(matchId, ballEvent);

  // Also forward to remote backend instances via Redis adapter when Redis is active.
  // Socket.IO serverSideEmit excludes the emitting instance, preventing duplicate local delivery.
  if (getRedisClients()?.pubClient) {
    ioInstance.serverSideEmit('krikbuzz:remote_ball', { matchId, ballEvent });
  }
}

export function attachRemoteBallListener(io) {
  io.on('krikbuzz:remote_ball', ({ matchId, ballEvent }) => {
    const room = getRoomName(matchId);
    const localSocketIds = io.sockets.adapter.rooms.get(room) || new Set();
    for (const sid of localSocketIds) {
      const socket = io.sockets.sockets.get(sid);
      if (socket) deliverBallToLocalSocket(socket, ballEvent);
    }
    rawWsHub.broadcastBall(matchId, ballEvent);
  });
}

export function broadcastToMatch(matchId, eventName, payload) {
  if (!ioInstance) return;
  ioInstance.to(getRoomName(matchId)).emit(eventName, payload);
  rawWsHub.broadcastEvent(matchId, eventName, payload);
}
