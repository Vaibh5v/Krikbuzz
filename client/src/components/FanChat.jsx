import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../services/api.js';
import { useAuth } from '../hooks/useAuth.js';
import { EmptyState } from './EmptyState.jsx';

function formatTime(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export function FanChat({ matchId, messages, onMessageAccepted }) {
  const { isAuthenticated } = useAuth();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages.length]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;

    setError(null);
    setSending(true);
    try {
      const clientMessageId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const res = await api.sendChat(matchId, { text: trimmed, clientMessageId });
      if (res.message && onMessageAccepted) {
        onMessageAccepted(res.message);
      }
      setText('');
    } catch (err) {
      setError(err.message || 'Unable to send message.');
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="card" aria-label="Live fan chat">
      <div className="card-header">
        <div>
          <h2 className="card-title">Fan Chat</h2>
          <p className="card-subtitle">AI moderated • Max 5 messages / 10 seconds</p>
        </div>
      </div>

      <div className="chat-messages scrollable" role="log" aria-live="polite">
        {messages.length === 0 ? (
          <EmptyState title="Quiet stands so far" description="Start the match banter!" />
        ) : (
          messages.map((msg) => (
            <div key={msg.id} className="chat-bubble">
              <div className="chat-bubble-header">
                <span className="chat-bubble-author">{msg.userName}</span>
                <span>{formatTime(msg.createdAt)}</span>
              </div>
              <p className="chat-bubble-text">{msg.text}</p>
            </div>
          ))
        )}
        <div ref={bottomRef} />
      </div>

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}

      {!isAuthenticated ? (
        <div className="alert alert-warning" style={{ marginBottom: 0 }}>
          <Link to="/login">Log in</Link> to join the live chat.
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="inline-form">
          <label htmlFor="chat-input" className="sr-only">
            Chat message
          </label>
          <input
            id="chat-input"
            type="text"
            className="input"
            placeholder="Say something about the match…"
            maxLength={500}
            value={text}
            onChange={(e) => setText(e.target.value)}
            disabled={sending}
          />
          <button type="submit" className="btn btn-primary btn-sm" disabled={sending || !text.trim()}>
            {sending ? '…' : 'Send'}
          </button>
        </form>
      )}
    </section>
  );
}

