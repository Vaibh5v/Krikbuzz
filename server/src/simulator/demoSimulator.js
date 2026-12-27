import crypto from 'node:crypto';
import { env } from '../config/env.js';
import {
  acquireSimulatorLease,
  findMatchById,
  releaseSimulatorLease,
  setSimulatorEnabled,
} from '../repositories/matchRepository.js';
import { recordDeliveryAtomically } from '../services/matchService.js';
import { generateSyntheticDelivery } from './deliveryGenerator.js';

/**
 * Manages continuous server-side match simulation loops.
 *
 * Guarantees against duplicate loops:
 * 1. Local in-memory Map keyed by matchId ensures one timer per match per Node process.
 * 2. PostgreSQL lease (simulator_owner + simulator_lease_until) ensures at most one backend
 *    instance actively generates deliveries even when horizontally scaled.
 */
class MatchSimulatorManager {
  constructor() {
    this.instanceId = `sim-${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
    this.loops = new Map(); // matchId -> { timer, running, intervalMs, lastTickAt, ticks }
    this.hooks = {
      onBallCommitted: null,
      onLeaderboardUpdated: null,
      onStatusChanged: null,
    };
  }

  setHooks(hooks) {
    this.hooks = { ...this.hooks, ...hooks };
  }

  isRunning(matchId) {
    const entry = this.loops.get(matchId);
    return Boolean(entry?.active);
  }

  getStatus(matchId) {
    const entry = this.loops.get(matchId);
    return {
      matchId,
      instanceId: this.instanceId,
      running: Boolean(entry?.active),
      intervalMs: entry?.intervalMs ?? env.DEMO_SIMULATOR_INTERVAL_MS,
      ticks: entry?.ticks ?? 0,
      lastTickAt: entry?.lastTickAt ?? null,
    };
  }

  async start(matchId, intervalMs = env.DEMO_SIMULATOR_INTERVAL_MS) {
    await setSimulatorEnabled(matchId, true);

    if (this.loops.has(matchId) && this.loops.get(matchId).active) {
      return { ...this.getStatus(matchId), alreadyRunning: true };
    }

    const entry = {
      active: true,
      ticking: false,
      timer: null,
      intervalMs,
      ticks: 0,
      lastTickAt: null,
    };
    this.loops.set(matchId, entry);

    const scheduleNext = () => {
      if (!entry.active) return;
      entry.timer = setTimeout(async () => {
        if (!entry.active) return;
        await this.#tick(matchId, entry);
        scheduleNext();
      }, entry.intervalMs);
      if (entry.timer.unref) entry.timer.unref();
    };

    // Broadcast status update immediately
    if (this.hooks.onStatusChanged) {
      this.hooks.onStatusChanged(matchId, {
        type: 'match_status',
        matchId,
        status: 'live',
        simulatorRunning: true,
      });
    }

    // Trigger first tick quickly (non-blocking), then loop continuously
    scheduleNext();
    console.log(`[simulator] Started loop for "${matchId}" (interval=${intervalMs}ms, owner=${this.instanceId})`);
    return { ...this.getStatus(matchId), alreadyRunning: false };
  }

  async stop(matchId) {
    const entry = this.loops.get(matchId);
    if (entry) {
      entry.active = false;
      if (entry.timer) clearTimeout(entry.timer);
      this.loops.delete(matchId);
    }

    await setSimulatorEnabled(matchId, false);
    await releaseSimulatorLease(matchId, this.instanceId).catch(() => {});

    if (this.hooks.onStatusChanged) {
      this.hooks.onStatusChanged(matchId, {
        type: 'match_status',
        matchId,
        simulatorRunning: false,
      });
    }

    console.log(`[simulator] Stopped loop for "${matchId}"`);
    return this.getStatus(matchId);
  }

  async #tick(matchId, entry) {
    if (entry.ticking) return;
    entry.ticking = true;

    try {
      const leaseSeconds = Math.max(10, Math.ceil((entry.intervalMs * 3) / 1000));
      const ownsLease = await acquireSimulatorLease(matchId, this.instanceId, leaseSeconds);
      if (!ownsLease) {
        // Either disabled in DB or another healthy instance holds the lease
        return;
      }

      const match = await findMatchById(matchId);
      if (!match || !match.simulatorEnabled) {
        return;
      }

      const rawDelivery = generateSyntheticDelivery(match);
      const committed = await recordDeliveryAtomically(matchId, rawDelivery);
      if (!committed) return;

      entry.ticks += 1;
      entry.lastTickAt = new Date().toISOString();

      // Broadcast ONLY after the DB transaction committed
      if (this.hooks.onBallCommitted) {
        this.hooks.onBallCommitted(committed);
      }

      if (committed.scoredResult?.scoredCount > 0 && this.hooks.onLeaderboardUpdated) {
        this.hooks.onLeaderboardUpdated(matchId, {
          type: 'leaderboard_updated',
          matchId,
          innings: committed.completedOver.innings,
          over: committed.completedOver.over,
          actualBucket: committed.scoredResult.actualBucket,
          totalRuns: committed.scoredResult.totalRuns,
        });
      }
    } catch (err) {
      console.error(`[simulator] Tick error for "${matchId}":`, err.message);
    } finally {
      entry.ticking = false;
    }
  }

  async stopAll() {
    const ids = [...this.loops.keys()];
    for (const id of ids) {
      const entry = this.loops.get(id);
      if (entry) {
        entry.active = false;
        if (entry.timer) clearTimeout(entry.timer);
      }
      this.loops.delete(id);
      await releaseSimulatorLease(id, this.instanceId).catch(() => {});
    }
  }
}

export const simulatorManager = new MatchSimulatorManager();

