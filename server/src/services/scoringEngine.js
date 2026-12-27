/**
 * Pure Cricket Scoring Engine for Krikbuzz Live.
 * Zero I/O, zero database access — fully deterministic and unit-testable.
 */

export const PREDICTION_BUCKETS = ['0-5', '6-10', '11+'];

/**
 * Format legal balls into standard cricket over notation.
 * Example: 63 legal balls -> "10.3" (10 completed overs and 3 balls).
 */
export function formatOvers(legalBalls) {
  const safeBalls = Math.max(0, Math.floor(Number(legalBalls) || 0));
  const completedOvers = Math.floor(safeBalls / 6);
  const ballsInCurrentOver = safeBalls % 6;
  return `${completedOvers}.${ballsInCurrentOver}`;
}

/**
 * Calculate innings run rate = (total runs / legal balls) * 6.
 * Returns 0 when no legal balls have been bowled.
 */
export function calculateRunRate(runs, legalBalls) {
  const safeRuns = Math.max(0, Number(runs) || 0);
  const safeBalls = Math.max(0, Number(legalBalls) || 0);
  if (safeBalls === 0) return 0;
  return Number(((safeRuns / safeBalls) * 6).toFixed(2));
}

/**
 * 1-indexed over number currently in progress before the next delivery is bowled.
 * legalBalls = 0..5 => over 1
 * legalBalls = 6..11 => over 2
 * legalBalls = 24..29 => over 5
 */
export function getCurrentOverNumber(legalBalls) {
  return Math.floor(Math.max(0, Number(legalBalls) || 0) / 6) + 1;
}

/**
 * Classify total runs scored in an over into the ordered prediction buckets.
 */
export function classifyOverBucket(runsInOver) {
  const runs = Math.max(0, Number(runsInOver) || 0);
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

/**
 * Score a prediction against the actual bucket:
 *   exact match = 10 points
 *   immediately adjacent bucket = 3 points
 *   otherwise = 0 points
 */
export function scorePredictionBucket(predictedBucket, actualBucket) {
  const predictedIdx = PREDICTION_BUCKETS.indexOf(predictedBucket);
  const actualIdx = PREDICTION_BUCKETS.indexOf(actualBucket);
  if (predictedIdx === -1 || actualIdx === -1) {
    throw new Error(`Invalid prediction bucket: ${predictedBucket} vs ${actualBucket}`);
  }
  const distance = Math.abs(predictedIdx - actualIdx);
  if (distance === 0) return 10;
  if (distance === 1) return 3;
  return 0;
}

/**
 * Normalize & validate a raw delivery outcome so scoring invariants always hold.
 */
export function normalizeDelivery(input) {
  const deliveryType = input.deliveryType;
  let batterRuns = Math.max(0, Number(input.batterRuns) || 0);
  let extras = Math.max(0, Number(input.extras) || 0);
  let extrasType = input.extrasType || null;
  let isWicket = Boolean(input.isWicket);
  let isLegal = true;

  switch (deliveryType) {
    case 'dot':
      batterRuns = 0;
      extras = 0;
      extrasType = null;
      isLegal = true;
      isWicket = false;
      break;
    case 'single':
      batterRuns = 1;
      extras = 0;
      extrasType = null;
      isLegal = true;
      isWicket = false;
      break;
    case 'two':
      batterRuns = 2;
      extras = 0;
      extrasType = null;
      isLegal = true;
      isWicket = false;
      break;
    case 'three':
      batterRuns = 3;
      extras = 0;
      extrasType = null;
      isLegal = true;
      isWicket = false;
      break;
    case 'four':
      batterRuns = 4;
      extras = 0;
      extrasType = null;
      isLegal = true;
      isWicket = false;
      break;
    case 'six':
      batterRuns = 6;
      extras = 0;
      extrasType = null;
      isLegal = true;
      isWicket = false;
      break;
    case 'wicket':
      batterRuns = input.batterRuns ? Math.max(0, Number(input.batterRuns)) : 0;
      extras = 0;
      extrasType = null;
      isLegal = true;
      isWicket = true;
      break;
    case 'wide':
      batterRuns = 0;
      extras = Math.max(1, Number(input.extras) || 1);
      extrasType = 'wide';
      isLegal = false;
      break;
    case 'no_ball':
      extras = Math.max(1, Number(input.extras) || 1);
      extrasType = 'no_ball';
      isLegal = false;
      break;
    case 'bye':
      batterRuns = 0;
      extras = Math.max(1, Number(input.extras) || 1);
      extrasType = 'bye';
      isLegal = true;
      break;
    case 'leg_bye':
      batterRuns = 0;
      extras = Math.max(1, Number(input.extras) || 1);
      extrasType = 'leg_bye';
      isLegal = true;
      break;
    default:
      throw new Error(`Unsupported delivery type: ${deliveryType}`);
  }

  const totalRuns = batterRuns + extras;

  return {
    deliveryType,
    batterRuns,
    extras,
    extrasType,
    totalRuns,
    isWicket,
    wicket: isWicket ? input.wicket || { kind: 'caught', creditedToBowler: true } : null,
    isLegal,
    batter: input.batter,
    bowler: input.bowler,
  };
}

/**
 * Apply a single normalized delivery to the current match row state.
 * Returns:
 *   - ball: persistence-ready ball object (with score snapshot reflecting the ball just bowled)
 *   - nextState: updated match row state (may transition to next innings for continuous demo)
 *   - meta: { lockedOver, completedOver, inningsEnded, matchCompleted }
 */
export function applyDelivery(matchRow, rawDelivery) {
  const delivery = normalizeDelivery(rawDelivery);

  const innings = Number(matchRow.current_innings);
  const oversLimit = Number(matchRow.overs_limit);
  const maxLegalBalls = oversLimit * 6;
  const seq = Number(matchRow.next_seq);

  const runsBefore = Number(matchRow.runs);
  const wicketsBefore = Number(matchRow.wickets);
  const legalBallsBefore = Number(matchRow.legal_balls);
  const target = matchRow.target !== null && matchRow.target !== undefined ? Number(matchRow.target) : null;

  const overNumber = getCurrentOverNumber(legalBallsBefore);
  const ballInOver = (legalBallsBefore % 6) + 1;
  const isFirstDeliveryOfOver = legalBallsBefore % 6 === 0;

  const runsAfter = runsBefore + delivery.totalRuns;
  const wicketsAfter = Math.min(10, wicketsBefore + (delivery.isWicket ? 1 : 0));
  const legalBallsAfter = legalBallsBefore + (delivery.isLegal ? 1 : 0);
  const oversAfter = formatOvers(legalBallsAfter);
  const runRateAfter = calculateRunRate(runsAfter, legalBallsAfter);

  const battingTeam = {
    name: matchRow.batting_team_name,
    abbr: matchRow.batting_team_abbr,
  };
  const bowlingTeam = {
    name: matchRow.bowling_team_name,
    abbr: matchRow.bowling_team_abbr,
  };

  const displayInnings = ((innings - 1) % 2) + 1;
  const isSecondInningsOfCycle = displayInnings === 2;

  const chasedTarget = isSecondInningsOfCycle && target !== null && runsAfter >= target;
  const allOut = wicketsAfter >= 10;
  const oversCompleted = legalBallsAfter >= maxLegalBalls;
  const inningsEnded = chasedTarget || allOut || oversCompleted;
  const overCompleted = (delivery.isLegal && legalBallsAfter % 6 === 0) || inningsEnded;

  const existingSummary = Array.isArray(matchRow.innings_data) ? [...matchRow.innings_data] : [];
  const currentInningsSummary = {
    innings,
    displayInnings,
    battingTeam,
    bowlingTeam,
    runs: runsAfter,
    wickets: wicketsAfter,
    legalBalls: legalBallsAfter,
    overs: oversAfter,
    runRate: runRateAfter,
    completed: inningsEnded,
  };

  const updatedSummary = existingSummary.filter((s) => Number(s.innings) !== innings);
  updatedSummary.push(currentInningsSummary);
  // Keep latest 6 innings entries in match row JSON so payload stays compact
  const boundedSummary = updatedSummary.slice(-6);

  let nextStatus = 'live';
  let resultText = null;
  if (inningsEnded && isSecondInningsOfCycle) {
    resultText = chasedTarget
      ? `${battingTeam.abbr} won by ${10 - wicketsAfter} wickets`
      : target !== null && runsAfter === target - 1
      ? 'Match tied'
      : `${bowlingTeam.abbr} won by ${(target ? target - 1 : 0) - runsAfter} runs`;
  }

  // Score snapshot captured right after this ball (what clients display for this exact delivery)
  const scoreSnapshot = {
    innings,
    displayInnings,
    runs: runsAfter,
    wickets: wicketsAfter,
    legalBalls: legalBallsAfter,
    overs: oversAfter,
    runRate: runRateAfter,
    target,
    battingTeam,
    bowlingTeam,
    status: inningsEnded && isSecondInningsOfCycle ? 'completed' : inningsEnded ? 'innings_break' : 'live',
    result: resultText,
    inningsSummary: boundedSummary,
  };

  // Next persistent state on the matches table
  let nextState = {
    status: nextStatus,
    currentInnings: innings,
    battingTeam,
    bowlingTeam,
    runs: runsAfter,
    wickets: wicketsAfter,
    legalBalls: legalBallsAfter,
    overs: oversAfter,
    runRate: runRateAfter,
    target,
    inningsSummary: boundedSummary,
    nextSeq: seq + 1,
  };

  if (inningsEnded) {
    if (matchRow.is_simulated) {
      // For the always-live demo match, swap sides and roll continuously into the next innings
      const nextInnings = innings + 1;
      const nextIsSecondInCycle = ((nextInnings - 1) % 2) + 1 === 2;
      nextState = {
        status: 'live',
        currentInnings: nextInnings,
        battingTeam: bowlingTeam,
        bowlingTeam: battingTeam,
        runs: 0,
        wickets: 0,
        legalBalls: 0,
        overs: '0.0',
        runRate: 0,
        target: nextIsSecondInCycle ? runsAfter + 1 : null,
        inningsSummary: boundedSummary,
        nextSeq: seq + 1,
      };
    } else if (!isSecondInningsOfCycle) {
      nextState = {
        ...nextState,
        status: 'innings_break',
        currentInnings: innings + 1,
        battingTeam: bowlingTeam,
        bowlingTeam: battingTeam,
        runs: 0,
        wickets: 0,
        legalBalls: 0,
        overs: '0.0',
        runRate: 0,
        target: runsAfter + 1,
      };
    } else {
      nextState = {
        ...nextState,
        status: 'completed',
      };
    }
  }

  return {
    ball: {
      matchId: matchRow.id,
      innings,
      seq,
      over: overNumber,
      ballInOver,
      batter: delivery.batter,
      bowler: delivery.bowler,
      batterRuns: delivery.batterRuns,
      extras: delivery.extras,
      extrasType: delivery.extrasType,
      totalRuns: delivery.totalRuns,
      isWicket: delivery.isWicket,
      wicket: delivery.wicket,
      deliveryType: delivery.deliveryType,
      isLegal: delivery.isLegal,
      score: scoreSnapshot,
    },
    nextState,
    meta: {
      lockedOver: isFirstDeliveryOfOver ? { innings, over: overNumber } : null,
      completedOver: overCompleted ? { innings, over: overNumber } : null,
      inningsEnded,
      matchCompleted: inningsEnded && isSecondInningsOfCycle,
      resultText,
    },
  };
}

