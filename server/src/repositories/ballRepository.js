import { query } from '../config/db.js';

export function formatBallEvent(row) {
  const snapshot = row.score_snapshot || {};
  return {
    type: 'ball',
    seq: Number(row.seq),
    matchId: row.match_id,
    innings: Number(row.innings),
    over: Number(row.over_number),
    ballInOver: Number(row.ball_in_over),
    batter: {
      id: row.batter_id || null,
      name: row.batter_name,
    },
    bowler: {
      id: row.bowler_id || null,
      name: row.bowler_name,
    },
    batterRuns: Number(row.batter_runs),
    extras: Number(row.extras),
    extrasType: row.extras_type || null,
    totalRuns: Number(row.total_runs),
    isWicket: Boolean(row.is_wicket),
    wicket: row.wicket_info || null,
    deliveryType: row.delivery_type,
    isLegal: Boolean(row.is_legal),
    score: snapshot,
    commentary: row.commentary_text
      ? {
          text: row.commentary_text,
          generationStatus: row.commentary_status,
        }
      : null,
    createdAt: row.created_at,
  };
}

export async function insertBall(ball, client) {
  const res = await client.query(
    `INSERT INTO balls (
       match_id, innings, seq, over_number, ball_in_over,
       batter_id, batter_name, bowler_id, bowler_name,
       batter_runs, extras, extras_type, total_runs,
       is_wicket, wicket_info, delivery_type, is_legal, score_snapshot
     ) VALUES (
       $1, $2, $3, $4, $5,
       $6, $7, $8, $9,
       $10, $11, $12, $13,
       $14, $15::jsonb, $16, $17, $18::jsonb
     )
     ON CONFLICT (match_id, seq) DO NOTHING
     RETURNING *`,
    [
      ball.matchId,
      ball.innings,
      ball.seq,
      ball.over,
      ball.ballInOver,
      ball.batter.id || null,
      ball.batter.name,
      ball.bowler.id || null,
      ball.bowler.name,
      ball.batterRuns,
      ball.extras,
      ball.extrasType || null,
      ball.totalRuns,
      ball.isWicket,
      ball.wicket ? JSON.stringify(ball.wicket) : null,
      ball.deliveryType,
      ball.isLegal,
      JSON.stringify(ball.score),
    ]
  );
  return res.rows[0] ? formatBallEvent(res.rows[0]) : null;
}

export async function getBallsSince(matchId, sinceSeq = 0, limit = null) {
  const hasLimit = Number.isInteger(limit) && limit > 0;
  const params = hasLimit ? [matchId, sinceSeq, limit] : [matchId, sinceSeq];
  const limitClause = hasLimit ? '\n     LIMIT $3' : '';

  const res = await query(
    `SELECT b.*,
            c.text AS commentary_text,
            c.generation_status AS commentary_status
     FROM balls b
     LEFT JOIN commentary c
       ON c.match_id = b.match_id AND c.ball_seq = b.seq
     WHERE b.match_id = $1 AND b.seq > $2
     ORDER BY b.seq ASC${limitClause}`,
    params
  );
  return res.rows.map(formatBallEvent);
}

/**
 * Iterate every persisted ball strictly after `sinceSeq` in bounded SQL batches
 * until caught up to the latest committed sequence (zero replay gaps).
 */
export async function streamBallsSince(matchId, sinceSeq = 0, onBall, batchSize = 500) {
  let cursor = sinceSeq;
  let total = 0;

  while (true) {
    const batch = await getBallsSince(matchId, cursor, batchSize);
    if (batch.length === 0) break;

    for (const ball of batch) {
      if (ball.seq > cursor) {
        cursor = ball.seq;
        total += 1;
        await onBall(ball);
      }
    }

    if (batch.length < batchSize) break;
  }

  return { lastSeq: cursor, count: total };
}

export async function getRecentBalls(matchId, limit = 50) {
  const res = await query(
    `SELECT * FROM (
       SELECT b.*,
              c.text AS commentary_text,
              c.generation_status AS commentary_status
       FROM balls b
       LEFT JOIN commentary c
         ON c.match_id = b.match_id AND c.ball_seq = b.seq
       WHERE b.match_id = $1
       ORDER BY b.seq DESC
       LIMIT $2
     ) recent
     ORDER BY recent.seq ASC`,
    [matchId, limit]
  );
  return res.rows.map(formatBallEvent);
}

export async function getOverRunsTotal(matchId, innings, overNumber, client = null) {
  const executor = client || { query };
  const res = await executor.query(
    `SELECT COALESCE(SUM(total_runs), 0)::int AS total_runs,
            COUNT(*)::int AS deliveries,
            COUNT(*) FILTER (WHERE is_legal)::int AS legal_deliveries
     FROM balls
     WHERE match_id = $1 AND innings = $2 AND over_number = $3`,
    [matchId, innings, overNumber]
  );
  return res.rows[0];
}

