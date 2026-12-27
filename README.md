# Krikbuzz Live — Real-Time Cricket Match Centre with AI

Krikbuzz Live is a full-stack, JavaScript (ES Modules) real-time cricket match centre featuring a live server-side simulator, authoritative PostgreSQL ball ledger, race-safe Socket.IO replay-to-live delivery, next-over fan predictions with leaderboard rankings, moderated real-time chat, asynchronous AI commentary, and grounded **Ask the Match** Q&A.

## Stack

- **Frontend:** React 19, Vite 6, React Router 7, Socket.IO Client, CSS custom properties (mobile-first dark-navy cricket design system)
- **Backend:** Node.js, Express 4, Socket.IO 4, Zod, bcryptjs, jsonwebtoken, Helmet, CORS
- **Database:** PostgreSQL (`pg` with parameterized queries & transactions)
- **Scaling / Multi-instance:** Redis + `@socket.io/redis-adapter` + Redis sliding-window rate limiter (graceful single-node fallback in local dev)
- **AI Providers:** Configurable (`gemini`, `groq`, `openrouter`, or `none` with deterministic fallbacks)
- **Testing:** Vitest, Supertest, Testing Library (jsdom), and a 50-client WebSocket load test script

---

## Project Structure

```
krikbuzz-live/
  client/                # React + Vite frontend
    src/
      components/        # Reusable UI components
      context/           # AuthContext
      hooks/             # useAuth, useMatchStream
      pages/             # MatchCentrePage, LoginPage, SignupPage, AdminPage
      services/          # Centralized REST API client & Socket.IO client
      styles/            # Design tokens, global & component stylesheets
      __tests__/         # Vitest + RTL component tests
  server/                # Express + Socket.IO backend
    migrations/          # Versioned SQL migrations (001_init.sql)
    seeds/               # Idempotent demo match seed & trusted admin bootstrap
    src/
      ai/                # Provider abstraction, commentary, moderation, Ask AI
      config/            # Env validation (Zod), PostgreSQL pool, Redis clients
      controllers/       # HTTP request/response handlers
      middleware/        # Auth, RBAC, validation, rate limiting, error handling
      repositories/      # Parameterized SQL data access layer
      routes/            # Express route definitions
      services/          # Scoring engine, auth, match, predictions, chat, ask
      simulator/         # Synthetic rosters, delivery generator, lease-guarded loop
      websocket/         # Socket.IO server (/ws), replay-to-live handoff, Redis adapter
      workers/           # Bounded async commentary worker queue
      app.js             # Express app factory
      migrate.js         # Migration runner
      server.js          # Process entrypoint & graceful shutdown
    tests/               # Unit, AI, rate limit, API & WebSocket integration tests
  scripts/
    load-test.js         # 50-client WebSocket latency & ordering verifier
  docker-compose.yml     # Optional local PostgreSQL + Redis
  .env.example
  package.json           # Root scripts
```

---

## Quick Start

### 1. Prerequisites

- Node.js >= 20 and npm
- PostgreSQL 14+ (local install or Docker)
- Redis 7+ (optional for single-node dev; required for multi-instance deployment)

### 2. Install dependencies

```bash
npm run install:all
```

### 3. Configure environment

```bash
cp .env.example .env
```

Edit `.env` and set at least:
- `DATABASE_URL` (e.g., `postgres://postgres:postgres@localhost:5432/krikbuzz_live`)
- `JWT_SECRET` (long random string, >= 32 characters)
- Optionally `ADMIN_EMAIL` / `ADMIN_PASSWORD` (min 10 chars) to bootstrap an admin user
- Optionally `REDIS_URL` and an AI provider (`AI_PROVIDER` + matching API key)

### 4. Start PostgreSQL (and optionally Redis)

Using Docker Compose:
```bash
docker compose up -d
```

Or using Homebrew on macOS:
```bash
brew services start postgresql@16
createdb krikbuzz_live
```

### 5. Run migrations, seed the demo match, and bootstrap admin

```bash
npm run migrate
npm run seed
npm run seed:admin
```

> **Note:** Public signup (`POST /api/auth/signup`) **always** creates a `fan`. Any `role` field sent by the client is ignored. Admin accounts are provisioned strictly through `npm run seed:admin` (or explicit `ADMIN_PASSWORD` bootstrap at server startup).

### 6. Start the application

```bash
npm run dev
```

- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:4000`
- WebSocket endpoint: `http://localhost:4000/ws?matchId=demo&since=0`

---

## REST API Contract

### Health
- `GET /api/health` -> `200 { "status": "ok" }`

### Authentication
- `POST /api/auth/signup`
  - Body: `{ "name": "Fan", "email": "fan@example.com", "password": "secure-password" }`
  - Response `201`: `{ "token": "<jwt>", "user": { "id", "name", "email", "role": "fan", "createdAt" } }`
  - Duplicate email -> `409`
- `POST /api/auth/login`
  - Body: `{ "email": "fan@example.com", "password": "secure-password" }`
  - Response `200`: `{ "token": "<jwt>", "user": { ... } }`
  - Invalid credentials -> `401`
- `GET /api/auth/me` (Bearer token) -> `200 { "user": { ... } }`

### Matches & Ball History
- `GET /api/matches` -> `200 { "matches": [ ... ] }` (always includes `demo`)
- `GET /api/matches/:id` -> `200 { "match": { ... } }`
- `GET /api/matches/:id/balls?since=<seq>` -> `200 { "balls": [ ... ] }` (strictly `seq > since`, ascending; defaults to `since=0`; invalid `since` -> `400`)
- `GET /api/matches/:id/commentary?since=<seq>` -> `200 { "commentary": [ ... ] }`

### Predictions & Leaderboard
- `POST /api/matches/:id/predictions` (Bearer token)
  - Body: `{ "innings": 1, "over": 5, "bucket": "6-10" }` (allowed buckets: `0-5`, `6-10`, `11+`)
  - Rules: one per user per `(match, innings, over)`; must be submitted **before** the over starts; locked atomically on delivery #1 of that over; scored idempotently when the over completes (`10` exact, `3` adjacent, `0` otherwise).
  - Late prediction -> `400`/`409`; duplicate -> `409`; invalid bucket -> `400`.
- `GET /api/matches/:id/predictions/me` (Bearer token) -> `200 { "predictions": [ ... ] }`
- `GET /api/matches/:id/leaderboard` -> `200 { "leaderboard": [ { "rank", "userId", "name", "points", "exactHits", "adjacentHits", "scoredPredictions", "totalPredictions" } ] }`
  - Tie-breaking: `points DESC, exactHits DESC, scoredPredictions DESC, first_prediction_at ASC, user_id ASC`.

### Fan Chat
- `GET /api/matches/:id/chat` -> `200 { "messages": [ ... ] }`
- `POST /api/matches/:id/chat` (Bearer token)
  - Body: `{ "text": "Great shot!", "clientMessageId": "optional-idempotency-key" }`
  - Rate limit: max **5 messages per user in any rolling 10-second window** (`429`). Uses Redis ZSET when `REDIS_URL` is configured, in-memory sliding window fallback in single-node local dev.
  - Moderation runs **before** persistence/broadcast:
    - Abusive/injection content -> `422`
    - Moderation service unavailable (fail-closed) -> `503`

### Ask the Match (Grounded Q&A)
- `POST /api/matches/:id/ask` (Bearer token)
  - Body: `{ "question": "Who is the top scorer?" }`
  - Response `200`: `{ "answer": "...", "grounded": true, "intent": "...", "sources": ["matches", "balls"] }`
  - Uses allowlisted, parameterized SQL queries (`statsRepository.js`). Never executes LLM-generated SQL. If an LLM phrases the answer, every numeric token is validated against the SQL facts before returning. Out-of-scope questions return an explicit refusal.

### Admin Simulation Control
- `POST /api/matches/:id/simulate` (Bearer token + `admin` role)
  - Body: `{ "action": "start" | "stop" | "status", "intervalMs": 2500 }`
  - Non-admin -> `403`; unauthenticated -> `401`.
  - Repeated `start` calls are idempotent and will not create duplicate simulation loops (guarded locally and via a PostgreSQL lease).
- `GET /api/matches/:id/simulate` (Bearer token + `admin` role) -> match, simulator, Redis, and commentary queue status.

---

## WebSocket Contract (`/ws`)

Connect with Socket.IO:

```js
import { io } from 'socket.io-client';

const socket = io('http://localhost:4000', {
  path: '/ws',
  query: { matchId: 'demo', since: '0' },
  auth: { token: optionalJwtToken },
  transports: ['websocket', 'polling'],
});
```

### Race-safe replay-to-live handoff
1. On handshake, the server validates `matchId` and `since`, attaches the socket to `match:<matchId>`, and sets `replayState = 'replaying'`.
2. Any live `ball` event emitted while PostgreSQL replays missed deliveries is buffered per socket in memory (not sent out of order).
3. Persisted deliveries with `seq > since` are emitted in strict ascending `seq` order.
4. Buffered live events with `seq > lastReplayedSeq` are deduplicated, sorted ascending, and emitted.
5. Socket transitions to `live` and receives `replay_complete` `{ type: "replay_complete", matchId, since, replayedCount, lastSeq }`.
6. On the frontend, `useMatchStream` also maintains a `seenSeqs` set and applies scoreboard updates strictly from the highest `seq` observed.

### Server-emitted events
- `ball`: authoritative committed delivery with `type: "ball"`, `seq`, `matchId`, `innings`, `over`, `ballInOver`, `batter`, `bowler`, `batterRuns`, `extras`, `extrasType`, `totalRuns`, `isWicket`, `wicket`, `deliveryType`, `isLegal`, `score`, `createdAt`.
- `commentary`: separate async event `{ type: "commentary", matchId, ballSeq, text, generationStatus: "ai" | "fallback", provider, createdAt }`.
- `chat`: `{ type: "chat", id, matchId, userId, userName, text, moderationStatus, createdAt }`.
- `prediction_update`: `{ type: "prediction_update", action: "locked" | "scored", innings, over, ... }`.
- `leaderboard_updated`: `{ type: "leaderboard_updated", matchId, innings, over, actualBucket, totalRuns }`.
- `match_status`: `{ type: "match_status", matchId, status, simulatorRunning }`.

---

## AI Configuration & Moderation Policy

- `AI_PROVIDER`: `gemini` | `groq` | `openrouter` | `none`
- **Commentary:** Enqueued in `server/src/workers/commentaryWorker.js` with bounded concurrency, timeouts, and retries. Never blocks delivery commit or WebSocket broadcast. Falls back cleanly to deterministic fact-grounded commentary when AI is unconfigured or errors.
- **Moderation (`MODERATION_MODE`):**
  - `auto` (default): Uses the configured AI provider and fails closed (`503`) if the AI call errors/times out. When no AI provider is configured, falls back to the local safety filter in `development`/`test`, and fails closed (`503`) in `production`.
  - `ai`: Always requires the AI provider; returns `503` if unavailable.
  - `local_filter`: Deterministic abuse & prompt-injection rule filter (for offline development and tests).

---

## Testing & Load Testing

```bash
# Run all unit, AI, API/WS integration (when Postgres is up), and frontend tests
npm test

# Run only server or client tests
npm run test:server
npm run test:client

# Run the 50-client WebSocket load & ordering test (server must be running)
npm run load-test
```

*Note:* DB-backed integration tests in `server/tests/api.test.js` auto-skip cleanly when PostgreSQL is unreachable, while unit, scoring, AI, rate-limiter, and health tests run with zero external dependencies.

---

## Scaling Design for 100,000 Concurrent Fans (Not Load-Tested at 100k)

The current codebase implements the building blocks needed for horizontal scaling (Redis Socket.IO adapter, PostgreSQL simulator lease, Redis sliding-window rate limiter, stateless JWT auth, compact payloads, async commentary worker). To scale toward **100,000 concurrent fans**, evolve the deployment as follows:

1. **WebSocket Edge Tier:** Run multiple stateless Node.js Socket.IO pods behind an L7 load balancer supporting WebSockets (Nginx / Envoy / ALB) with tuned OS file-descriptor limits (`ulimit -n`), keep-alive timeouts, and ~5k–10k sockets per pod (10–20 pods).
2. **Event Fan-out:** Replace single Redis pub/sub with **Redis Cluster / Sharded Pub/Sub** (or Kafka/NATS JetStream) so hot-match broadcasts don't saturate a single Redis instance. Batch/coalesce non-critical UI events (e.g., leaderboard refreshes).
3. **Database Offloading:** Route `GET /api/matches/:id/balls?since=<seq>` and leaderboard reads through **read replicas** and short-TTL **Redis/CDN caches** keyed by `(matchId, sinceBucket)`. Keep writes exclusively on the primary using the single leased simulator/ingestor.
4. **Replay Pagination & Backpressure:** Cap replay windows (e.g., last 50–100 balls over WS with cursor-based REST pagination for full history) to avoid reconnect storms ("thundering herd") saturating Postgres after a brief edge outage.
5. **Isolated AI Workers:** Move `commentaryWorker` into a dedicated queue consumer (BullMQ / Redis Streams / SQS) so LLM latency spikes cannot impact HTTP or WebSocket event loops.

*(These 100k figures are architectural design targets and have **not** been benchmarked.)*

---

## Troubleshooting

- **`ECONNREFUSED 127.0.0.1:5432`:** Ensure PostgreSQL is running (`docker compose up -d` or `brew services start postgresql@16`) and `DATABASE_URL` matches your database name/credentials.
- **Admin login fails:** Verify `ADMIN_EMAIL` and `ADMIN_PASSWORD` (10+ chars) are set in `.env`, then run `npm run seed:admin`.
- **Chat returns HTTP 503:** `MODERATION_MODE=ai` (or `NODE_ENV=production` with `AI_PROVIDER=none`) intentionally fails closed when no AI provider is available. Configure an AI key or set `MODERATION_MODE=local_filter` for offline local testing.
- **Redis warnings in dev:** Expected when `REDIS_URL` is blank. The server runs safely in single-instance mode with an in-memory adapter and rate-limit store.

