'use client';

import { useState, useEffect } from 'react';
import { User, Lock, Loader2, Eye, EyeOff, AlertCircle } from 'lucide-react';
import { verifyUserCredentials } from '@/app/DataBase/Service/database_service';
import { restoreSessionUser } from '@/app/Components/Auth/sessionClient';
import './Login.css';
import { LOGOS } from '@/app/Components/Company/Company';

interface LoginProps {
  onLogin: (user: any) => void;
}

export default function Login({ onLogin }: LoginProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [opening, setOpening] = useState(false); // signed in: the page fades out

  useEffect(() => {
    autoLoginIfSaved();
  }, []);

  const autoLoginIfSaved = async () => {
    // Restores the login from the session cookie (no password kept in the browser)
    const user = await restoreSessionUser();
    if (user) onLogin(user);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const trimmedUsername = username.trim();
    if (!trimmedUsername) {
      setError('Please enter your account name');
      return;
    }

    setLoading(true);
    try {
      const result = await verifyUserCredentials(trimmedUsername, password);
      if (result.success && result.user) {
        localStorage.removeItem('userPassword');
        setOpening(true);
        setTimeout(() => onLogin(result.user), 650);
      } else {
        setError(result.error || 'Invalid credentials');
      }
    } catch {
      setError('Connection error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={`lg-scene${opening ? ' is-open' : ''}`} dir="ltr">
      <main className="lg-page">
        {/* the company letterhead header: Swiftline on black, Al Marai on the orange cut */}
        <header className="lg-paper">
          <img className="lg-swift" src={LOGOS.swiftlineLight} alt="Swiftline FMCG, Brand Builders" />
          <img className="lg-marai" src={LOGOS.alMaraiWhite} alt="Al Marai Al Arabia Trading, Dubai" />
        </header>

        <form className="lg-form" onSubmit={handleSubmit}>
          <header className="lg-head">
            <h1>Sign in to BHS</h1>
          </header>

          <label className="lg-field">
            <span>Account</span>
            <div className="lg-box">
              <User aria-hidden />
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                placeholder="Your account name"
                autoFocus
              />
            </div>
          </label>

          <label className="lg-field">
            <span>Password</span>
            <div className="lg-box">
              <Lock aria-hidden />
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                placeholder="Your password"
              />
              <button type="button" onClick={() => setShowPassword(v => !v)} aria-label={showPassword ? 'Hide password' : 'Show password'}>
                {showPassword ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
              </button>
            </div>
          </label>

          {error && (
            <p className="lg-error" role="alert">
              <AlertCircle aria-hidden />
              {error}
            </p>
          )}

          <button type="submit" disabled={loading || opening} className="lg-submit">
            {loading || opening ? <Loader2 className="animate-spin" aria-label="Signing in" /> : 'Sign in'}
          </button>
        </form>
        <div className="lg-foot" aria-hidden />
      </main>
    </div>
  );
}
