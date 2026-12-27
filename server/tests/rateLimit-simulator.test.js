import { describe, it, expect, beforeEach } from 'vitest';
import { checkSlidingWindowLimit, resetMemoryRateLimits } from '../src/middleware/rateLimit.js';
import { generateSyntheticDelivery } from '../src/simulator/deliveryGenerator.js';

describe('chat sliding window rate limiter', () => {
  beforeEach(() => {
    resetMemoryRateLimits();
  });

  it('allows up to 5 messages in 10 seconds and blocks the 6th', async () => {
    for (let i = 1; i <= 5; i += 1) {
      const res = await checkSlidingWindowLimit('chat:user-1', 5, 10_000);
      expect(res.allowed).toBe(true);
    }
    const blocked = await checkSlidingWindowLimit('chat:user-1', 5, 10_000);
    expect(blocked.allowed).toBe(false);

    // Different user has independent quota
    const otherUser = await checkSlidingWindowLimit('chat:user-2', 5, 10_000);
    expect(otherUser.allowed).toBe(true);
  });
});

describe('synthetic delivery generator', () => {
  it('generates valid delivery shapes with realistic roster players', () => {
    const match = {
      battingTeam: { name: 'Mumbai Mariners', abbr: 'MM' },
      bowlingTeam: { name: 'London Monarchs', abbr: 'LM' },
      wickets: 2,
      legalBalls: 14,
      nextSeq: 15,
    };

    for (let i = 0; i < 40; i += 1) {
      const d = generateSyntheticDelivery(match);
      expect(d.batter?.name).toBeTruthy();
      expect(d.bowler?.name).toBeTruthy();
      expect([
        'dot',
        'single',
        'two',
        'three',
        'four',
        'six',
        'wicket',
        'wide',
        'no_ball',
        'bye',
        'leg_bye',
      ]).toContain(d.deliveryType);
    }
  });
});

