import { isAiProviderConfigured } from '../config/env.js';
import { generateCompletion } from './provider.js';

function pickVariant(seq, options) {
  return options[Math.abs(Number(seq) || 0) % options.length];
}

function extractNumbers(text) {
  return String(text || '').match(/\b\d+(?:\.\d+)?\b/g) || [];
}

function numbersGroundedInFacts(sentence, facts) {
  const allowed = new Set(extractNumbers(JSON.stringify(facts)));
  // Also allow standard cricket word-numbers/zero/ball digits appearing directly in the over label (e.g. "0.4" -> "0", "4")
  for (const part of String(facts.over || '').split('.')) {
    if (part) allowed.add(part);
  }
  const used = extractNumbers(sentence);
  return used.every((n) => allowed.has(n));
}

function extractFirstSentence(text) {
  const normalized = String(text || '')
    .replace(/\s+/g, ' ')
    .replace(/^["']|["']$/g, '')
    .trim();
  const parts = normalized.split(/(?<=[.!?])\s+/).filter(Boolean);
  if (parts.length === 0) return '';
  // Preserve short punchy callouts like "FOUR!" or "WICKET!" joined with the single sentence that follows
  if (parts.length > 1 && parts[0].length <= 16 && /^[A-Z0-9 !.'-]+$/.test(parts[0])) {
    return `${parts[0]} ${parts[1]}`.trim();
  }
  return parts[0].trim();
}

/**
 * Deterministic, strictly fact-grounded fallback commentary generator.
 * Uses only the persisted delivery fields and score snapshot.
 */
export function buildFallbackCommentary(ballEvent) {
  const batter = ballEvent.batter?.name || 'The batter';
  const bowler = ballEvent.bowler?.name || 'The bowler';
  const overLabel = `${Math.max(0, ballEvent.over - 1)}.${ballEvent.ballInOver}`;
  const score = ballEvent.score || {};
  const scoreTag = `${score.battingTeam?.abbr || ''} ${score.runs ?? 0}/${score.wickets ?? 0}`.trim();

  switch (ballEvent.deliveryType) {
    case 'dot':
      return pickVariant(ballEvent.seq, [
        `${overLabel} ${bowler} to ${batter}: No run, solid watchfulness at the crease. (${scoreTag})`,
        `${overLabel} ${bowler} keeps it tight to ${batter}, dot ball. (${scoreTag})`,
        `${overLabel} ${batter} defends cleanly off ${bowler}, no run added. (${scoreTag})`,
      ]);
    case 'single':
      return pickVariant(ballEvent.seq, [
        `${overLabel} ${batter} rotates strike off ${bowler} for a single. (${scoreTag})`,
        `${overLabel} ${bowler} to ${batter}: 1 run, calm tick over. (${scoreTag})`,
      ]);
    case 'two':
      return pickVariant(ballEvent.seq, [
        `${overLabel} ${batter} works ${bowler} into the gap for 2 runs. (${scoreTag})`,
        `${overLabel} Good running by ${batter}, collects a couple off ${bowler}. (${scoreTag})`,
      ]);
    case 'three':
      return `${overLabel} ${batter} picks up 3 runs off ${bowler}, keeps the board moving. (${scoreTag})`;
    case 'four':
      return pickVariant(ballEvent.seq, [
        `${overLabel} FOUR! ${batter} finds the boundary off ${bowler}. (${scoreTag})`,
        `${overLabel} ${batter} puts ${bowler} away for 4 runs! (${scoreTag})`,
      ]);
    case 'six':
      return pickVariant(ballEvent.seq, [
        `${overLabel} SIX! ${batter} clears the rope off ${bowler}. (${scoreTag})`,
        `${overLabel} Maximum! ${batter} launches ${bowler} for 6 runs. (${scoreTag})`,
      ]);
    case 'wicket': {
      const kind = ballEvent.wicket?.kind ? ballEvent.wicket.kind.replace('_', ' ') : 'out';
      return `${overLabel} WICKET! ${batter} is dismissed (${kind}) by ${bowler}. (${scoreTag})`;
    }
    case 'wide':
      return `${overLabel} Wide ball from ${bowler}, ${ballEvent.extras} extra run${ballEvent.extras === 1 ? '' : 's'} added. (${scoreTag})`;
    case 'no_ball':
      return `${overLabel} No-ball by ${bowler}! ${ballEvent.totalRuns} total run${ballEvent.totalRuns === 1 ? '' : 's'} added (${ballEvent.batterRuns} off the bat, ${ballEvent.extras} extra). (${scoreTag})`;
    case 'bye':
      return `${overLabel} ${ballEvent.extras} bye${ballEvent.extras === 1 ? '' : 's'} off ${bowler}'s delivery to ${batter}. (${scoreTag})`;
    case 'leg_bye':
      return `${overLabel} ${ballEvent.extras} leg bye${ballEvent.extras === 1 ? '' : 's'} taken off ${bowler} to ${batter}. (${scoreTag})`;
    default:
      return `${overLabel} ${bowler} to ${batter}: ${ballEvent.totalRuns} run(s). (${scoreTag})`;
  }
}

/**
 * Generate a single concise, grounded commentary line for a committed ball.
 * Never throws: degrades cleanly to deterministic fallback commentary when AI is unavailable.
 */
export async function generateBallCommentary(ballEvent, completionFn = generateCompletion) {
  if (!isAiProviderConfigured() && completionFn === generateCompletion) {
    return {
      text: buildFallbackCommentary(ballEvent),
      generationStatus: 'fallback',
      provider: 'fallback',
    };
  }

  const facts = {
    over: `${Math.max(0, ballEvent.over - 1)}.${ballEvent.ballInOver}`,
    batter: ballEvent.batter?.name,
    bowler: ballEvent.bowler?.name,
    deliveryType: ballEvent.deliveryType,
    batterRuns: ballEvent.batterRuns,
    extras: ballEvent.extras,
    extrasType: ballEvent.extrasType,
    totalRuns: ballEvent.totalRuns,
    isWicket: ballEvent.isWicket,
    wicketKind: ballEvent.wicket?.kind || null,
    isLegal: ballEvent.isLegal,
    teamScore: `${ballEvent.score?.battingTeam?.abbr || ''} ${ballEvent.score?.runs ?? 0}/${ballEvent.score?.wickets ?? 0}`.trim(),
    overs: ballEvent.score?.overs || '0.0',
  };

  try {
    const { text, provider } = await completionFn({
      systemPrompt: [
        'You are a concise cricket broadcast commentator.',
        'Write exactly ONE energetic, crisp commentary sentence (max 24 words) describing the delivery.',
        'STRICT RULE: Use ONLY the facts in the provided JSON. Do NOT invent shots, fielders, speeds, crowds, weather, or extra scores.',
        'Output plain text only without quotes.',
      ].join(' '),
      userPrompt: `Verified delivery facts: ${JSON.stringify(facts)}`,
      temperature: 0.4,
      maxTokens: 70,
    });

    const cleaned = extractFirstSentence(text);
    if (!cleaned || cleaned.length > 260) {
      throw new Error('Generated commentary failed length check');
    }
    if (!numbersGroundedInFacts(cleaned, facts)) {
      throw new Error('Generated commentary contained unverified numbers');
    }

    return {
      text: cleaned,
      generationStatus: 'ai',
      provider,
    };
  } catch (err) {
    console.warn(`[ai:commentary] Falling back for ball seq=${ballEvent.seq}: ${err.message}`);
    return {
      text: buildFallbackCommentary(ballEvent),
      generationStatus: 'fallback',
      provider: 'fallback',
    };
  }
}

