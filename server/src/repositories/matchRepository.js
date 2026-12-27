import { query } from '../config/db.js';

export function formatMatch(row) {
  if (!row) return null;
  const lastSeq = Math.max(0, Number(row.next_seq) - 1);
  return {
    id: row.id,
    title: row.title,
    venue: row.venue,
    format: row.format,
    oversLimit: Number(row.overs_limit),
    status: row.status,
    currentInnings: Number(row.current_innings),
    displayInnings: ((Number(row.current_innings) - 1) % 2) + 1,
    battingTeam: {
      name: row.batting_team_name,
      abbr: row.batting_team_abbr,
    },
    bowlingTeam: {
      name: row.bowling_team_name,
      abbr: row.bowling_team_abbr,
    },
    runs: Number(row.runs),
    wickets: Number(row.wickets),
    legalBalls: Number(row.legal_balls),
    overs: row.overs_display,
    runRate: Number(row.run_rate),
    target: row.target !== null && row.target !== undefined ? Number(row.target) : null,
    inningsSummary: Array.isArray(row.innings_data) ? row.innings_data : [],
    nextSeq: Number(row.next_seq),
    lastSeq,
    currentOver: Math.floor(Number(row.legal_balls) / 6) + 1,
    isSimulated: Boolean(row.is_simulated),
    simulatorEnabled: Boolean(row.simulator_enabled),
    updatedAt: row.updated_at,
    createdAt: row.created_at,
  };
}

export async function listMatches() {
  const res = await query(
    `SELECT *
     FROM matches
     ORDER BY CASE WHEN id = 'demo' THEN 0 ELSE 1 END, created_at ASC`
  );
  return res.rows.map(formatMatch);
}

export async function findMatchById(id, client = null) {
  const executor = client || { query };
  const res = await executor.query('SELECT * FROM matches WHERE id = $1 LIMIT 1', [id]);
  return res.rows[0] ? formatMatch(res.rows[0]) : null;
}

export async function findMatchRowForUpdate(id, client) {
  const res = await client.query('SELECT * FROM matches WHERE id = $1 FOR UPDATE', [id]);
  return res.rows[0] || null;
}

export async function updateMatchAfterDelivery(id, nextState, client) {
  const res = await client.query(
    `UPDATE matches
     SET status = $2,
         current_innings = $3,
         batting_team_name = $4,
         batting_team_abbr = $5,
         bowling_team_name = $6,
         bowling_team_abbr = $7,
         runs = $8,
         wickets = $9,
         legal_balls = $10,
         overs_display = $11,
         run_rate = $12,
         target = $13,
         innings_data = $14::jsonb,
         next_seq = $15,
         updated_at = NOW()
     WHERE id = $1
     RETURNING *`,
    [
      id,
      nextState.status,
      nextState.currentInnings,
      nextState.battingTeam.name,
      nextState.battingTeam.abbr,
      nextState.bowlingTeam.name,
      nextState.bowlingTeam.abbr,
      nextState.runs,
      nextState.wickets,
      nextState.legalBalls,
      nextState.overs,
      nextState.runRate,
      nextState.target,
      JSON.stringify(nextState.inningsSummary),
      nextState.nextSeq,
    ]
  );
  return formatMatch(res.rows[0]);
}

export async function setSimulatorEnabled(id, enabled) {
  const res = await query(
    `UPDATE matches
     SET simulator_enabled = $2,
         simulator_owner = CASE WHEN $2 THEN simulator_owner ELSE NULL END,
         simulator_lease_until = CASE WHEN $2 THEN simulator_lease_until ELSE NULL END,
         updated_at = NOW()
     WHERE id = $1
     RETURNING *`,
    [id, enabled]
  );
  return res.rows[0] ? formatMatch(res.rows[0]) : null;
}

/**
 * Acquire or renew a distributed simulator lease in PostgreSQL so
 * multiple backend instances do not run duplicate simulation loops.
 */
export async function acquireSimulatorLease(id, ownerId, leaseSeconds = 15) {
  const res = await query(
    `UPDATE matches
     SET simulator_owner = $2,
         simulator_lease_until = NOW() + make_interval(secs => $3::int),
         updated_at = NOW()
     WHERE id = $1
       AND simulator_enabled = TRUE
       AND (
         simulator_owner IS NULL
         OR simulator_owner = $2
         OR simulator_lease_until IS NULL
         OR simulator_lease_until < NOW()
       )
     RETURNING id, simulator_owner, simulator_lease_until`,
    [id, ownerId, leaseSeconds]
  );
  return res.rows.length > 0;
}

export async function releaseSimulatorLease(id, ownerId) {
  await query(
    `UPDATE matches
     SET simulator_owner = NULL,
         simulator_lease_until = NULL,
         updated_at = NOW()
     WHERE id = $1 AND simulator_owner = $2`,
    [id, ownerId]
  );
}

