import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { User } from '@supabase/supabase-js';
import type { AuthView } from '../types';
import { authErrorMessage } from '../lib/cloud';
import { supabaseClient } from '../lib/supabase';

interface AuthModalProps {
  open: boolean;
  view: AuthView;
  busy: boolean;
  onViewChange: (view: AuthView) => void;
  onBusyChange: (busy: boolean) => void;
  onClose: () => void;
  onFinishAuth: (user: User, successMessage: string) => Promise<void>;
}

export function AuthModal({
  open,
  view,
  busy,
  onViewChange,
  onBusyChange,
  onClose,
  onFinishAuth,
}: AuthModalProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [message, setMessage] = useState('');
  const [messageIsError, setMessageIsError] = useState(false);
  const emailRef = useRef<HTMLInputElement | null>(null);

  const isSignup = view === 'signup';

  useEffect(() => {
    if (open) {
      setMessage('');
      setMessageIsError(false);
      const timer = window.setTimeout(() => {
        emailRef.current?.focus();
      }, 0);
      return () => window.clearTimeout(timer);
    }

    setEmail('');
    setPassword('');
    setDisplayName('');
    setMessage('');
    setMessageIsError(false);
    return undefined;
  }, [open]);

  const setAuthMessage = (nextMessage: string, isError = false) => {
    setMessage(nextMessage);
    setMessageIsError(isError);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || !supabaseClient) return;

    const trimmedEmail = email.trim();
    const trimmedName = displayName.trim();

    if (view === 'signup') {
      if (trimmedName.length < 2) {
        setAuthMessage('Please enter a display name of at least 2 characters.', true);
        return;
      }
      if (trimmedName.length > 40) {
        setAuthMessage('Display name must be 40 characters or fewer.', true);
        return;
      }
    }
    if (password.length < 6) {
      setAuthMessage('Password must be at least 6 characters.', true);
      return;
    }

    onBusyChange(true);
    setAuthMessage('');

    try {
      if (view === 'signup') {
        const { data, error } = await supabaseClient.auth.signUp({
          email: trimmedEmail,
          password,
          options: { data: { display_name: trimmedName } },
        });
        if (error) throw error;
        if (!data.session) {
          onBusyChange(false);
          setAuthMessage(
            'Account created. Check your email to confirm your address, then sign in.',
          );
          return;
        }
        if (data.user) {
          await onFinishAuth(data.user, 'Account created.');
        }
      } else {
        const { data, error } = await supabaseClient.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });
        if (error) throw error;
        await onFinishAuth(data.user, 'Signed in.');
      }
    } catch (error) {
      setAuthMessage(authErrorMessage(error), true);
      onBusyChange(false);
    }
  };

  return (
    <div
      id="auth-modal"
      className="solution-modal-overlay"
      hidden={!open}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="solution-modal auth-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-modal-title"
      >
        <div className="solution-modal-header">
          <div>
            <h2 id="auth-modal-title">{isSignup ? 'Create your account' : 'Welcome back'}</h2>
            <p id="auth-modal-subtitle" className="solution-question-title">
              {isSignup
                ? 'Track progress, save solution notes, and appear on the leaderboard.'
                : 'Sign in to sync your progress and solution notes.'}
            </p>
          </div>
          <button
            type="button"
            className="solution-modal-close"
            id="auth-modal-close"
            aria-label="Close sign-in dialog"
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <div className="auth-tabs" role="tablist" aria-label="Authentication mode">
          <button
            type="button"
            className={`auth-tab${view === 'signin' ? ' active' : ''}`}
            role="tab"
            aria-selected={view === 'signin'}
            data-auth-view="signin"
            onClick={() => {
              if (!busy) onViewChange('signin');
            }}
          >
            Sign in
          </button>
          <button
            type="button"
            className={`auth-tab${view === 'signup' ? ' active' : ''}`}
            role="tab"
            aria-selected={view === 'signup'}
            data-auth-view="signup"
            onClick={() => {
              if (!busy) onViewChange('signup');
            }}
          >
            Create account
          </button>
        </div>

        <form id="auth-form" onSubmit={handleSubmit}>
          <div id="auth-name-field" hidden={!isSignup}>
            <label className="solution-label" htmlFor="auth-name">
              Display name
            </label>
            <input
              id="auth-name"
              className="auth-input"
              type="text"
              autoComplete="nickname"
              maxLength={40}
              placeholder="Shown on the leaderboard"
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              required={isSignup}
            />
          </div>
          <label className="solution-label" htmlFor="auth-email">
            Email
          </label>
          <input
            ref={emailRef}
            id="auth-email"
            className="auth-input"
            type="email"
            autoComplete="email"
            required
            placeholder="you@example.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <label className="solution-label" htmlFor="auth-password">
            Password
          </label>
          <input
            id="auth-password"
            className="auth-input"
            type="password"
            autoComplete={isSignup ? 'new-password' : 'current-password'}
            required
            minLength={6}
            placeholder="At least 6 characters"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <p className="solution-hint" id="auth-hint">
            {isSignup
              ? 'Use at least 6 characters. Your display name is shown on the leaderboard.'
              : 'Your progress is stored in Supabase and cached in this browser.'}
          </p>
          <p
            className={`auth-message${messageIsError ? ' error' : ''}`}
            id="auth-message"
            role="status"
            aria-live="polite"
          >
            {message}
          </p>
          <div className="solution-modal-footer">
            <span></span>
            <div className="solution-modal-actions">
              <button
                type="button"
                className="solution-action-btn"
                id="auth-cancel"
                onClick={onClose}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="solution-action-btn primary"
                id="auth-submit"
                disabled={busy}
              >
                {busy ? 'Please wait…' : isSignup ? 'Create account' : 'Sign in'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
