import { useState } from 'react';
import { Link } from 'react-router-dom';

export function SignupForm({ onSubmit, loading, error }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [localError, setLocalError] = useState(null);

  const handleSubmit = (e) => {
    e.preventDefault();
    setLocalError(null);
    if (!name.trim()) {
      setLocalError('Please enter your name.');
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      setLocalError('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setLocalError('Password must be at least 6 characters.');
      return;
    }
    onSubmit({ name: name.trim(), email: email.trim(), password });
  };

  return (
    <form className="card" onSubmit={handleSubmit} noValidate>
      <h1 className="card-title" style={{ fontSize: '1.35rem', marginBottom: '0.35rem' }}>
        Join Krikbuzz Live
      </h1>
      <p className="card-subtitle" style={{ marginBottom: '1.15rem' }}>
        Create a free fan account to play live predictions and join chat.
      </p>

      {(localError || error) && (
        <div className="alert alert-error" role="alert">
          {localError || error}
        </div>
      )}

      <div className="form-field">
        <label htmlFor="signup-name" className="form-label">
          Display name
        </label>
        <input
          id="signup-name"
          type="text"
          className="input"
          autoComplete="name"
          placeholder="Virat Fan"
          value={name}
          onChange={(e) => setName(e.target.value)}
          disabled={loading}
          required
        />
      </div>

      <div className="form-field">
        <label htmlFor="signup-email" className="form-label">
          Email address
        </label>
        <input
          id="signup-email"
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
        <label htmlFor="signup-password" className="form-label">
          Password
        </label>
        <input
          id="signup-password"
          type="password"
          className="input"
          autoComplete="new-password"
          placeholder="Minimum 6 characters"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          disabled={loading}
          required
        />
      </div>

      <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={loading}>
        {loading ? 'Creating account…' : 'Create account'}
      </button>

      <p className="card-subtitle" style={{ marginTop: '1rem', textAlign: 'center' }}>
        Already have an account? <Link to="/login">Log in</Link>
      </p>
    </form>
  );
}

