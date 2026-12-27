import http from 'node:http';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { io as ioClient } from 'socket.io-client';
import WebSocket from 'ws';
import bcrypt from 'bcryptjs';
import { createApp } from '../src/app.js';
import { checkDbHealth, closeDb, query } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { runMigrations } from '../src/migrate.js';
import { seedMatches } from '../seeds/001_seed.js';
import { recordDeliveryAtomically } from '../src/services/matchService.js';
import {
  attachRemoteBallListener,
  broadcastBallEvent,
  createSocketServer,
} from '../src/websocket/socketServer.js';
import { simulatorManager } from '../src/simulator/demoSimulator.js';
import { resetMemoryRateLimits } from '../src/middleware/rateLimit.js';

const dbAvailable = await checkDbHealth().catch(() => false);
const describeIfDb = dbAvailable ? describe : describe.skip;

describe('Health endpoint (no DB required)', () => {
  it('GET /api/health returns { status: "ok" }', async () => {
    const app = createApp();
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });
});

describeIfDb('Full API, Auth, Predictions, Chat, Ask & WebSocket Replay Integration', () => {
  let app;
  let httpServer;
  let io;
  let baseUrl;
  let fanToken;
  let fan2Token;
  let adminToken;
  const testMatchId = `itest-${Date.now()}`;
  const fanEmail = `fan-${Date.now()}@example.com`;
  const fan2Email = `fan2-${Date.now()}@example.com`;
  const adminEmail = `admin-${Date.now()}@example.com`;

  beforeAll(async () => {
    await runMigrations();
    await seedMatches();

    // Create isolated match for deterministic integration tests
    await query(
      `INSERT INTO matches (
         id, title, venue, format, overs_limit, status, current_innings,
         batting_team_name, batting_team_abbr, bowling_team_name, bowling_team_abbr,
         runs, wickets, legal_balls, overs_display, run_rate, target,
         innings_data, next_seq, is_simulated, simulator_enabled
       ) VALUES ($1, 'Integration Test Match', 'Test Oval', 'T20', 20, 'live', 1,
         'Mumbai Mariners', 'MM', 'London Monarchs', 'LM',
         0, 0, 0, '0.0', 0.00, NULL, '[]'::jsonb, 1, TRUE, FALSE)`,
      [testMatchId]
    );

    // Bootstrap test admin directly in DB
    const adminHash = await bcrypt.hash('AdminSecret!23', env.BCRYPT_ROUNDS);
    await query(
      `INSERT INTO users (name, email, password_hash, role) VALUES ('Test Admin', $1, $2, 'admin')`,
      [adminEmail, adminHash]
    );

    app = createApp();
    httpServer = http.createServer(app);
    io = createSocketServer(httpServer);
    attachRemoteBallListener(io);
    await new Promise((resolve) => httpServer.listen(0, resolve));
    baseUrl = `http://127.0.0.1:${httpServer.address().port}`;
  });

  afterAll(async () => {
    await simulatorManager.stopAll();
    io?.close();
    httpServer?.close();
    await query('DELETE FROM matches WHERE id = $1', [testMatchId]).catch(() => {});
    await query('DELETE FROM users WHERE email = ANY($1::text[])', [
      [fanEmail, fan2Email, adminEmail],
    ]).catch(() => {});
    await closeDb();
  });

  it('signs up fans without exposing password hash or allowing role escalation', async () => {
    const res = await request(app)
      .post('/api/auth/signup')
      .send({ name: 'Fan One', email: fanEmail, password: 'secure-password', role: 'admin' });

    expect(res.status).toBe(201);
    expect(res.body.token).toBeTruthy();
    expect(res.body.user.role).toBe('fan');
    expect(res.body.user.password_hash).toBeUndefined();
    expect(res.body.user.password).toBeUndefined();
    fanToken = res.body.token;

    // Duplicate email rejected with 409
    const dup = await request(app)
      .post('/api/auth/signup')
      .send({ name: 'Fan Dup', email: fanEmail, password: 'secure-password' });
    expect(dup.status).toBe(409);

    const fan2 = await request(app)
      .post('/api/auth/signup')
      .send({ name: 'Fan Two', email: fan2Email, password: 'secure-password' });
    expect(fan2.status).toBe(201);
    fan2Token = fan2.body.token;
  });

  it('logs in valid users and rejects invalid credentials', async () => {
    const bad = await request(app)
      .post('/api/auth/login')
      .send({ email: fanEmail, password: 'wrong-password' });
    expect(bad.status).toBe(401);

    const ok = await request(app)
      .post('/api/auth/login')
      .send({ email: adminEmail, password: 'AdminSecret!23' });
    expect(ok.status).toBe(200);
    expect(ok.body.user.role).toBe('admin');
    adminToken = ok.body.token;
  });

  it('enforces admin-only simulation control and prevents duplicate loops', async () => {
    const anon = await request(app)
      .post(`/api/matches/${testMatchId}/simulate`)
      .send({ action: 'start' });
    expect(anon.status).toBe(401);

    const fanAttempt = await request(app)
      .post(`/api/matches/${testMatchId}/simulate`)
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ action: 'start' });
    expect(fanAttempt.status).toBe(403);

    const firstStart = await request(app)
      .post(`/api/matches/${testMatchId}/simulate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'start', intervalMs: 5000 });
    expect(firstStart.status).toBe(200);
    expect(firstStart.body.simulation.alreadyRunning).toBe(false);

    const secondStart = await request(app)
      .post(`/api/matches/${testMatchId}/simulate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'start', intervalMs: 5000 });
    expect(secondStart.status).toBe(200);
    expect(secondStart.body.simulation.alreadyRunning).toBe(true);

    const stop = await request(app)
      .post(`/api/matches/${testMatchId}/simulate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'stop' });
    expect(stop.status).toBe(200);
    expect(stop.body.simulation.running).toBe(false);
  });

  it('lists matches including demo and validates ball history sequence parameter', async () => {
    const listRes = await request(app).get('/api/matches');
    expect(listRes.status).toBe(200);
    expect(listRes.body.matches.some((m) => m.id === 'demo')).toBe(true);

    const badSince = await request(app).get(`/api/matches/${testMatchId}/balls?since=abc`);
    expect(badSince.status).toBe(400);

    const negSince = await request(app).get(`/api/matches/${testMatchId}/balls?since=-5`);
    expect(negSince.status).toBe(400);
  });

  it('submits predictions, locks on over start, scores on over complete, and ranks leaderboard', async () => {
    // Both fans predict over 1 before any balls are bowled
    const p1 = await request(app)
      .post(`/api/matches/${testMatchId}/predictions`)
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ innings: 1, over: 1, bucket: '6-10' });
    expect(p1.status).toBe(201);

    // Duplicate prediction rejected
    const p1Dup = await request(app)
      .post(`/api/matches/${testMatchId}/predictions`)
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ innings: 1, over: 1, bucket: '0-5' });
    expect(p1Dup.status).toBe(409);

    // Invalid bucket rejected
    const badBucket = await request(app)
      .post(`/api/matches/${testMatchId}/predictions`)
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ innings: 1, over: 2, bucket: '100+' });
    expect(badBucket.status).toBe(400);

    // Fan 2 predicts adjacent bucket
    const p2 = await request(app)
      .post(`/api/matches/${testMatchId}/predictions`)
      .set('Authorization', `Bearer ${fan2Token}`)
      .send({ innings: 1, over: 1, bucket: '11+' });
    expect(p2.status).toBe(201);

    // Record 1st delivery (locks over 1)
    const batter = { id: 'mm-1', name: 'Aarav Sharma' };
    const bowler = { id: 'lm-8', name: 'Jack Hughes' };
    await recordDeliveryAtomically(testMatchId, { deliveryType: 'four', batter, bowler });

    // Late prediction for over 1 must now be rejected
    const late = await request(app)
      .post(`/api/matches/${testMatchId}/predictions`)
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ innings: 1, over: 1, bucket: '6-10' });
    expect([400, 409]).toContain(late.status);

    // Record remaining 5 legal deliveries so over 1 totals 4+1+1+2+0+0 = 8 runs ('6-10')
    await recordDeliveryAtomically(testMatchId, { deliveryType: 'single', batter, bowler });
    await recordDeliveryAtomically(testMatchId, { deliveryType: 'single', batter, bowler });
    await recordDeliveryAtomically(testMatchId, { deliveryType: 'two', batter, bowler });
    await recordDeliveryAtomically(testMatchId, { deliveryType: 'dot', batter, bowler });
    await recordDeliveryAtomically(testMatchId, { deliveryType: 'dot', batter, bowler });

    const board = await request(app).get(`/api/matches/${testMatchId}/leaderboard`);
    expect(board.status).toBe(200);
    expect(board.body.leaderboard[0].name).toBe('Fan One');
    expect(board.body.leaderboard[0].points).toBe(10);
    expect(board.body.leaderboard[1].name).toBe('Fan Two');
    expect(board.body.leaderboard[1].points).toBe(3);

    // REST history endpoint returns all 6 balls ascending
    const hist = await request(app).get(`/api/matches/${testMatchId}/balls?since=2`);
    expect(hist.status).toBe(200);
    expect(hist.body.balls.map((b) => b.seq)).toEqual([3, 4, 5, 6]);

    // Scorecard endpoint returns SQL-aggregated batting, bowling, extras & squads
    const sc = await request(app).get(`/api/matches/${testMatchId}/scorecard`);
    expect(sc.status).toBe(200);
    expect(sc.body.innings).toHaveLength(1);
    expect(sc.body.innings[0].runs).toBe(8);
    expect(sc.body.innings[0].batting[0].name).toBe('Aarav Sharma');
    expect(sc.body.innings[0].batting[0].runs).toBe(8);
    expect(sc.body.innings[0].bowling[0].name).toBe('Jack Hughes');
    expect(sc.body.innings[0].bowling[0].overs).toBe('1.0');

    // Overs summary endpoint returns completed over 1 with 6 deliveries
    const ov = await request(app).get(`/api/matches/${testMatchId}/overs`);
    expect(ov.status).toBe(200);
    expect(ov.body.overs).toHaveLength(1);
    expect(ov.body.overs[0].over).toBe(1);
    expect(ov.body.overs[0].runs).toBe(8);
    expect(ov.body.overs[0].isCompleted).toBe(true);
    expect(ov.body.overs[0].deliveries).toHaveLength(6);
  });

  it('replays missed balls in order and transitions cleanly to live events without duplicates', async () => {
    const received = [];
    const socket = ioClient(baseUrl, {
      path: '/ws',
      query: { matchId: testMatchId, since: '2' },
      transports: ['websocket'],
    });

    await new Promise((resolve, reject) => {
      socket.on('ball', (ev) => received.push(ev));
      socket.on('replay_complete', () => resolve());
      socket.on('connect_error', reject);
    });

    expect(received.map((b) => b.seq)).toEqual([3, 4, 5, 6]);

    // Emit one live delivery and verify arrival
    const livePromise = new Promise((resolve) => {
      socket.on('ball', (ev) => {
        if (ev.seq === 7) resolve(ev);
      });
    });

    const committed = await recordDeliveryAtomically(testMatchId, {
      deliveryType: 'six',
      batter: { id: 'mm-1', name: 'Aarav Sharma' },
      bowler: { id: 'lm-9', name: 'Theo Edwards' },
    });
    await broadcastBallEvent(testMatchId, committed.ballEvent);

    const liveEvent = await livePromise;
    expect(liveEvent.seq).toBe(7);
    expect(liveEvent.totalRuns).toBe(6);
    expect(new Set(received.map((b) => b.seq)).size).toBe(received.length);

    socket.disconnect();
  });

  it('supports native raw WebSocket on /ws with ordered replay and live JSON frames', async () => {
    const wsUrl = baseUrl.replace(/^http/, 'ws') + `/ws?matchId=${testMatchId}&since=2`;
    const frames = [];
    const rawWs = new WebSocket(wsUrl);

    await new Promise((resolve, reject) => {
      rawWs.on('message', (data) => {
        const msg = JSON.parse(String(data));
        frames.push(msg);
        if (msg.type === 'replay_complete') resolve();
      });
      rawWs.on('error', reject);
    });

    const replayedBalls = frames.filter((f) => f.type === 'ball');
    expect(replayedBalls.map((b) => b.seq)).toEqual([3, 4, 5, 6, 7]);

    const liveFramePromise = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Timed out waiting for live raw WS ball')), 3000);
      rawWs.on('message', (data) => {
        const msg = JSON.parse(String(data));
        if (msg.type === 'ball' && msg.seq === 8) {
          clearTimeout(timer);
          resolve(msg);
        }
      });
    });

    const committed = await recordDeliveryAtomically(testMatchId, {
      deliveryType: 'four',
      batter: { id: 'mm-1', name: 'Aarav Sharma' },
      bowler: { id: 'lm-9', name: 'Theo Edwards' },
    });
    await broadcastBallEvent(testMatchId, committed.ballEvent);

    const liveFrame = await liveFramePromise;
    expect(liveFrame.type).toBe('ball');
    expect(liveFrame.seq).toBe(8);
    expect(liveFrame.totalRuns).toBe(4);
    rawWs.close();
  });

  it('returns all balls without the old 500-ball cap on REST history and validates optional limit', async () => {
    const countRes = await query("SELECT COUNT(*)::int AS cnt FROM balls WHERE match_id = 'demo'");
    const demoCount = countRes.rows[0].cnt;

    const allRes = await request(app).get('/api/matches/demo/balls?since=0');
    expect(allRes.status).toBe(200);
    expect(allRes.body.balls.length).toBe(demoCount);
    if (demoCount > 1) {
      expect(allRes.body.balls[0].seq).toBeLessThan(allRes.body.balls[allRes.body.balls.length - 1].seq);
    }

    const limitedRes = await request(app).get('/api/matches/demo/balls?since=0&limit=5');
    expect(limitedRes.status).toBe(200);
    expect(limitedRes.body.balls.length).toBe(Math.min(5, demoCount));

    const badLimit = await request(app).get('/api/matches/demo/balls?since=0&limit=0');
    expect(badLimit.status).toBe(400);

    // G2 innings summaries endpoint responds cleanly
    const sumRes = await request(app).get(`/api/matches/${testMatchId}/summaries`);
    expect(sumRes.status).toBe(200);
    expect(Array.isArray(sumRes.body.summaries)).toBe(true);
  });

  it('moderates chat (HTTP 422), enforces 5 msgs / 10s limit (HTTP 429), and answers grounded Ask questions', async () => {
    resetMemoryRateLimits();

    // Verify moderation blocks abusive content on a separate user so it doesn't consume fan1's 5-msg window
    const blocked = await request(app)
      .post(`/api/matches/${testMatchId}/chat`)
      .set('Authorization', `Bearer ${fan2Token}`)
      .send({ text: 'you are an asshole' });
    expect(blocked.status).toBe(422);

    // Send 5 valid messages (allowed) and confirm the 6th is rate-limited (HTTP 429)
    for (let i = 1; i <= 5; i += 1) {
      const ok = await request(app)
        .post(`/api/matches/${testMatchId}/chat`)
        .set('Authorization', `Bearer ${fanToken}`)
        .send({ text: `Great shot #${i}!` });
      expect(ok.status).toBe(201);
    }

    const rateLimited = await request(app)
      .post(`/api/matches/${testMatchId}/chat`)
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ text: 'One too many!' });
    expect(rateLimited.status).toBe(429);

    // Grounded Ask the Match query
    const askTop = await request(app)
      .post(`/api/matches/${testMatchId}/ask`)
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ question: 'Who is the top scorer?' });
    expect(askTop.status).toBe(200);
    expect(askTop.body.answer).toContain('Aarav Sharma');
    expect(askTop.body.answer).toContain('18');

    // Out-of-scope question refused honestly
    const askWeather = await request(app)
      .post(`/api/matches/${testMatchId}/ask`)
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ question: 'What is the weather forecast at the ground?' });
    expect(askWeather.status).toBe(200);
    expect(askWeather.body.answer).toContain("don't have enough recorded match data");

    // Completely unrelated question also refused (never invents or dumps match summary)
    const askUnrelated = await request(app)
      .post(`/api/matches/${testMatchId}/ask`)
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ question: 'What is the capital of France?' });
    expect(askUnrelated.status).toBe(200);
    expect(askUnrelated.body.answer).toContain("don't have enough recorded match data");
  });
});

