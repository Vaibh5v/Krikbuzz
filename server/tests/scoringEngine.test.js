import { describe, it, expect } from 'vitest';
import {
  formatOvers,
  calculateRunRate,
  getCurrentOverNumber,
  classifyOverBucket,
  scorePredictionBucket,
  applyDelivery,
} from '../src/services/scoringEngine.js';

function baseMatchRow(overrides = {}) {
  return {
    id: 'test-match',
    overs_limit: 20,
    status: 'live',
    current_innings: 1,
    batting_team_name: 'Mumbai Mariners',
    batting_team_abbr: 'MM',
    bowling_team_name: 'London Monarchs',
    bowling_team_abbr: 'LM',
    runs: 0,
    wickets: 0,
    legal_balls: 0,
    overs_display: '0.0',
    run_rate: 0,
    target: null,
    innings_data: [],
    next_seq: 1,
    is_simulated: true,
    ...overrides,
  };
}

const batter = { id: 'b1', name: 'Aarav Sharma' };
const bowler = { id: 'w1', name: 'Liam Carter' };

describe('scoringEngine', () => {
  it('formats legal balls in cricket over notation', () => {
    expect(formatOvers(0)).toBe('0.0');
    expect(formatOvers(5)).toBe('0.5');
    expect(formatOvers(6)).toBe('1.0');
    expect(formatOvers(63)).toBe('10.3');
    expect(formatOvers(120)).toBe('20.0');
  });

  it('calculates run rate safely including zero legal balls', () => {
    expect(calculateRunRate(10, 0)).toBe(0);
    expect(calculateRunRate(6, 6)).toBe(6);
    expect(calculateRunRate(15, 9)).toBe(10);
    expect(calculateRunRate(25, 14)).toBe(10.71);
  });

  it('computes 1-indexed over number correctly', () => {
    expect(getCurrentOverNumber(0)).toBe(1);
    expect(getCurrentOverNumber(5)).toBe(1);
    expect(getCurrentOverNumber(6)).toBe(2);
    expect(getCurrentOverNumber(24)).toBe(5);
  });

  it('classifies over totals and scores prediction buckets', () => {
    expect(classifyOverBucket(0)).toBe('0-5');
    expect(classifyOverBucket(5)).toBe('0-5');
    expect(classifyOverBucket(6)).toBe('6-10');
    expect(classifyOverBucket(10)).toBe('6-10');
    expect(classifyOverBucket(11)).toBe('11+');
    expect(classifyOverBucket(24)).toBe('11+');

    expect(scorePredictionBucket('6-10', '6-10')).toBe(10);
    expect(scorePredictionBucket('0-5', '6-10')).toBe(3);
    expect(scorePredictionBucket('11+', '6-10')).toBe(3);
    expect(scorePredictionBucket('0-5', '11+')).toBe(0);
    expect(scorePredictionBucket('11+', '0-5')).toBe(0);
  });

  it('does not count wides or no-balls as legal deliveries', () => {
    const start = baseMatchRow({ runs: 10, legal_balls: 5, next_seq: 6 });

    const wide = applyDelivery(start, { deliveryType: 'wide', extras: 1, batter, bowler });
    expect(wide.ball.isLegal).toBe(false);
    expect(wide.ball.extras).toBe(1);
    expect(wide.ball.batterRuns).toBe(0);
    expect(wide.ball.totalRuns).toBe(1);
    expect(wide.ball.score.runs).toBe(11);
    expect(wide.ball.score.legalBalls).toBe(5);
    expect(wide.ball.score.overs).toBe('0.5');
    expect(wide.meta.completedOver).toBeNull();

    const noBall = applyDelivery(start, { deliveryType: 'no_ball', extras: 1, batterRuns: 4, batter, bowler });
    expect(noBall.ball.isLegal).toBe(false);
    expect(noBall.ball.batterRuns).toBe(4);
    expect(noBall.ball.extras).toBe(1);
    expect(noBall.ball.totalRuns).toBe(5);
    expect(noBall.ball.score.runs).toBe(15);
    expect(noBall.ball.score.legalBalls).toBe(5);
  });

  it('counts byes and leg-byes as legal deliveries without crediting batter runs', () => {
    const start = baseMatchRow({ runs: 8, legal_balls: 5, next_seq: 6 });
    const legBye = applyDelivery(start, { deliveryType: 'leg_bye', extras: 2, batter, bowler });
    expect(legBye.ball.isLegal).toBe(true);
    expect(legBye.ball.batterRuns).toBe(0);
    expect(legBye.ball.extras).toBe(2);
    expect(legBye.ball.score.runs).toBe(10);
    expect(legBye.ball.score.legalBalls).toBe(6);
    expect(legBye.ball.score.overs).toBe('1.0');
    expect(legBye.meta.completedOver).toEqual({ innings: 1, over: 1 });
  });

  it('transitions innings cleanly when all out or overs completed on simulated match', () => {
    const ninthWicket = baseMatchRow({ runs: 145, wickets: 9, legal_balls: 80, next_seq: 81 });
    const allOut = applyDelivery(ninthWicket, {
      deliveryType: 'wicket',
      wicket: { kind: 'bowled', creditedToBowler: true },
      batter,
      bowler,
    });
    expect(allOut.meta.inningsEnded).toBe(true);
    expect(allOut.nextState.currentInnings).toBe(2);
    expect(allOut.nextState.target).toBe(146);
    expect(allOut.nextState.battingTeam.abbr).toBe('LM');
    expect(allOut.nextState.bowlingTeam.abbr).toBe('MM');
    expect(allOut.nextState.runs).toBe(0);
    expect(allOut.nextState.wickets).toBe(0);
  });
});

