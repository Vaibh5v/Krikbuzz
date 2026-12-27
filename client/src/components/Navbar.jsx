import { useEffect, useState } from 'react';
import { NavLink, Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth.js';
import { api } from '../services/api.js';

export function Navbar() {
  const { user, isAuthenticated, isAdmin, logout } = useAuth();
  const navigate = useNavigate();
  const [tickerMatches, setTickerMatches] = useState([]);

  useEffect(() => {
    let cancelled = false;
    api
      .listMatches()
      .then((res) => {
        if (!cancelled && Array.isArray(res.matches)) {
          setTickerMatches(res.matches);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  return (
    <header className="cb-header-wrap">
      <div className="navbar">
        <div className="navbar-inner">
          <div className="navbar-left">
            <Link to="/" className="brand" aria-label="Krikbuzz Live home">
              <span className="brand-wordmark">krikbuzz</span>
              <span className="brand-live-tag">LIVE</span>
            </Link>

            <nav className="nav-primary" aria-label="Primary navigation">
              <NavLink to="/" end className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
                Live Scores
              </NavLink>
              {isAdmin && (
                <NavLink to="/admin" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
                  Admin
                </NavLink>
              )}
            </nav>
          </div>

          <div className="nav-account">
            {isAuthenticated ? (
              <>
                <span className="user-pill" aria-label={`Signed in as ${user.name}`}>
                  <span className="user-pill-name">{user.name}</span>
                  <span className="role-badge">{user.role}</span>
                </span>
                <button type="button" className="nav-btn-outline" onClick={handleLogout}>
                  Log out
                </button>
              </>
            ) : (
              <>
                <NavLink to="/login" className="nav-link nav-account-link">
                  Log in
                </NavLink>
                <Link to="/signup" className="nav-btn-white">
                  Sign up
                </Link>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Classic Cricbuzz dark-grey MATCHES quick-ticker bar */}
      <div className="cb-ticker-bar" aria-label="Quick match switcher">
        <div className="cb-ticker-inner">
          <span className="cb-ticker-label">MATCHES</span>
          <div className="cb-ticker-items scrollable">
            {tickerMatches.length === 0 ? (
              <Link to="/" className="cb-ticker-item">
                MM vs LM <span className="cb-ticker-dot">•</span> Live
              </Link>
            ) : (
              tickerMatches.map((m) => (
                <Link key={m.id} to={`/?match=${encodeURIComponent(m.id)}`} className="cb-ticker-item">
                  <strong>
                    {m.battingTeam.abbr} vs {m.bowlingTeam.abbr}
                  </strong>{' '}
                  -{' '}
                  <span className={m.status === 'live' ? 'cb-ticker-live' : 'cb-ticker-muted'}>
                    {m.status === 'live' ? 'Live' : m.status === 'completed' ? 'Result' : 'Preview'}
                  </span>
                </Link>
              ))
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
