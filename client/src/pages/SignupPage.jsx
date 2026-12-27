import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { SignupForm } from '../components/SignupForm.jsx';
import { useAuth } from '../hooks/useAuth.js';

export function SignupPage() {
  const { signup } = useAuth();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const handleSubmit = async (payload) => {
    setLoading(true);
    setError(null);
    try {
      await signup(payload);
      navigate('/');
    } catch (err) {
      setError(err.message || 'Unable to create account.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-wrapper">
      <SignupForm onSubmit={handleSubmit} loading={loading} error={error} />
    </div>
  );
}

