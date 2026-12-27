import { isAiProviderConfigured } from '../config/env.js';
import { generateCompletion } from './provider.js';

function extractNumbers(text) {
  return String(text || '').match(/\b\d+(?:\.\d+)?\b/g) || [];
}

function areNumbersGrounded(texts, facts) {
  const allowed = new Set(extractNumbers(JSON.stringify(facts)));
  // Include individual over parts (e.g., "17.4" -> "17", "4")
  if (facts.overs) {
    for (const part of String(facts.overs).split('.')) {
      if (part) allowed.add(part);
    }
  }
  return texts.every((t) => extractNumbers(t).every((n) => allowed.has(n)));
}

/**
 * Deterministic, strictly fact-grounded fallback innings summary with exactly 3 highlights.
 */
export function buildFallbackInningsSummary(facts) {
  const headline = `${facts.battingAbbr} finished on ${facts.runs}/${facts.wickets} in ${facts.overs} overs (RR ${facts.runRate}).`;

  const h1 = facts.topBatter
    ? `Top scorer: ${facts.topBatter.name} scored ${facts.topBatter.runs} runs off ${facts.topBatter.balls} balls (${facts.topBatter.fours} fours, ${facts.topBatter.sixes} sixes).`
    : `${facts.battingTeam} posted ${facts.runs} runs with ${facts.fours} fours and ${facts.sixes} sixes.`;

  const h2 = facts.topBowler
    ? `Bowling leader: ${facts.topBowler.name} took ${facts.topBowler.wickets} wicket${facts.topBowler.wickets === 1 ? '' : 's'} for ${facts.topBowler.runs} runs in ${facts.topBowler.overs} overs.`
    : `${facts.bowlingTeam} conceded ${facts.extras} extras and forced ${facts.dots} dot balls.`;

  const h3 = facts.biggestOver
    ? `Biggest over: Over ${facts.biggestOver.over} yielded ${facts.biggestOver.runs} runs off ${facts.biggestOver.bowler}.`
    : `Boundary count: ${facts.fours} fours and ${facts.sixes} sixes across ${facts.overs} overs.`;

  return {
    headline,
    highlights: [h1, h2, h3],
    generationStatus: 'fallback',
    provider: 'fallback',
  };
}

function parseSummaryJson(raw) {
  const match = String(raw || '').match(/\{[\s\S]*\}/);
  if (!match) throw new Error('Innings summary model did not return valid JSON');
  const parsed = JSON.parse(match[0]);
  if (typeof parsed.headline !== 'string' || !parsed.headline.trim()) {
    throw new Error('Innings summary missing headline');
  }
  if (!Array.isArray(parsed.highlights) || parsed.highlights.length !== 3) {
    throw new Error('Innings summary must contain exactly 3 highlights');
  }
  const highlights = parsed.highlights.map((h) => String(h || '').replace(/\s+/g, ' ').trim());
  if (highlights.some((h) => !h || h.length > 220)) {
    throw new Error('Invalid highlight length');
  }
  return {
    headline: parsed.headline.replace(/\s+/g, ' ').trim(),
    highlights,
  };
}

/**
 * Generate a grounded AI innings summary (headline + exactly 3 highlights).
 * Never throws and never invents statistics — validates every numeric token against SQL facts.
 */
export async function generateInningsSummary(facts, completionFn = generateCompletion) {
  if (!isAiProviderConfigured() && completionFn === generateCompletion) {
    return buildFallbackInningsSummary(facts);
  }

  try {
    const { text, provider } = await completionFn({
      systemPrompt: [
        'You are a concise cricket analyst summarizing a completed innings.',
        'Return ONLY valid JSON: {"headline": string, "highlights": [string, string, string]}.',
        'Provide EXACTLY 3 crisp highlight bullets (each under 24 words).',
        'STRICT RULE: Use ONLY facts and numbers present in the verified JSON. Do NOT invent shots, fielders, speeds, weather, or extra statistics.',
      ].join(' '),
      userPrompt: `Verified innings stats JSON: ${JSON.stringify(facts)}`,
      temperature: 0.3,
      maxTokens: 220,
    });

    const parsed = parseSummaryJson(text);
    if (!areNumbersGrounded([parsed.headline, ...parsed.highlights], facts)) {
      throw new Error('Innings summary contained unverified numbers');
    }

    return {
      headline: parsed.headline,
      highlights: parsed.highlights,
      generationStatus: 'ai',
      provider,
    };
  } catch (err) {
    console.warn(`[ai:summary] Falling back for innings ${facts.innings}: ${err.message}`);
    return buildFallbackInningsSummary(facts);
  }
}
