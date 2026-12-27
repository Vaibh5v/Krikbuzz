import { query } from '../config/db.js';

export function formatInningsSummary(row) {
  if (!row) return null;
  return {
    type: 'innings_summary',
    id: String(row.id),
    matchId: row.match_id,
    innings: Number(row.innings),
    headline: row.headline,
    highlights: Array.isArray(row.highlights) ? row.highlights : [],
    stats: row.stats_snapshot || {},
    generationStatus: row.generation_status,
    provider: row.provider,
    createdAt: row.created_at,
  };
}

export async function insertInningsSummaryOnce({
  matchId,
  innings,
  headline,
  highlights,
  statsSnapshot,
  generationStatus,
  provider,
}) {
  const res = await query(
    `INSERT INTO innings_summaries (
       match_id, innings, headline, highlights, stats_snapshot, generation_status, provider
     ) VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6, $7)
     ON CONFLICT (match_id, innings) DO NOTHING
     RETURNING *`,
    [
      matchId,
      innings,
      headline,
      JSON.stringify(highlights),
      JSON.stringify(statsSnapshot),
      generationStatus,
      provider,
    ]
  );
  return res.rows[0] ? formatInningsSummary(res.rows[0]) : null;
}

export async function getInningsSummaries(matchId, limit = 6) {
  const res = await query(
    `SELECT *
     FROM innings_summaries
     WHERE match_id = $1
     ORDER BY innings DESC
     LIMIT $2`,
    [matchId, limit]
  );
  return res.rows.map(formatInningsSummary);
}

export async function getInningsSummaryByInnings(matchId, innings) {
  const res = await query(
    `SELECT *
     FROM innings_summaries
     WHERE match_id = $1 AND innings = $2
     LIMIT 1`,
    [matchId, innings]
  );
  return res.rows[0] ? formatInningsSummary(res.rows[0]) : null;
}
