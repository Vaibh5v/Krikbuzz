import { AppError } from '../middleware/errorHandler.js';
import { moderateChatMessage } from '../ai/moderationService.js';
import { getRecentChatMessages, insertChatMessage } from '../repositories/chatRepository.js';
import { getMatchOrThrow } from './matchService.js';

export async function postChatMessage({ matchId, user, text, clientMessageId = null }) {
  await getMatchOrThrow(matchId);

  // Moderate strictly BEFORE persistence or broadcast.
  const moderation = await moderateChatMessage(text);

  if (moderation.status === 'blocked') {
    throw new AppError(
      422,
      moderation.reason || 'Message blocked by moderation policy.',
      'moderation_blocked'
    );
  }

  if (moderation.status === 'unavailable') {
    // Fail safely: do not silently publish unmoderated messages.
    throw new AppError(
      503,
      moderation.reason || 'Chat moderation service is temporarily unavailable.',
      'moderation_unavailable'
    );
  }

  const { message, duplicate } = await insertChatMessage({
    matchId,
    userId: user.id,
    userName: user.name,
    text,
    moderationStatus: 'approved',
    clientMessageId,
  });

  return { message, duplicate, moderationSource: moderation.source };
}

export async function fetchChatHistory(matchId, limit = 50) {
  await getMatchOrThrow(matchId);
  return getRecentChatMessages(matchId, limit);
}

