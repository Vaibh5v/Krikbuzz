import http from 'node:http';
import { env, isAiProviderConfigured } from './config/env.js';
import { closeDb } from './config/db.js';
import { closeRedis, initRedis } from './config/redis.js';
import { runMigrations } from './migrate.js';
import { seedMatches, DEMO_MATCH_ID } from '../seeds/001_seed.js';
import { bootstrapAdmin } from '../seeds/seed-admin.js';
import { createApp } from './app.js';
import {
  attachRemoteBallListener,
  broadcastBallEvent,
  broadcastToMatch,
  createSocketServer,
} from './websocket/socketServer.js';
import { commentaryWorker } from './workers/commentaryWorker.js';
import { inningsSummaryWorker } from './workers/inningsSummaryWorker.js';
import { simulatorManager } from './simulator/demoSimulator.js';
import { findMatchById } from './repositories/matchRepository.js';

async function bootstrap() {
  // 1. Run idempotent schema migrations and seed demo match
  await runMigrations();
  await seedMatches();
  if (env.ADMIN_PASSWORD) {
    await bootstrapAdmin();
  }

  // 2. Connect Redis if configured (graceful single-instance fallback otherwise)
  await initRedis();

  // 3. Log AI provider & moderation posture clearly
  if (isAiProviderConfigured()) {
    console.log(`[ai] Provider configured: ${env.AI_PROVIDER}`);
  } else {
    console.warn(
      `[ai] No AI provider configured (AI_PROVIDER=${env.AI_PROVIDER}). Commentary uses deterministic grounded fallback; moderation mode=${env.MODERATION_MODE}.`
    );
  }

  // 4. Create HTTP + Express + Socket.IO server
  const app = createApp();
  const httpServer = http.createServer(app);
  const io = createSocketServer(httpServer);
  attachRemoteBallListener(io);

  // 5. Wire async commentary & innings-summary worker publishers (non-blocking)
  commentaryWorker.setPublisher((matchId, commentaryEvent) => {
    broadcastToMatch(matchId, 'commentary', commentaryEvent);
  });
  inningsSummaryWorker.setPublisher((matchId, summaryEvent) => {
    broadcastToMatch(matchId, 'innings_summary', summaryEvent);
  });

  // 6. Wire simulator post-commit hooks
  simulatorManager.setHooks({
    onBallCommitted: (committed) => {
      // Publish committed ball event FIRST (target < 1s fan-out)
      broadcastBallEvent(committed.ballEvent.matchId, committed.ballEvent);
      // Enqueue commentary asynchronously so AI never blocks scoring or delivery broadcast
      commentaryWorker.enqueue(committed.ballEvent);
      // Generate AI innings summary with 3 highlights asynchronously when an innings ends (G2)
      if (committed.inningsEnded) {
        inningsSummaryWorker.enqueue(committed.ballEvent.matchId, committed.ballEvent.innings);
      }
      // Broadcast prediction lock/score updates if applicable
      if (committed.lockedPredictions?.length > 0) {
        broadcastToMatch(committed.ballEvent.matchId, 'prediction_update', {
          type: 'prediction_update',
          action: 'locked',
          innings: committed.lockedOver.innings,
          over: committed.lockedOver.over,
        });
      }
      if (committed.scoredResult?.scoredCount > 0) {
        broadcastToMatch(committed.ballEvent.matchId, 'prediction_update', {
          type: 'prediction_update',
          action: 'scored',
          innings: committed.completedOver.innings,
          over: committed.completedOver.over,
          actualBucket: committed.scoredResult.actualBucket,
          totalRuns: committed.scoredResult.totalRuns,
        });
      }
    },
    onLeaderboardUpdated: (matchId, payload) => {
      broadcastToMatch(matchId, 'leaderboard_updated', payload);
    },
    onStatusChanged: (matchId, payload) => {
      broadcastToMatch(matchId, 'match_status', payload);
    },
  });

  // 7. Start listening
  await new Promise((resolve) => {
    httpServer.listen(env.PORT, resolve);
  });
  console.log(`[server] Krikbuzz Live API & WebSocket (/ws) running on http://localhost:${env.PORT}`);

  // 8. Auto-start the always-live demo simulator if enabled
  if (env.DEMO_SIMULATOR_AUTOSTART) {
    const demo = await findMatchById(DEMO_MATCH_ID);
    if (demo?.simulatorEnabled) {
      await simulatorManager.start(DEMO_MATCH_ID, env.DEMO_SIMULATOR_INTERVAL_MS);
    }
  }

  // Graceful shutdown
  const shutdown = async (signal) => {
    console.log(`[server] Received ${signal}, shutting down cleanly...`);
    await simulatorManager.stopAll();
    io.close();
    httpServer.close();
    await closeRedis();
    await closeDb();
    process.exit(0);
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

bootstrap().catch(async (err) => {
  console.error('[server] Fatal startup error:', err);
  await closeRedis().catch(() => {});
  await closeDb().catch(() => {});
  process.exit(1);
});

