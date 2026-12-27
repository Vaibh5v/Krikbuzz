import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../services/api.js';
import { useAuth } from '../hooks/useAuth.js';

const SUGGESTED_QUESTIONS = [
  'Who is the top scorer?',
  'Who has the most wickets?',
  'How many extras have been bowled?',
  'What happened in the last over?',
];

function getSpeechRecognitionCtor() {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

function isSpeechSynthesisSupported() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function AskMatch({ matchId }) {
  const { isAuthenticated } = useAuth();
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [voiceHint, setVoiceHint] = useState(null);
  const recognitionRef = useRef(null);

  const voiceSupported = Boolean(getSpeechRecognitionCtor());
  const ttsSupported = isSpeechSynthesisSupported();

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      if (isSpeechSynthesisSupported()) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  const ask = async (q) => {
    const clean = q.trim();
    if (clean.length < 3) return;
    setQuestion(clean);
    setError(null);
    setVoiceHint(null);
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

  const handleVoiceToggle = () => {
    const SpeechRec = getSpeechRecognitionCtor();
    if (!SpeechRec) {
      setVoiceHint('Voice input is not supported in this browser.');
      return;
    }

    if (listening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      setListening(false);
      return;
    }

    setError(null);
    setVoiceHint('Listening… ask a question like "Who is the top scorer?"');
    const recognition = new SpeechRec();
    recognition.lang = 'en-IN';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognitionRef.current = recognition;

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim();
      setListening(false);
      setVoiceHint(null);
      if (transcript) {
        ask(transcript);
      }
    };

    recognition.onerror = (event) => {
      setListening(false);
      setVoiceHint(
        event?.error === 'not-allowed'
          ? 'Microphone permission denied. Allow mic access to use voice Q&A.'
          : 'Could not hear that clearly. Please try again.'
      );
    };

    recognition.onend = () => {
      setListening(false);
    };

    try {
      recognition.start();
      setListening(true);
    } catch {
      setListening(false);
      setVoiceHint('Unable to start microphone right now.');
    }
  };

  const handleReadAloud = () => {
    if (!ttsSupported || !result?.answer) return;
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(result.answer);
    utterance.lang = 'en-IN';
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utterance);
  };

  return (
    <section className="card" aria-label="Ask the Match AI assistant">
      <div className="card-header">
        <div>
          <h2 className="card-title">Ask the Match</h2>
          <p className="card-subtitle">
            Grounded in persisted match SQL data {voiceSupported ? '• Voice enabled' : ''}
          </p>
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
              placeholder={listening ? 'Listening…' : 'e.g. Who is the top scorer?'}
              maxLength={300}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              disabled={loading}
            />
            {voiceSupported && (
              <button
                type="button"
                className={`btn btn-secondary btn-sm mic-btn${listening ? ' listening' : ''}`}
                onClick={handleVoiceToggle}
                disabled={loading}
                aria-label={listening ? 'Stop voice input' : 'Ask using voice'}
                aria-pressed={listening}
                title={listening ? 'Stop listening' : 'Speak your question'}
              >
                {listening ? '⏹' : '🎤'}
              </button>
            )}
            <button
              type="submit"
              className="btn btn-primary btn-sm"
              disabled={loading || question.trim().length < 3}
            >
              {loading ? '…' : 'Ask'}
            </button>
          </form>

          {voiceHint && (
            <div className="voice-hint" role="status" aria-live="polite">
              {voiceHint}
            </div>
          )}

          {error && (
            <div className="alert alert-error" style={{ marginTop: '0.7rem', marginBottom: 0 }}>
              {error}
            </div>
          )}

          {result && (
            <div className="ask-answer" role="status" aria-live="polite">
              <div className="ask-answer-top">
                <div className="card-subtitle">Q: {result.question}</div>
                {ttsSupported && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm speak-btn"
                    onClick={handleReadAloud}
                    aria-label={speaking ? 'Stop reading answer' : 'Read answer aloud'}
                  >
                    {speaking ? '⏹ Stop' : '🔊 Listen'}
                  </button>
                )}
              </div>
              <div style={{ marginTop: '4px' }}>{result.answer}</div>
              <div
                style={{
                  marginTop: '6px',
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
