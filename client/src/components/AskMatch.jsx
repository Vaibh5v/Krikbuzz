import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../services/api.js';
import { useAuth } from '../hooks/useAuth.js';

const SUGGESTED_QUESTIONS = [
  'Who is the top scorer?',
  'Who has the most wickets?',
  'How many extras have been bowled?',
  'What happened in the last over?',
];

export function AskMatch({ matchId }) {
  const { isAuthenticated } = useAuth();
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  const ask = async (q) => {
    const clean = q.trim();
    if (clean.length < 3) return;
    setQuestion(clean);
    setError(null);
    setLoading(true);
    try {
      const res = await api.askMatch(matchId, clean);
      setResult({ question: clean, ...res });
    } catch (err) {
      setError(err.message || 'Unable to answer your question right now.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    ask(question);
  };

  return (
    <section className="card" aria-label="Ask the Match AI assistant">
      <div className="card-header">
        <div>
          <h2 className="card-title">Ask the Match</h2>
          <p className="card-subtitle">Answers strictly grounded in persisted match SQL data</p>
        </div>
      </div>

      {!isAuthenticated ? (
        <div className="alert alert-warning" style={{ marginBottom: 0 }}>
          <Link to="/login">Log in</Link> to ask grounded statistics questions about this match.
        </div>
      ) : (
        <>
          <div className="quick-prompts">
            {SUGGESTED_QUESTIONS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                className="prompt-chip"
                onClick={() => ask(prompt)}
                disabled={loading}
              >
                {prompt}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="inline-form">
            <label htmlFor="ask-input" className="sr-only">
              Ask a question about the match
            </label>
            <input
              id="ask-input"
              type="text"
              className="input"
              placeholder="e.g. Who is the top scorer?"
              maxLength={300}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              disabled={loading}
            />
            <button
              type="submit"
              className="btn btn-primary btn-sm"
              disabled={loading || question.trim().length < 3}
            >
              {loading ? '…' : 'Ask'}
            </button>
          </form>

          {error && (
            <div className="alert alert-error" style={{ marginTop: '0.7rem', marginBottom: 0 }}>
              {error}
            </div>
          )}

          {result && (
            <div className="ask-answer" role="status" aria-live="polite">
              <div className="card-subtitle" style={{ marginBottom: '0.3rem' }}>
                Q: {result.question}
              </div>
              <div>{result.answer}</div>
              <div
                style={{
                  marginTop: '0.45rem',
                  fontSize: '0.7rem',
                  color: 'var(--text-muted)',
                }}
              >
                Verified sources: {(result.sources || []).join(', ') || 'none'}
                {result.provider ? ` • ${result.provider}` : ''}
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}

