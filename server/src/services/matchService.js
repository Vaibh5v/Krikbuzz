import { withTransaction } from '../config/db.js';
import { AppError } from '../middleware/errorHandler.js';
import {
  findMatchById,
  findMatchRowForUpdate,
  listMatches,
  updateMatchAfterDelivery,
} from '../repositories/matchRepository.js';
import { getBallsSince, getRecentBalls, insertBall } from '../repositories/ballRepository.js';
import { applyDelivery } from './scoringEngine.js';
import { lockOverPredictions, scoreCompletedOverPredictions } from './predictionService.js';

export async function getAllMatches() {
  return listMatches();
}

export async function getMatchOrThrow(matchId) {
  const match = await findMatchById(matchId);
  if (!match) {
    throw new AppError(404, `Match "${matchId}" not found`, 'match_not_found');
  }
  return match;
}

export async function getMatchBallsSince(matchId, sinceSeq = 0, limit = null) {
  await getMatchOrThrow(matchId);
  return getBallsSince(matchId, sinceSeq, limit);
}

export async function getMatchRecentBalls(matchId, limit = 50) {
  await getMatchOrThrow(matchId);
  return getRecentBalls(matchId, limit);
}

/**
 * Commit a single delivery atomically inside a PostgreSQL transaction:
 * 1. Lock the match row (SELECT ... FOR UPDATE) to serialize sequence assignment.
 * 2. Compute authoritative new score via the scoring engine.
 * 3. Insert the ball row (with UNIQUE (match_id, seq) idempotency guard).
 * 4. Update the match row's authoritative score & next_seq.
 * 5. Lock predictions when an over starts.
 * 6. Score predictions idempotently when an over completes.
 *
 * Returns null if the delivery was already persisted (duplicate retry).
 * Events MUST only be broadcast AFTER this function resolves (post-COMMIT).
 */
export async function recordDeliveryAtomically(matchId, rawDelivery) {
  return withTransaction(async (client) => {
    const matchRow = await findMatchRowForUpdate(matchId, client);
    if (!matchRow) {
      throw new AppError(404, `Match "${matchId}" not found`, 'match_not_found');
    }

    const { ball, nextState, meta } = applyDelivery(matchRow, rawDelivery);

    const insertedBall = await insertBall(ball, client);
    if (!insertedBall) {
      // Idempotency: sequence already existed; do not double-score or re-broadcast.
      return null;
    }

    const updatedMatch = await updateMatchAfterDelivery(matchId, nextState, client);

    let lockedPredictions = [];
    if (meta.lockedOver) {
      lockedPredictions = await lockOverPredictions(
        matchId,
        meta.lockedOver.innings,
        meta.lockedOver.over,
        client
      );
    }

    let scoredResult = { scoredCount: 0, actualBucket: null, totalRuns: null, scored: [] };
    if (meta.completedOver) {
      scoredResult = await scoreCompletedOverPredictions(
        matchId,
        meta.completedOver.innings,
        meta.completedOver.over,
        client
      );
    }

    return {
      ballEvent: insertedBall,
      match: updatedMatch,
      lockedOver: meta.lockedOver,
      lockedPredictions,
      completedOver: meta.completedOver,
      scoredResult,
      inningsEnded: meta.inningsEnded,
      matchCompleted: meta.matchCompleted,
    };
  });
}

