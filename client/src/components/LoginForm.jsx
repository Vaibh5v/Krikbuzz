import { useState } from 'react';
import { Link } from 'react-router-dom';

export function LoginForm({ onSubmit, loading, error }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [localError, setLocalError] = useState(null);

  const handleSubmit = (e) => {
    e.preventDefault();
    setLocalError(null);
    if (!email.trim() || !password) {
      setLocalError('Please enter both your email and password.');
      return;
    }
    onSubmit({ email: email.trim(), password });
  };

  return (
    <form className="card" onSubmit={handleSubmit} noValidate>
      <h1 className="card-title" style={{ fontSize: '1.35rem', marginBottom: '0.35rem' }}>
        Welcome back
      </h1>
      <p className="card-subtitle" style={{ marginBottom: '1.15rem' }}>
        Log in to predict overs, chat live, and ask the match AI.
      </p>

      {(localError || error) && (
        <div className="alert alert-error" role="alert">
          {localError || error}
        </div>
      )}

      <div className="form-field">
        <label htmlFor="login-email" className="form-label">
          Email address
        </label>
        <input
          id="login-email"
          type="email"
          className="input"
          autoComplete="email"
          placeholder="fan@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          disabled={loading}
          required
        />
      </div>

      <div className="form-field">
        <label htmlFor="login-password" className="form-label">
          Password
        </label>
        <input
          id="login-password"
          type="password"
          className="input"
          autoComplete="current-password"
          placeholder="••••••••"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          disabled={loading}
          required
        />
      </div>

      <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={loading}>
        {loading ? 'Signing in…' : 'Log in'}
      </button>

      <p className="card-subtitle" style={{ marginTop: '1rem', textAlign: 'center' }}>
        New to Krikbuzz Live? <Link to="/signup">Create a fan account</Link>
      </p>
    </form>
  );
}

