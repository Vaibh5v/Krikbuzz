import { getTeamRoster } from './matchData.js';

// Weighted delivery probabilities totaling 100
const OUTCOME_WEIGHTS = [
  { type: 'dot', weight: 28 },
  { type: 'single', weight: 26 },
  { type: 'two', weight: 10 },
  { type: 'three', weight: 2 },
  { type: 'four', weight: 12 },
  { type: 'six', weight: 6 },
  { type: 'wicket', weight: 5 },
  { type: 'wide', weight: 4 },
  { type: 'no_ball', weight: 2 },
  { type: 'bye', weight: 2 },
  { type: 'leg_bye', weight: 3 },
];

const WICKET_KINDS = ['caught', 'bowled', 'lbw', 'caught_behind', 'run_out'];

function weightedPick(rng) {
  const totalWeight = OUTCOME_WEIGHTS.reduce((sum, item) => sum + item.weight, 0);
  let threshold = rng() * totalWeight;
  for (const item of OUTCOME_WEIGHTS) {
    threshold -= item.weight;
    if (threshold <= 0) return item.type;
  }
  return 'dot';
}

/**
 * Generate one realistic synthetic delivery based on the current match state.
 * Picks batter/bowler consistently from the team roster using wickets and over count.
 */
export function generateSyntheticDelivery(match, rng = Math.random) {
  const battingRoster = getTeamRoster(match.battingTeam.abbr, match.battingTeam.name);
  const bowlingRoster = getTeamRoster(match.bowlingTeam.abbr, match.bowlingTeam.name);

  const wickets = Number(match.wickets) || 0;
  const legalBalls = Number(match.legalBalls) || 0;
  const overIdx = Math.floor(legalBalls / 6);

  // Maintain two active batters rotating on odd deliveries
  const strikerOffset = (legalBalls + Number(match.nextSeq || 0)) % 2;
  const batterIdx = Math.min(battingRoster.batters.length - 1, wickets + strikerOffset);
  const bowlerIdx = overIdx % bowlingRoster.bowlers.length;

  const batter = battingRoster.batters[batterIdx];
  const bowler = bowlingRoster.bowlers[bowlerIdx];

  const deliveryType = weightedPick(rng);
  let batterRuns = 0;
  let extras = 0;
  let extrasType = null;
  let isWicket = false;
  let wicket = null;

  switch (deliveryType) {
    case 'single':
      batterRuns = 1;
      break;
    case 'two':
      batterRuns = 2;
      break;
    case 'three':
      batterRuns = 3;
      break;
    case 'four':
      batterRuns = 4;
      break;
    case 'six':
      batterRuns = 6;
      break;
    case 'wicket': {
      isWicket = true;
      const kind = WICKET_KINDS[Math.floor(rng() * WICKET_KINDS.length)];
      wicket = {
        kind,
        dismissedBatter: batter.name,
        creditedToBowler: kind !== 'run_out',
      };
      break;
    }
    case 'wide':
      extras = rng() < 0.85 ? 1 : 2;
      extrasType = 'wide';
      break;
    case 'no_ball':
      extras = 1;
      extrasType = 'no_ball';
      // Batters can score off a no-ball too
      batterRuns = rng() < 0.55 ? 0 : rng() < 0.8 ? 1 : 4;
      break;
    case 'bye':
      extras = rng() < 0.75 ? 1 : 2;
      extrasType = 'bye';
      break;
    case 'leg_bye':
      extras = rng() < 0.8 ? 1 : 2;
      extrasType = 'leg_bye';
      break;
    case 'dot':
    default:
      break;
  }

  return {
    deliveryType,
    batterRuns,
    extras,
    extrasType,
    isWicket,
    wicket,
    batter,
    bowler,
  };
}

