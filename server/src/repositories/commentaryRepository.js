import { query } from '../config/db.js';

export function formatCommentary(row) {
  if (!row) return null;
  return {
    type: 'commentary',
    id: String(row.id),
    matchId: row.match_id,
    ballSeq: Number(row.ball_seq),
    text: row.text,
    generationStatus: row.generation_status,
    provider: row.provider,
    createdAt: row.created_at,
  };
}

/**
 * Persist commentary idempotently: each (match_id, ball_seq) gets at most one accepted row.
 */
export async function insertCommentaryOnce({ matchId, ballSeq, text, generationStatus, provider }) {
  const res = await query(
    `INSERT INTO commentary (match_id, ball_seq, text, generation_status, provider)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (match_id, ball_seq) DO NOTHING
     RETURNING *`,
    [matchId, ballSeq, text, generationStatus, provider]
  );
  return res.rows[0] ? formatCommentary(res.rows[0]) : null;
}

export async function getCommentaryForMatch(matchId, sinceSeq = 0, limit = 200) {
  const res = await query(
    `SELECT *
     FROM commentary
     WHERE match_id = $1 AND ball_seq > $2
     ORDER BY ball_seq ASC
     LIMIT $3`,
    [matchId, sinceSeq, limit]
  );
  return res.rows.map(formatCommentary);
}

