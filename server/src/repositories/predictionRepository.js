import { query } from '../config/db.js';

export function formatPrediction(row) {
  if (!row) return null;
  return {
    id: String(row.id),
    matchId: row.match_id,
    userId: row.user_id,
    innings: Number(row.innings),
    over: Number(row.over_number),
    bucket: row.bucket,
    pointsAwarded: row.points_awarded !== null ? Number(row.points_awarded) : null,
    status: row.status,
    createdAt: row.created_at,
    scoredAt: row.scored_at,
  };
}

export async function createPrediction({ matchId, userId, innings, over, bucket }, client) {
  const executor = client || { query };
  const res = await executor.query(
    `INSERT INTO predictions (match_id, user_id, innings, over_number, bucket, status)
     VALUES ($1, $2, $3, $4, $5, 'open')
     RETURNING *`,
    [matchId, userId, innings, over, bucket]
  );
  return formatPrediction(res.rows[0]);
}

export async function getUserPredictionsForMatch(matchId, userId) {
  const res = await query(
    `SELECT *
     FROM predictions
     WHERE match_id = $1 AND user_id = $2
     ORDER BY innings DESC, over_number DESC
     LIMIT 30`,
    [matchId, userId]
  );
  return res.rows.map(formatPrediction);
}

/**
 * Atomically lock all open predictions for an over when that over begins.
 */
export async function lockPredictionsForOver(matchId, innings, overNumber, client) {
  const res = await client.query(
    `UPDATE predictions
     SET status = 'locked'
     WHERE match_id = $1
       AND innings = $2
       AND over_number = $3
       AND status = 'open'
     RETURNING *`,
    [matchId, innings, overNumber]
  );
  return res.rows.map(formatPrediction);
}

/**
 * Fetch unscored predictions for a completed over with row locks
 * so repeated events or retries can never score the same prediction twice.
 */
export async function getUnscoredPredictionsForOverForUpdate(matchId, innings, overNumber, client) {
  const res = await client.query(
    `SELECT *
     FROM predictions
     WHERE match_id = $1
       AND innings = $2
       AND over_number = $3
       AND status IN ('open', 'locked')
     FOR UPDATE`,
    [matchId, innings, overNumber]
  );
  return res.rows;
}

export async function markPredictionScored(predictionId, pointsAwarded, client) {
  const res = await client.query(
    `UPDATE predictions
     SET status = 'scored',
         points_awarded = $2,
         scored_at = NOW()
     WHERE id = $1 AND status <> 'scored'
     RETURNING *`,
    [predictionId, pointsAwarded]
  );
  return res.rows[0] ? formatPrediction(res.rows[0]) : null;
}

/**
 * Deterministic tie handling:
 * 1. Highest total_points
 * 2. Most exact hits (10-point predictions)
 * 3. Most total scored predictions (activity)
 * 4. Earliest first prediction timestamp
 * 5. Ascending user_id
 */
export async function getLeaderboard(matchId, limit = 50) {
  const res = await query(
    `SELECT
       u.id AS user_id,
       u.name,
       COALESCE(SUM(p.points_awarded) FILTER (WHERE p.status = 'scored'), 0)::int AS total_points,
       COUNT(*) FILTER (WHERE p.status = 'scored' AND p.points_awarded = 10)::int AS exact_hits,
       COUNT(*) FILTER (WHERE p.status = 'scored' AND p.points_awarded = 3)::int AS adjacent_hits,
       COUNT(*) FILTER (WHERE p.status = 'scored')::int AS scored_count,
       COUNT(*)::int AS total_predictions,
       MIN(p.created_at) AS first_prediction_at
     FROM predictions p
     JOIN users u ON u.id = p.user_id
     WHERE p.match_id = $1
     GROUP BY u.id, u.name
     ORDER BY
       total_points DESC,
       exact_hits DESC,
       scored_count DESC,
       first_prediction_at ASC,
       u.id ASC
     LIMIT $2`,
    [matchId, limit]
  );

  return res.rows.map((row, idx) => ({
    rank: idx + 1,
    userId: row.user_id,
    name: row.name,
    points: Number(row.total_points),
    exactHits: Number(row.exact_hits),
    adjacentHits: Number(row.adjacent_hits),
    scoredPredictions: Number(row.scored_count),
    totalPredictions: Number(row.total_predictions),
  }));
}

