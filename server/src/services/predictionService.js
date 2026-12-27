import { withTransaction } from '../config/db.js';
import { AppError } from '../middleware/errorHandler.js';
import { findMatchRowForUpdate } from '../repositories/matchRepository.js';
import { getOverRunsTotal } from '../repositories/ballRepository.js';
import {
  createPrediction,
  getLeaderboard,
  getUnscoredPredictionsForOverForUpdate,
  getUserPredictionsForMatch,
  lockPredictionsForOver,
  markPredictionScored,
} from '../repositories/predictionRepository.js';
import {
  classifyOverBucket,
  getCurrentOverNumber,
  scorePredictionBucket,
} from './scoringEngine.js';

export async function submitPrediction({ matchId, userId, innings, over, bucket }) {
  return withTransaction(async (client) => {
    const matchRow = await findMatchRowForUpdate(matchId, client);
    if (!matchRow) {
      throw new AppError(404, 'Match not found', 'match_not_found');
    }

    if (matchRow.status === 'completed') {
      throw new AppError(400, 'Match is already completed', 'match_completed');
    }

    const currentInnings = Number(matchRow.current_innings);
    const legalBalls = Number(matchRow.legal_balls);
    const currentOver = getCurrentOverNumber(legalBalls);
    const oversLimit = Number(matchRow.overs_limit);

    if (over < 1 || over > oversLimit) {
      throw new AppError(400, `Target over must be between 1 and ${oversLimit}`, 'invalid_over');
    }

    if (innings < currentInnings) {
      throw new AppError(400, 'Target innings has already finished', 'prediction_closed');
    }

    // Predictions must be submitted strictly BEFORE the target over starts.
    // Once legalBalls enters the over OR an illegal delivery of that over has already been bowled, reject.
    if (innings === currentInnings) {
      if (over < currentOver) {
        throw new AppError(400, `Over ${over} has already finished`, 'prediction_locked');
      }
      if (over === currentOver) {
        const startedCheck = await client.query(
          `SELECT 1 FROM balls WHERE match_id = $1 AND innings = $2 AND over_number = $3 LIMIT 1`,
          [matchId, innings, over]
        );
        if (startedCheck.rows.length > 0 || legalBalls > (over - 1) * 6) {
          throw new AppError(
            409,
            `Over ${over} has already started; predictions for this over are locked.`,
            'prediction_locked'
          );
        }
      }
    }

    try {
      return await createPrediction({ matchId, userId, innings, over, bucket }, client);
    } catch (err) {
      if (err?.code === '23505') {
        throw new AppError(
          409,
          `You have already submitted a prediction for innings ${innings}, over ${over}.`,
          'duplicate_prediction'
        );
      }
      throw err;
    }
  });
}

export async function lockOverPredictions(matchId, innings, overNumber, client) {
  return lockPredictionsForOver(matchId, innings, overNumber, client);
}

/**
 * Idempotently score all unscored predictions for a completed over inside a DB transaction.
 * Row-level locking + `status <> 'scored'` guard prevents double-scoring on retries.
 */
export async function scoreCompletedOverPredictions(matchId, innings, overNumber, client) {
  const unscored = await getUnscoredPredictionsForOverForUpdate(matchId, innings, overNumber, client);
  if (unscored.length === 0) {
    return { scoredCount: 0, actualBucket: null, totalRuns: null, scored: [] };
  }

  const overTotals = await getOverRunsTotal(matchId, innings, overNumber, client);
  const actualRuns = Number(overTotals?.total_runs || 0);
  const actualBucket = classifyOverBucket(actualRuns);

  const scored = [];
  for (const pred of unscored) {
    const points = scorePredictionBucket(pred.bucket, actualBucket);
    const updated = await markPredictionScored(pred.id, points, client);
    if (updated) scored.push(updated);
  }

  return {
    scoredCount: scored.length,
    actualBucket,
    totalRuns: actualRuns,
    scored,
  };
}

export async function fetchMatchLeaderboard(matchId, limit = 50) {
  return getLeaderboard(matchId, limit);
}

export async function fetchMyPredictions(matchId, userId) {
  return getUserPredictionsForMatch(matchId, userId);
}

