import { query } from '../config/db.js';

export function formatChatMessage(row) {
  return {
    type: 'chat',
    id: String(row.id),
    matchId: row.match_id,
    userId: row.user_id,
    userName: row.user_name,
    text: row.text,
    moderationStatus: row.moderation_status,
    createdAt: row.created_at,
  };
}

export async function insertChatMessage({
  matchId,
  userId,
  userName,
  text,
  moderationStatus = 'approved',
  clientMessageId = null,
}) {
  if (clientMessageId) {
    const existing = await query(
      `SELECT *
       FROM chat_messages
       WHERE match_id = $1 AND user_id = $2 AND client_message_id = $3
       LIMIT 1`,
      [matchId, userId, clientMessageId]
    );
    if (existing.rows[0]) {
      return { message: formatChatMessage(existing.rows[0]), duplicate: true };
    }
  }

  const res = await query(
    `INSERT INTO chat_messages (match_id, user_id, user_name, text, moderation_status, client_message_id)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (match_id, user_id, client_message_id)
       WHERE client_message_id IS NOT NULL
     DO NOTHING
     RETURNING *`,
    [matchId, userId, userName, text.trim(), moderationStatus, clientMessageId]
  );

  if (!res.rows[0] && clientMessageId) {
    const existing = await query(
      `SELECT *
       FROM chat_messages
       WHERE match_id = $1 AND user_id = $2 AND client_message_id = $3
       LIMIT 1`,
      [matchId, userId, clientMessageId]
    );
    return { message: existing.rows[0] ? formatChatMessage(existing.rows[0]) : null, duplicate: true };
  }

  return { message: formatChatMessage(res.rows[0]), duplicate: false };
}

export async function getRecentChatMessages(matchId, limit = 50) {
  const res = await query(
    `SELECT * FROM (
       SELECT *
       FROM chat_messages
       WHERE match_id = $1 AND moderation_status = 'approved'
       ORDER BY created_at DESC, id DESC
       LIMIT $2
     ) recent
     ORDER BY recent.created_at ASC, recent.id ASC`,
    [matchId, limit]
  );
  return res.rows.map(formatChatMessage);
}

