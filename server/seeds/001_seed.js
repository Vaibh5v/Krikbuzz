import { pool, query } from '../src/config/db.js';
import { pathToFileURL } from 'node:url';

export const DEMO_MATCH_ID = 'demo';

export async function seedMatches() {
  await query(
    `INSERT INTO matches (
       id, title, venue, format, overs_limit, status, current_innings,
       batting_team_name, batting_team_abbr, bowling_team_name, bowling_team_abbr,
       runs, wickets, legal_balls, overs_display, run_rate, target,
       innings_data, next_seq, is_simulated, simulator_enabled
     ) VALUES (
       $1, $2, $3, 'T20', 20, 'live', 1,
       'Mumbai Mariners', 'MM', 'London Monarchs', 'LM',
       0, 0, 0, '0.0', 0.00, NULL,
       '[]'::jsonb, 1, TRUE, TRUE
     )
     ON CONFLICT (id) DO NOTHING`,
    [
      DEMO_MATCH_ID,
      'Mumbai Mariners vs London Monarchs (Simulated Demo)',
      'Krikbuzz Arena (Synthetic Feed)',
    ]
  );

  // Secondary completed showcase match so GET /api/matches returns multiple realistic fixtures
  await query(
    `INSERT INTO matches (
       id, title, venue, format, overs_limit, status, current_innings,
       batting_team_name, batting_team_abbr, bowling_team_name, bowling_team_abbr,
       runs, wickets, legal_balls, overs_display, run_rate, target,
       innings_data, next_seq, is_simulated, simulator_enabled
     ) VALUES (
       'syd-blr-showcase', 'Sydney Strikers vs Bengaluru Blazers', 'Docklands Synthetic Ground',
       'T20', 20, 'scheduled', 1,
       'Sydney Strikers', 'SS', 'Bengaluru Blazers', 'BB',
       0, 0, 0, '0.0', 0.00, NULL,
       '[]'::jsonb, 1, TRUE, FALSE
     )
     ON CONFLICT (id) DO NOTHING`
  );

  console.log('[seed] Ensured demo and showcase matches exist.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  seedMatches()
    .then(async () => {
      await pool.end();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('[seed] Failed:', err.message);
      await pool.end();
      process.exit(1);
    });
}

