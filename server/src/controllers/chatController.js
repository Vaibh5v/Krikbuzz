import { fetchChatHistory, postChatMessage } from '../services/chatService.js';
import { broadcastToMatch } from '../websocket/socketServer.js';

export async function getChatController(req, res, next) {
  try {
    const messages = await fetchChatHistory(req.params.id, 50);
    return res.status(200).json({ messages });
  } catch (err) {
    return next(err);
  }
}

export async function postChatController(req, res, next) {
  try {
    const { text, clientMessageId } = req.validatedBody;
    const { message, duplicate } = await postChatMessage({
      matchId: req.params.id,
      user: req.user,
      text,
      clientMessageId: clientMessageId || null,
    });

    // Only broadcast newly accepted messages (avoid re-broadcasting duplicate retries)
    if (message && !duplicate) {
      broadcastToMatch(req.params.id, 'chat', message);
    }

    return res.status(duplicate ? 200 : 201).json({ message });
  } catch (err) {
    return next(err);
  }
}

