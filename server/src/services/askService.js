import { answerMatchQuestion } from '../ai/askAssistant.js';
import { getMatchOrThrow } from './matchService.js';

export async function askTheMatch(matchId, question) {
  const match = await getMatchOrThrow(matchId);
  return answerMatchQuestion(match, question);
}

