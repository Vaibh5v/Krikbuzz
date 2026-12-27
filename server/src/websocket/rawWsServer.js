import { WebSocketServer } from 'ws';
import { verifyToken } from '../middleware/auth.js';
import { findMatchById } from '../repositories/matchRepository.js';
import { streamBallsSince } from '../repositories/ballRepository.js';
import { findUserById } from '../repositories/userRepository.js';

const OPEN_STATE = 1;

/**
 * Native WebSocket (/ws?matchId=<id>&since=<seq>) manager running side-by-side
 * with Socket.IO on the same `/ws` HTTP upgrade path.
 *
 * Clients sending `EIO=` query param are routed to Socket.IO.
 * Native WebSocket clients (e.g. `new WebSocket('ws://host/ws?matchId=demo&since=0')`)
 * are handled here with the exact same race-safe replay-to-live handoff.
 */
class RawWebSocketHub {
  constructor() {
    this.wss = new WebSocketServer({ noServer: true });
    this.rooms = new Map(); // matchId -> Set<clientState>
  }

  #sendJson(ws, payload) {
    if (ws.readyState !== OPEN_STATE) return false;
    try {
      ws.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }

  #addClient(matchId, clientState) {
    if (!this.rooms.has(matchId)) {
      this.rooms.set(matchId, new Set());
    }
    this.rooms.get(matchId).add(clientState);
  }

  #removeClient(matchId, clientState) {
    const room = this.rooms.get(matchId);
    if (!room) return;
    room.delete(clientState);
    if (room.size === 0) {
      this.rooms.delete(matchId);
    }
  }

  #deliverBall(clientState, ballEvent) {
    if (clientState.ws.readyState !== OPEN_STATE) return;
    if (clientState.replayState === 'replaying') {
      clientState.pendingBalls.push(ballEvent);
      return;
    }
    if (ballEvent.seq <= clientState.lastSentSeq) {
      return;
    }
    clientState.lastSentSeq = ballEvent.seq;
    this.#sendJson(clientState.ws, ballEvent);
  }

  handleUpgrade(req, socket, head) {
    this.wss.handleUpgrade(req, socket, head, (ws) => {
      this.#onConnection(ws, req).catch((err) => {
        console.error('[raw-ws] Connection setup error:', err.message);
        try {
          ws.close(1011, 'Internal server error');
        } catch {
          // ignore
        }
      });
    });
  }

  async #onConnection(ws, req) {
    const url = new URL(req.url || '/ws', `http://${req.headers.host || 'localhost'}`);
    const matchId = String(url.searchParams.get('matchId') || 'demo').trim();
    const rawSince = url.searchParams.get('since');

    if (!matchId || matchId.length > 80) {
      ws.close(1008, 'Invalid matchId');
      return;
    }

    let since = 0;
    if (rawSince !== null && rawSince !== '') {
      if (!/^\d+$/.test(rawSince)) {
        ws.close(1008, 'Invalid since sequence parameter');
        return;
      }
      since = Number(rawSince);
    }

    const match = await findMatchById(matchId);
    if (!match) {
      ws.close(1008, `Match "${matchId}" not found`);
      return;
    }

    // Optional bearer token for read-only public viewing; attaches user when valid
    let user = null;
    const authHeader = req.headers.authorization;
    const token =
      typeof authHeader === 'string' && /^Bearer\s+/i.test(authHeader)
        ? authHeader.replace(/^Bearer\s+/i, '').trim()
        : url.searchParams.get('token') || '';
    if (token) {
      try {
        const payload = verifyToken(token);
        user = await findUserById(payload.sub);
      } catch {
        user = null;
      }
    }

    const clientState = {
      ws,
      matchId,
      user,
      replayState: 'replaying',
      pendingBalls: [],
      lastSentSeq: since,
    };

    // Register immediately BEFORE querying DB so no live delivery during replay can be missed
    this.#addClient(matchId, clientState);

    ws.on('close', () => this.#removeClient(matchId, clientState));
    ws.on('error', () => this.#removeClient(matchId, clientState));

    // Keep connection alive with lightweight ping/pong support
    ws.on('message', (data) => {
      try {
        const parsed = JSON.parse(String(data));
        if (parsed?.type === 'ping') {
          this.#sendJson(ws, { type: 'pong' });
        }
      } catch {
        // Ignore malformed client frames on read-only feed
      }
    });

    try {
      let highSeq = since;
      const { count } = await streamBallsSince(matchId, since, (ball) => {
        if (ws.readyState !== OPEN_STATE) return;
        if (ball.seq > highSeq) {
          highSeq = ball.seq;
          this.#sendJson(ws, { ...ball, replay: true });
        }
      });

      // Drain buffered live deliveries strictly after highSeq, sorted & deduplicated
      const buffered = clientState.pendingBalls
        .filter((b) => b.seq > highSeq)
        .sort((a, b) => a.seq - b.seq);

      const seen = new Set();
      for (const liveBall of buffered) {
        if (seen.has(liveBall.seq) || liveBall.seq <= highSeq) continue;
        seen.add(liveBall.seq);
        highSeq = liveBall.seq;
        this.#sendJson(ws, liveBall);
      }

      clientState.pendingBalls = [];
      clientState.lastSentSeq = highSeq;
      clientState.replayState = 'live';

      this.#sendJson(ws, {
        type: 'replay_complete',
        matchId,
        since,
        replayedCount: count,
        lastSeq: highSeq,
      });
    } catch (err) {
      console.error(`[raw-ws] Replay failed for match="${matchId}" since=${since}:`, err.message);
      clientState.replayState = 'live';
      this.#sendJson(ws, { type: 'error', message: 'Failed to replay missed deliveries' });
    }
  }

  broadcastBall(matchId, ballEvent) {
    const room = this.rooms.get(matchId);
    if (!room) return;
    for (const clientState of room) {
      this.#deliverBall(clientState, ballEvent);
    }
  }

  broadcastEvent(matchId, eventName, payload) {
    const room = this.rooms.get(matchId);
    if (!room) return;
    const frame =
      payload && typeof payload === 'object' && payload.type
        ? payload
        : { type: eventName, ...(typeof payload === 'object' ? payload : { data: payload }) };
    for (const clientState of room) {
      this.#sendJson(clientState.ws, frame);
    }
  }

  close() {
    for (const room of this.rooms.values()) {
      for (const clientState of room) {
        try {
          clientState.ws.close(1001, 'Server shutting down');
        } catch {
          // ignore
        }
      }
    }
    this.rooms.clear();
    this.wss.close();
  }
}

export const rawWsHub = new RawWebSocketHub();
