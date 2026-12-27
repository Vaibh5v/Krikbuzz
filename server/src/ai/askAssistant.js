import { isAiProviderConfigured } from '../config/env.js';
import { formatOvers } from '../services/scoringEngine.js';
import {
  getMatchSummaryStats,
  getTopBatters,
  getTopBowlers,
  getLastCompletedOrCurrentOver,
  getFallOfWickets,
  getBatterStatsByName,
  getBowlerStatsByName,
  getRecentDeliveriesSummary,
} from '../repositories/statsRepository.js';
import { generateCompletion } from './provider.js';

export const INSUFFICIENT_DATA_MESSAGE =
  "I don't have enough recorded match data to answer that yet.";

// Questions asking for information that does not exist in our persisted database schema
const UNSUPPORTED_TOPIC_PATTERNS = [
  /\b(weather|rain|humidity|wind|temperature|forecast)\b/i,
  /\b(umpire|referee|third umpire)\b/i,
  /\b(crowd|attendance|ticket|stadium capacity)\b/i,
  /\b(toss|coin flip|pitch report|dew)\b/i,
  /\b(injury|contract|salary|net worth|age|birthday|wife|height|career|world cup|ipl)\b/i,
  /\b(who will win|predict the winner|betting|odds)\b/i,
];

function extractNumericTokens(str) {
  return (String(str).match(/\b\d+(?:\.\d+)?\b/g) || []);
}

/**
 * Verify every numeric literal in an LLM-phrased reply appears in the grounded facts.
 * Prevents the model from hallucinating scores or statistics.
 */
export function numbersMatchFacts(answer, factsText) {
  const factNumbers = new Set(extractNumericTokens(factsText));
  const answerNumbers = extractNumericTokens(answer);
  for (const num of answerNumbers) {
    if (!factNumbers.has(num)) {
      return false;
    }
  }
  return true;
}

function classifyQuestionIntent(question) {
  const q = question.toLowerCase();
  if (UNSUPPORTED_TOPIC_PATTERNS.some((p) => p.test(q))) return 'unsupported';
  if (
    /\b(top|highest|best|leading|most runs).*(scor|bat|run)\b|\bwho.*(top scorer|leading run|scored the most|most runs)\b/.test(
      q
    )
  ) {
    return 'top_scorer';
  }
  if (
    /\b(top|best|leading|most).*(wicket|bowl)\b|\bwho.*(most wickets|best bowler|leading wicket|took the most)\b/.test(
      q
    )
  ) {
    return 'top_bowler';
  }
  if (/\b(last over|current over|previous over|recent over|this over)\b/.test(q)) {
    return 'recent_over';
  }
  if (/\b(fall of wicket|fow|who got out|dismissed|wickets fallen)\b/.test(q)) {
    return 'fall_of_wickets';
  }
  if (/\b(extra|wide|no.?ball|bye|leg.?bye)\b/.test(q)) {
    return 'extras';
  }
  if (/\b(four|six|boundar|maximum|dot ball)\b/.test(q)) {
    return 'boundaries';
  }
  if (/\b(recent|last ball|last few|latest deliver)\b/.test(q)) {
    return 'recent_balls';
  }
  if (/\b(score|total|run rate|crr|rrr|overs?|wicket|status|winning|target|match|batting|bowling|innings)\b/.test(q)) {
    return 'match_summary';
  }
  if (extractCandidateName(question)) {
    return 'player_or_summary';
  }
  return 'unsupported';
}

function extractCandidateName(question) {
  // Look for capitalized names or "how many runs did X score" / "stats for X"
  const match = question.match(
    /(?:did|has|about|for|of|by)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/
  );
  return match ? match[1].trim() : null;
}

/**
 * Grounded Ask the Match workflow:
 * 1. Validate question & reject out-of-scope topics.
 * 2. Run safe allowlisted SQL queries to gather verified facts.
 * 3. Build an exact deterministic answer.
 * 4. Optionally use the LLM strictly to polish phrasing, then verify every number matches facts.
 */
export async function answerMatchQuestion(match, question, completionFn = generateCompletion) {
  const cleanQuestion = String(question || '').trim();
  const intent = classifyQuestionIntent(cleanQuestion);

  if (intent === 'unsupported') {
    return {
      answer: `${INSUFFICIENT_DATA_MESSAGE} I can only answer questions about recorded scores, wickets, overs, extras, boundaries, batters, bowlers, and deliveries.`,
      grounded: true,
      intent,
      sources: [],
    };
  }

  const summary = await getMatchSummaryStats(match.id);
  const hasDeliveries = Number(summary?.total_deliveries || 0) > 0;

  if (!hasDeliveries) {
    return {
      answer: INSUFFICIENT_DATA_MESSAGE,
      grounded: true,
      intent,
      sources: ['matches'],
    };
  }

  let facts = {};
  let deterministicAnswer = '';
  let sources = ['matches', 'balls'];

  if (intent === 'top_scorer') {
    const batters = await getTopBatters(match.id, null, 3);
    if (batters.length === 0) {
      return { answer: INSUFFICIENT_DATA_MESSAGE, grounded: true, intent, sources };
    }
    const leader = batters[0];
    const runnersUp = batters
      .slice(1)
      .map((b) => `${b.batter_name} (${b.runs} off ${b.balls_faced})`)
      .join(', ');
    facts = { topBatters: batters };
    deterministicAnswer = `${leader.batter_name} is the top scorer with ${leader.runs} runs off ${leader.balls_faced} balls (${leader.fours} fours, ${leader.sixes} sixes, strike rate ${leader.strike_rate}).${
      runnersUp ? ` Next best: ${runnersUp}.` : ''
    }`;
  } else if (intent === 'top_bowler') {
    const bowlers = await getTopBowlers(match.id, null, 3);
    if (bowlers.length === 0) {
      return { answer: INSUFFICIENT_DATA_MESSAGE, grounded: true, intent, sources };
    }
    const leader = bowlers[0];
    facts = { topBowlers: bowlers };
    deterministicAnswer = `${leader.bowler_name} leads the bowling with ${leader.wickets} wicket${
      leader.wickets === 1 ? '' : 's'
    } for ${leader.runs_conceded} runs in ${formatOvers(leader.legal_balls)} overs (${leader.dots} dots).`;
  } else if (intent === 'recent_over') {
    const overs = await getLastCompletedOrCurrentOver(match.id, match.currentInnings);
    if (overs.length === 0) {
      return { answer: INSUFFICIENT_DATA_MESSAGE, grounded: true, intent, sources };
    }
    const latest = overs[0];
    facts = { latestOver: latest, previousOver: overs[1] || null };
    deterministicAnswer = `In over ${latest.over_number} (innings ${match.currentInnings}), ${latest.bowler_name} conceded ${latest.runs} runs and took ${latest.wickets} wicket${
      latest.wickets === 1 ? '' : 's'
    } (${latest.legal_balls} legal balls: ${latest.outcomes.join(', ')}).`;
  } else if (intent === 'fall_of_wickets') {
    const fow = await getFallOfWickets(match.id);
    if (fow.length === 0) {
      return {
        answer: 'No wickets have fallen in the recorded match deliveries so far.',
        grounded: true,
        intent,
        sources,
      };
    }
    const list = fow
      .slice(-5)
      .map((w) => `${w.batter_name} (${w.score_snapshot?.runs ?? 0}/${w.score_snapshot?.wickets ?? 0} in over ${Math.max(0, w.over_number - 1)}.${w.ball_in_over}, bowler ${w.bowler_name})`)
      .join('; ');
    facts = { totalWickets: fow.length, recentWickets: fow.slice(-5) };
    deterministicAnswer = `${fow.length} wicket${fow.length === 1 ? '' : 's'} recorded so far. Latest dismissals: ${list}.`;
  } else if (intent === 'extras') {
    facts = {
      totalExtras: summary.total_extras,
      wides: summary.wides,
      noBalls: summary.no_balls,
      byes: summary.byes,
      legByes: summary.leg_byes,
    };
    deterministicAnswer = `There have been ${summary.total_extras} extras recorded: ${summary.wides} wides, ${summary.no_balls} no-balls, ${summary.byes} byes, and ${summary.leg_byes} leg byes.`;
  } else if (intent === 'boundaries') {
    facts = { fours: summary.fours, sixes: summary.sixes, dots: summary.dots };
    deterministicAnswer = `Across ${summary.total_deliveries} recorded deliveries, batters have hit ${summary.fours} fours and ${summary.sixes} sixes, with ${summary.dots} dot balls.`;
  } else if (intent === 'recent_balls') {
    const recent = await getRecentDeliveriesSummary(match.id, 6);
    facts = { recentDeliveries: recent };
    deterministicAnswer = `Last ${recent.length} deliveries: ${recent
      .map((b) => `Over ${Math.max(0, b.over_number - 1)}.${b.ball_in_over}: ${b.delivery_type} (${b.total_runs} runs)`)
      .join(' | ')}.`;
  } else if (intent === 'player_or_summary') {
    const candidate = extractCandidateName(cleanQuestion);
    if (candidate) {
      const [batters, bowlers] = await Promise.all([
        getBatterStatsByName(match.id, candidate),
        getBowlerStatsByName(match.id, candidate),
      ]);
      if (batters.length === 0 && bowlers.length === 0) {
        return {
          answer: `${INSUFFICIENT_DATA_MESSAGE} No player matching "${candidate}" appears in the recorded deliveries for this match.`,
          grounded: true,
          intent: 'player_not_found',
          sources,
        };
      }
      const parts = [];
      if (batters[0]) {
        const b = batters[0];
        parts.push(`${b.batter_name} has scored ${b.runs} runs off ${b.balls_faced} balls (${b.fours} fours, ${b.sixes} sixes)`);
      }
      if (bowlers[0]) {
        const bo = bowlers[0];
        parts.push(`bowled ${formatOvers(bo.legal_balls)} overs taking ${bo.wickets} wicket${bo.wickets === 1 ? '' : 's'} for ${bo.runs_conceded} runs`);
      }
      facts = { batter: batters[0] || null, bowler: bowlers[0] || null };
      deterministicAnswer = `${parts.join(' and ')}.`;
    } else {
      facts = { match, summary };
      deterministicAnswer = `${match.battingTeam.name} (${match.battingTeam.abbr}) are ${match.runs}/${match.wickets} after ${match.overs} overs (run rate ${match.runRate}) in innings ${match.currentInnings}. Match status: ${match.status}.${
        match.target ? ` Target: ${match.target}.` : ''
      }`;
    }
  } else {
    const [topBatters, topBowlers] = await Promise.all([
      getTopBatters(match.id, null, 1),
      getTopBowlers(match.id, null, 1),
    ]);
    facts = {
      battingTeam: match.battingTeam.name,
      bowlingTeam: match.bowlingTeam.name,
      runs: match.runs,
      wickets: match.wickets,
      overs: match.overs,
      runRate: match.runRate,
      innings: match.currentInnings,
      status: match.status,
      target: match.target,
      totalDeliveries: summary.total_deliveries,
      fours: summary.fours,
      sixes: summary.sixes,
      totalExtras: summary.total_extras,
      topBatter: topBatters[0] || null,
      topBowler: topBowlers[0] || null,
    };
    deterministicAnswer = `${match.battingTeam.name} (${match.battingTeam.abbr}) are ${match.runs}/${match.wickets} in ${match.overs} overs against ${match.bowlingTeam.name} (${match.bowlingTeam.abbr}) — run rate ${match.runRate}, status: ${match.status}.${
      match.target ? ` Target: ${match.target}.` : ''
    }${topBatters[0] ? ` Top scorer: ${topBatters[0].batter_name} (${topBatters[0].runs}).` : ''}${
      topBowlers[0] ? ` Leading bowler: ${topBowlers[0].bowler_name} (${topBowlers[0].wickets} wkts).` : ''
    }`;
  }

  // Optional LLM phrasing layer with strict numeric fact verification
  const aiEnabled = isAiProviderConfigured() || completionFn !== generateCompletion;
  if (!aiEnabled) {
    return {
      answer: deterministicAnswer,
      grounded: true,
      intent,
      sources,
      provider: 'sql_verified',
    };
  }

  try {
    const factsJson = JSON.stringify(facts);
    const { text, provider } = await completionFn({
      systemPrompt: [
        'You are a grounded cricket match statistics assistant.',
        'Answer the user question concisely (1-2 sentences) using ONLY the verified facts JSON.',
        'NEVER calculate new numbers, invent events, or add facts not in the JSON.',
        'If the question cannot be answered from the facts JSON, reply exactly:',
        INSUFFICIENT_DATA_MESSAGE,
      ].join(' '),
      userPrompt: `Question: ${cleanQuestion}\nVerified facts JSON: ${factsJson}\nVerified base answer: ${deterministicAnswer}`,
      temperature: 0.1,
      maxTokens: 120,
    });

    const cleaned = text.replace(/\s+/g, ' ').trim();
    const verificationCorpus = `${factsJson} ${deterministicAnswer}`;
    if (!cleaned || !numbersMatchFacts(cleaned, verificationCorpus)) {
      return {
        answer: deterministicAnswer,
        grounded: true,
        intent,
        sources,
        provider: 'sql_verified_fallback',
      };
    }

    return {
      answer: cleaned,
      grounded: true,
      intent,
      sources,
      provider,
    };
  } catch (err) {
    console.warn(`[ai:ask] Falling back to SQL-verified answer: ${err.message}`);
    return {
      answer: deterministicAnswer,
      grounded: true,
      intent,
      sources,
      provider: 'sql_verified_fallback',
    };
  }
}

