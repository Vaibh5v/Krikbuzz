import { query } from '../config/db.js';

/**
 * Allowlisted, parameterized SQL statistics queries for grounded "Ask the Match" Q&A.
 * No dynamic SQL generation or LLM-produced SQL is ever allowed.
 */

export async function getMatchSummaryStats(matchId) {
  const res = await query(
    `SELECT
       COUNT(*)::int AS total_deliveries,
       COUNT(*) FILTER (WHERE is_legal)::int AS legal_balls,
       COALESCE(SUM(total_runs), 0)::int AS total_runs,
       COALESCE(SUM(batter_runs), 0)::int AS batter_runs,
       COALESCE(SUM(extras), 0)::int AS total_extras,
       COALESCE(SUM(extras) FILTER (WHERE extras_type = 'wide'), 0)::int AS wides,
       COALESCE(SUM(extras) FILTER (WHERE extras_type = 'no_ball'), 0)::int AS no_balls,
       COALESCE(SUM(extras) FILTER (WHERE extras_type = 'bye'), 0)::int AS byes,
       COALESCE(SUM(extras) FILTER (WHERE extras_type = 'leg_bye'), 0)::int AS leg_byes,
       COUNT(*) FILTER (WHERE is_wicket)::int AS total_wickets,
       COUNT(*) FILTER (WHERE delivery_type = 'four')::int AS fours,
       COUNT(*) FILTER (WHERE delivery_type = 'six')::int AS sixes,
       COUNT(*) FILTER (WHERE delivery_type = 'dot')::int AS dots
     FROM balls
     WHERE match_id = $1`,
    [matchId]
  );
  return res.rows[0];
}

export async function getTopBatters(matchId, innings = null, limit = 5) {
  const params = [matchId];
  let filter = '';
  if (innings !== null) {
    params.push(innings);
    filter = ` AND innings = $${params.length}`;
  }
  params.push(limit);

  const res = await query(
    `SELECT
       batter_name,
       COALESCE(SUM(batter_runs), 0)::int AS runs,
       COUNT(*) FILTER (WHERE is_legal OR extras_type = 'no_ball')::int AS balls_faced,
       COUNT(*) FILTER (WHERE delivery_type = 'four')::int AS fours,
       COUNT(*) FILTER (WHERE delivery_type = 'six')::int AS sixes,
       CASE
         WHEN COUNT(*) FILTER (WHERE is_legal OR extras_type = 'no_ball') > 0
         THEN ROUND((SUM(batter_runs)::numeric / COUNT(*) FILTER (WHERE is_legal OR extras_type = 'no_ball')) * 100, 1)
         ELSE 0
       END AS strike_rate
     FROM balls
     WHERE match_id = $1${filter}
     GROUP BY batter_name
     ORDER BY runs DESC, balls_faced ASC, batter_name ASC
     LIMIT $${params.length}`,
    params
  );
  return res.rows;
}

export async function getTopBowlers(matchId, innings = null, limit = 5) {
  const params = [matchId];
  let filter = '';
  if (innings !== null) {
    params.push(innings);
    filter = ` AND innings = $${params.length}`;
  }
  params.push(limit);

  const res = await query(
    `SELECT
       bowler_name,
       COUNT(*) FILTER (WHERE is_wicket AND (wicket_info->>'creditedToBowler' IS DISTINCT FROM 'false'))::int AS wickets,
       COALESCE(SUM(CASE WHEN extras_type IN ('bye', 'leg_bye') THEN 0 ELSE total_runs END), 0)::int AS runs_conceded,
       COUNT(*) FILTER (WHERE is_legal)::int AS legal_balls,
       COUNT(*) FILTER (WHERE delivery_type = 'dot')::int AS dots
     FROM balls
     WHERE match_id = $1${filter}
     GROUP BY bowler_name
     ORDER BY wickets DESC, runs_conceded ASC, bowler_name ASC
     LIMIT $${params.length}`,
    params
  );
  return res.rows;
}

export async function getLastCompletedOrCurrentOver(matchId, innings) {
  const res = await query(
    `SELECT
       over_number,
       COALESCE(SUM(total_runs), 0)::int AS runs,
       COUNT(*) FILTER (WHERE is_wicket)::int AS wickets,
       COUNT(*) FILTER (WHERE is_legal)::int AS legal_balls,
       MAX(bowler_name) AS bowler_name,
       ARRAY_AGG(delivery_type ORDER BY seq ASC) AS outcomes
     FROM balls
     WHERE match_id = $1 AND innings = $2
     GROUP BY over_number
     ORDER BY over_number DESC
     LIMIT 2`,
    [matchId, innings]
  );
  return res.rows;
}

export async function getFallOfWickets(matchId, innings = null) {
  const params = [matchId];
  let filter = '';
  if (innings !== null) {
    params.push(innings);
    filter = ` AND innings = $${params.length}`;
  }

  const res = await query(
    `SELECT
       seq,
       innings,
       over_number,
       ball_in_over,
       batter_name,
       bowler_name,
       wicket_info,
       score_snapshot
     FROM balls
     WHERE match_id = $1 AND is_wicket = TRUE${filter}
     ORDER BY seq ASC
     LIMIT 20`,
    params
  );
  return res.rows;
}

export async function getBatterStatsByName(matchId, searchName) {
  const res = await query(
    `SELECT
       batter_name,
       COALESCE(SUM(batter_runs), 0)::int AS runs,
       COUNT(*) FILTER (WHERE is_legal OR extras_type = 'no_ball')::int AS balls_faced,
       COUNT(*) FILTER (WHERE delivery_type = 'four')::int AS fours,
       COUNT(*) FILTER (WHERE delivery_type = 'six')::int AS sixes
     FROM balls
     WHERE match_id = $1 AND LOWER(batter_name) LIKE LOWER($2)
     GROUP BY batter_name
     ORDER BY runs DESC
     LIMIT 3`,
    [matchId, `%${searchName}%`]
  );
  return res.rows;
}

export async function getBowlerStatsByName(matchId, searchName) {
  const res = await query(
    `SELECT
       bowler_name,
       COUNT(*) FILTER (WHERE is_wicket AND (wicket_info->>'creditedToBowler' IS DISTINCT FROM 'false'))::int AS wickets,
       COALESCE(SUM(CASE WHEN extras_type IN ('bye', 'leg_bye') THEN 0 ELSE total_runs END), 0)::int AS runs_conceded,
       COUNT(*) FILTER (WHERE is_legal)::int AS legal_balls
     FROM balls
     WHERE match_id = $1 AND LOWER(bowler_name) LIKE LOWER($2)
     GROUP BY bowler_name
     ORDER BY wickets DESC
     LIMIT 3`,
    [matchId, `%${searchName}%`]
  );
  return res.rows;
}

export async function getRecentDeliveriesSummary(matchId, limit = 6) {
  const res = await query(
    `SELECT seq, innings, over_number, ball_in_over, batter_name, bowler_name,
            total_runs, batter_runs, extras, extras_type, delivery_type, is_wicket
     FROM balls
     WHERE match_id = $1
     ORDER BY seq DESC
     LIMIT $2`,
    [matchId, limit]
  );
  return res.rows.reverse();
}

/**
 * Full authoritative scorecard computed directly from persisted balls in PostgreSQL.
 * Returns per-innings batting, bowling, extras, fall of wickets, and totals.
 */
export async function getMatchScorecardData(matchId, maxInnings = 4) {
  const inningsRes = await query(
    `SELECT
       innings,
       COUNT(*)::int AS total_deliveries,
       COUNT(*) FILTER (WHERE is_legal)::int AS legal_balls,
       COALESCE(SUM(total_runs), 0)::int AS total_runs,
       COUNT(*) FILTER (WHERE is_wicket)::int AS wickets,
       COALESCE(SUM(extras), 0)::int AS extras_total,
       COALESCE(SUM(extras) FILTER (WHERE extras_type = 'wide'), 0)::int AS wides,
       COALESCE(SUM(extras) FILTER (WHERE extras_type = 'no_ball'), 0)::int AS no_balls,
       COALESCE(SUM(extras) FILTER (WHERE extras_type = 'bye'), 0)::int AS byes,
       COALESCE(SUM(extras) FILTER (WHERE extras_type = 'leg_bye'), 0)::int AS leg_byes,
       (ARRAY_AGG(score_snapshot ORDER BY seq DESC))[1] AS latest_snapshot
     FROM balls
     WHERE match_id = $1
     GROUP BY innings
     ORDER BY innings DESC
     LIMIT $2`,
    [matchId, maxInnings]
  );

  if (inningsRes.rows.length === 0) return [];

  const inningsNumbers = inningsRes.rows.map((r) => Number(r.innings));

  const [battingRes, bowlingRes, fowRes] = await Promise.all([
    query(
      `SELECT
         innings,
         batter_name,
         MIN(seq)::int AS first_seq,
         COALESCE(SUM(batter_runs), 0)::int AS runs,
         COUNT(*) FILTER (WHERE is_legal OR extras_type = 'no_ball')::int AS balls_faced,
         COUNT(*) FILTER (WHERE delivery_type = 'four')::int AS fours,
         COUNT(*) FILTER (WHERE delivery_type = 'six')::int AS sixes,
         MAX(CASE WHEN is_wicket THEN COALESCE(wicket_info->>'kind', 'out') || ' b ' || bowler_name END) AS dismissal,
         BOOL_OR(is_wicket) AS is_out
       FROM balls
       WHERE match_id = $1 AND innings = ANY($2::int[])
       GROUP BY innings, batter_name
       ORDER BY innings DESC, first_seq ASC`,
      [matchId, inningsNumbers]
    ),
    query(
      `WITH per_over AS (
         SELECT
           innings,
           bowler_name,
           over_number,
           MIN(seq)::int AS over_first_seq,
           COUNT(*) FILTER (WHERE is_legal)::int AS legal_balls,
           COALESCE(SUM(CASE WHEN extras_type IN ('bye', 'leg_bye') THEN 0 ELSE total_runs END), 0)::int AS runs_conceded,
           COUNT(*) FILTER (WHERE is_wicket AND (wicket_info->>'creditedToBowler' IS DISTINCT FROM 'false'))::int AS wickets,
           COUNT(*) FILTER (WHERE delivery_type = 'wide')::int AS wides,
           COUNT(*) FILTER (WHERE delivery_type = 'no_ball')::int AS no_balls
         FROM balls
         WHERE match_id = $1 AND innings = ANY($2::int[])
         GROUP BY innings, bowler_name, over_number
       )
       SELECT
         innings,
         bowler_name,
         MIN(over_first_seq)::int AS first_seq,
         SUM(legal_balls)::int AS legal_balls,
         COUNT(*) FILTER (WHERE legal_balls = 6 AND runs_conceded = 0)::int AS maidens,
         SUM(runs_conceded)::int AS runs_conceded,
         SUM(wickets)::int AS wickets,
         SUM(wides)::int AS wides,
         SUM(no_balls)::int AS no_balls
       FROM per_over
       GROUP BY innings, bowler_name
       ORDER BY innings DESC, first_seq ASC`,
      [matchId, inningsNumbers]
    ),
    query(
      `SELECT
         innings,
         seq,
         over_number,
         ball_in_over,
         batter_name,
         bowler_name,
         wicket_info,
         score_snapshot
       FROM balls
       WHERE match_id = $1 AND is_wicket = TRUE AND innings = ANY($2::int[])
       ORDER BY innings DESC, seq ASC`,
      [matchId, inningsNumbers]
    ),
  ]);

  return inningsRes.rows.map((inn) => {
    const inningsNum = Number(inn.innings);
    const snap = inn.latest_snapshot || {};
    const legalBalls = Number(inn.legal_balls);
    const totalRuns = Number(inn.total_runs);

    const batting = battingRes.rows
      .filter((b) => Number(b.innings) === inningsNum)
      .map((b) => {
        const ballsFaced = Number(b.balls_faced);
        const runs = Number(b.runs);
        return {
          name: b.batter_name,
          runs,
          balls: ballsFaced,
          fours: Number(b.fours),
          sixes: Number(b.sixes),
          strikeRate: ballsFaced > 0 ? Number(((runs / ballsFaced) * 100).toFixed(1)) : 0,
          isOut: Boolean(b.is_out),
          dismissal: b.is_out ? String(b.dismissal || 'out').replace(/_/g, ' ') : 'not out',
        };
      });

    const bowling = bowlingRes.rows
      .filter((bo) => Number(bo.innings) === inningsNum)
      .map((bo) => {
        const boLegal = Number(bo.legal_balls);
        const runsConceded = Number(bo.runs_conceded);
        const oversFloat = boLegal / 6;
        return {
          name: bo.bowler_name,
          legalBalls: boLegal,
          overs: `${Math.floor(boLegal / 6)}.${boLegal % 6}`,
          maidens: Number(bo.maidens),
          runs: runsConceded,
          wickets: Number(bo.wickets),
          wides: Number(bo.wides),
          noBalls: Number(bo.no_balls),
          economy: oversFloat > 0 ? Number((runsConceded / oversFloat).toFixed(2)) : 0,
        };
      });

    const fallOfWickets = fowRes.rows
      .filter((w) => Number(w.innings) === inningsNum)
      .map((w) => ({
        seq: Number(w.seq),
        wicketNumber: w.score_snapshot?.wickets ?? null,
        score: w.score_snapshot?.runs ?? null,
        over: `${Math.max(0, Number(w.over_number) - 1)}.${w.ball_in_over}`,
        batter: w.batter_name,
        bowler: w.bowler_name,
        kind: (w.wicket_info?.kind || 'out').replace(/_/g, ' '),
      }));

    return {
      innings: inningsNum,
      displayInnings: ((inningsNum - 1) % 2) + 1,
      battingTeam: snap.battingTeam || null,
      bowlingTeam: snap.bowlingTeam || null,
      runs: totalRuns,
      wickets: Number(inn.wickets),
      legalBalls,
      overs: `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`,
      runRate: legalBalls > 0 ? Number(((totalRuns / legalBalls) * 6).toFixed(2)) : 0,
      extras: {
        total: Number(inn.extras_total),
        wides: Number(inn.wides),
        noBalls: Number(inn.no_balls),
        byes: Number(inn.byes),
        legByes: Number(inn.leg_byes),
      },
      batting,
      bowling,
      fallOfWickets,
    };
  });
}

/**
 * Over-by-over summary computed directly from persisted deliveries.
 */
export async function getMatchOversSummary(matchId, innings = null, limit = 24) {
  const params = [matchId];
  let inningsFilter = '';
  if (innings !== null) {
    params.push(innings);
    inningsFilter = ` AND innings = $${params.length}`;
  }
  params.push(limit);

  const res = await query(
    `SELECT
       innings,
       over_number,
       MAX(bowler_name) AS bowler_name,
       COALESCE(SUM(total_runs), 0)::int AS runs,
       COUNT(*) FILTER (WHERE is_wicket)::int AS wickets,
       COUNT(*) FILTER (WHERE is_legal)::int AS legal_balls,
       (ARRAY_AGG(score_snapshot ORDER BY seq DESC))[1] AS end_score,
       JSON_AGG(
         JSON_BUILD_OBJECT(
           'seq', seq,
           'deliveryType', delivery_type,
           'totalRuns', total_runs,
           'extras', extras,
           'isWicket', is_wicket,
           'isLegal', is_legal
         )
         ORDER BY seq ASC
       ) AS deliveries
     FROM balls
     WHERE match_id = $1${inningsFilter}
     GROUP BY innings, over_number
     ORDER BY innings DESC, over_number DESC
     LIMIT $${params.length}`,
    params
  );

  return res.rows.map((row) => ({
    innings: Number(row.innings),
    over: Number(row.over_number),
    bowler: row.bowler_name,
    runs: Number(row.runs),
    wickets: Number(row.wickets),
    legalBalls: Number(row.legal_balls),
    isCompleted: Number(row.legal_balls) >= 6,
    endScore: row.end_score
      ? {
          runs: row.end_score.runs,
          wickets: row.end_score.wickets,
          overs: row.end_score.overs,
          battingTeam: row.end_score.battingTeam,
        }
      : null,
    deliveries: Array.isArray(row.deliveries) ? row.deliveries : [],
  }));
}

/**
 * Verified SQL aggregate snapshot for a single completed innings (used by G2 AI innings summary).
 */
export async function getInningsFactsForSummary(matchId, innings) {
  const [summaryRes, topBatters, topBowlers, bigOverRes] = await Promise.all([
    query(
      `SELECT
         COUNT(*)::int AS total_deliveries,
         COUNT(*) FILTER (WHERE is_legal)::int AS legal_balls,
         COALESCE(SUM(total_runs), 0)::int AS total_runs,
         COUNT(*) FILTER (WHERE is_wicket)::int AS wickets,
         COALESCE(SUM(extras), 0)::int AS extras,
         COUNT(*) FILTER (WHERE delivery_type = 'four')::int AS fours,
         COUNT(*) FILTER (WHERE delivery_type = 'six')::int AS sixes,
         COUNT(*) FILTER (WHERE delivery_type = 'dot')::int AS dots,
         (ARRAY_AGG(score_snapshot ORDER BY seq DESC))[1] AS end_snapshot
       FROM balls
       WHERE match_id = $1 AND innings = $2`,
      [matchId, innings]
    ),
    getTopBatters(matchId, innings, 1),
    getTopBowlers(matchId, innings, 1),
    query(
      `SELECT over_number, COALESCE(SUM(total_runs), 0)::int AS runs, MAX(bowler_name) AS bowler_name
       FROM balls
       WHERE match_id = $1 AND innings = $2
       GROUP BY over_number
       ORDER BY runs DESC, over_number ASC
       LIMIT 1`,
      [matchId, innings]
    ),
  ]);

  const row = summaryRes.rows[0];
  if (!row || Number(row.total_deliveries) === 0) return null;

  const legalBalls = Number(row.legal_balls);
  const runs = Number(row.total_runs);
  const snap = row.end_snapshot || {};

  return {
    matchId,
    innings: Number(innings),
    displayInnings: ((Number(innings) - 1) % 2) + 1,
    battingTeam: snap.battingTeam?.name || 'Batting Team',
    battingAbbr: snap.battingTeam?.abbr || 'BAT',
    bowlingTeam: snap.bowlingTeam?.name || 'Bowling Team',
    bowlingAbbr: snap.bowlingTeam?.abbr || 'BOWL',
    runs,
    wickets: Number(row.wickets),
    overs: `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`,
    legalBalls,
    runRate: legalBalls > 0 ? Number(((runs / legalBalls) * 6).toFixed(2)) : 0,
    extras: Number(row.extras),
    fours: Number(row.fours),
    sixes: Number(row.sixes),
    dots: Number(row.dots),
    topBatter: topBatters[0]
      ? {
          name: topBatters[0].batter_name,
          runs: Number(topBatters[0].runs),
          balls: Number(topBatters[0].balls_faced),
          fours: Number(topBatters[0].fours),
          sixes: Number(topBatters[0].sixes),
        }
      : null,
    topBowler: topBowlers[0]
      ? {
          name: topBowlers[0].bowler_name,
          wickets: Number(topBowlers[0].wickets),
          runs: Number(topBowlers[0].runs_conceded),
          overs: `${Math.floor(Number(topBowlers[0].legal_balls) / 6)}.${Number(topBowlers[0].legal_balls) % 6}`,
        }
      : null,
    biggestOver: bigOverRes.rows[0]
      ? {
          over: Number(bigOverRes.rows[0].over_number),
          runs: Number(bigOverRes.rows[0].runs),
          bowler: bigOverRes.rows[0].bowler_name,
        }
      : null,
  };
}

