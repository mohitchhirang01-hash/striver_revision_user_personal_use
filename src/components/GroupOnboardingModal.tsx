import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import type { User } from '@supabase/supabase-js';
import type { GroupSummary } from '../types';
import { getUserDisplayName } from '../lib/cloud';
import {
  completeGroupOnboarding,
  copyToClipboard,
  createGroup,
  isGroupSchemaError,
  joinGroupByCode,
  readGroupErrorMessage,
} from '../lib/groups';

interface GroupOnboardingModalProps {
  open: boolean;
  currentUser: User | null;
  onComplete: () => void;
  onGroupsChanged: () => Promise<void> | void;
  onNotify: (message: string, isError?: boolean) => void;
}

type OnboardingStep = 'choice' | 'create' | 'join' | 'success';

function groupErrorText(error: unknown): string {
  const message = readGroupErrorMessage(error);
  if (isGroupSchemaError(error)) {
    return `${message} — re-run supabase/schema.sql to apply the groups schema.`;
  }
  return message;
}

export function GroupOnboardingModal({
  open,
  currentUser,
  onComplete,
  onGroupsChanged,
  onNotify,
}: GroupOnboardingModalProps) {
  const [step, setStep] = useState<OnboardingStep>('choice');
  const [groupName, setGroupName] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [activeGroup, setActiveGroup] = useState<GroupSummary | null>(null);

  useEffect(() => {
    if (!open) return;
    setStep('choice');
    setGroupName('');
    setJoinCode('');
    setBusy(false);
    setError('');
    setActiveGroup(null);
  }, [open]);

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const name = groupName.trim();
    if (name.length < 2) {
      setError('Group name must be at least 2 characters.');
      return;
    }
    if (name.length > 60) {
      setError('Group name must be 60 characters or fewer.');
      return;
    }

    setBusy(true);
    setError('');
    try {
      const group = await createGroup(name);
      await onGroupsChanged();
      setActiveGroup(group);
      setStep('success');
      onNotify(`Group created! Share code ${group.code}.`);
    } catch (createError) {
      setError(groupErrorText(createError));
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const code = joinCode.replace(/\D/g, '');
    if (!/^[0-9]{6}$/.test(code)) {
      setError('Enter the 6-digit group code.');
      return;
    }

    setBusy(true);
    setError('');
    try {
      const group = await joinGroupByCode(code);
      await onGroupsChanged();
      setActiveGroup(group);
      setStep('success');
      onNotify(`Joined ${group.name}.`);
    } catch (joinError) {
      setError(groupErrorText(joinError));
    } finally {
      setBusy(false);
    }
  };

  const handleSkip = async () => {
    if (busy || !currentUser) return;
    setBusy(true);
    setError('');
    try {
      await completeGroupOnboarding(currentUser.id);
      onComplete();
    } catch (skipError) {
      setError(groupErrorText(skipError));
      setBusy(false);
    }
  };

  const handleCopy = async () => {
    if (!activeGroup) return;
    const copied = await copyToClipboard(activeGroup.code);
    onNotify(
      copied ? 'Group code copied.' : 'Could not copy the code. Please copy it manually.',
      !copied,
    );
  };

  const displayName = getUserDisplayName(currentUser);

  return (
    <div
      id="group-onboarding-modal"
      className="solution-modal-overlay group-onboarding-overlay"
      hidden={!open}
    >
      <div
        className="solution-modal group-onboarding-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="group-onboarding-title"
        data-lenis-prevent=""
      >
        <div className="solution-modal-header">
          <div>
            <h2 id="group-onboarding-title">
              {step === 'choice' ? `Welcome, ${displayName || 'Player'}!` : 'Set up your groups'}
            </h2>
            <p className="solution-question-title">
              {step === 'choice'
                ? 'Create a group, join one with a 6-digit code, or continue without a group.'
                : step === 'success'
                  ? 'Your group is ready. Share its code so others can join.'
                  : step === 'create'
                    ? 'Give your group a name. A unique 6-digit code will be generated automatically.'
                    : 'Enter the 6-digit code shared by the group creator.'}
            </p>
          </div>
        </div>

        {step === 'choice' && (
          <>
            <div className="group-choice-grid">
              <button
                type="button"
                className="group-choice-card"
                id="onboarding-create-group"
                onClick={() => {
                  setError('');
                  setStep('create');
                }}
              >
                <span className="group-choice-icon" aria-hidden="true">
                  +
                </span>
                <strong>Create a group</strong>
                <small>Start your own group and get a 6-digit code to share.</small>
              </button>

              <button
                type="button"
                className="group-choice-card"
                id="onboarding-join-group"
                onClick={() => {
                  setError('');
                  setStep('join');
                }}
              >
                <span className="group-choice-icon" aria-hidden="true">
                  #
                </span>
                <strong>Join a group</strong>
                <small>Enter a 6-digit code and join your friends&apos; leaderboard.</small>
              </button>

              <button
                type="button"
                className="group-choice-card subtle"
                id="onboarding-skip-group"
                disabled={busy}
                onClick={() => void handleSkip()}
              >
                <span className="group-choice-icon" aria-hidden="true">
                  →
                </span>
                <strong>{busy ? 'Please wait…' : 'Continue without a group'}</strong>
                <small>
                  You can create or join groups anytime from the Groups button.
                </small>
              </button>
            </div>
            {error && (
              <p className="auth-message error" role="status" aria-live="polite">
                {error}
              </p>
            )}
          </>
        )}

        {step === 'create' && (
          <form className="group-form" onSubmit={handleCreate}>
            <label className="solution-label" htmlFor="group-create-name">
              Group name
            </label>
            <input
              id="group-create-name"
              className="auth-input"
              type="text"
              maxLength={60}
              placeholder="e.g. DSA Squad"
              value={groupName}
              onChange={(event) => setGroupName(event.target.value)}
              autoFocus
            />
            <p className="solution-hint">
              Names can be 2–60 characters. The 6-digit code is generated automatically.
            </p>
            <p className="auth-message error" role="status" aria-live="polite">
              {error}
            </p>
            <div className="solution-modal-footer">
              <button
                type="button"
                className="solution-action-btn"
                disabled={busy}
                onClick={() => {
                  setError('');
                  setStep('choice');
                }}
              >
                Back
              </button>
              <div className="solution-modal-actions">
                <button type="submit" className="solution-action-btn primary" disabled={busy}>
                  {busy ? 'Creating…' : 'Create group'}
                </button>
              </div>
            </div>
          </form>
        )}

        {step === 'join' && (
          <form className="group-form" onSubmit={handleJoin}>
            <label className="solution-label" htmlFor="group-join-code">
              6-digit group code
            </label>
            <input
              id="group-join-code"
              className="auth-input group-code-input"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              maxLength={6}
              placeholder="123456"
              value={joinCode}
              onChange={(event) => setJoinCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
              autoFocus
            />
            <p className="solution-hint">Ask a group member for the 6-digit code.</p>
            <p className="auth-message error" role="status" aria-live="polite">
              {error}
            </p>
            <div className="solution-modal-footer">
              <button
                type="button"
                className="solution-action-btn"
                disabled={busy}
                onClick={() => {
                  setError('');
                  setStep('choice');
                }}
              >
                Back
              </button>
              <div className="solution-modal-actions">
                <button type="submit" className="solution-action-btn primary" disabled={busy}>
                  {busy ? 'Joining…' : 'Join group'}
                </button>
              </div>
            </div>
          </form>
        )}

        {step === 'success' && activeGroup && (
          <div className="group-success">
            <div className="group-success-card">
              <span className="group-success-label">Group</span>
              <h3>{activeGroup.name}</h3>
              <div className="group-code-display">
                <span className="group-code-label">Share this code</span>
                <strong className="group-code-value">{activeGroup.code}</strong>
                <button
                  type="button"
                  className="solution-action-btn"
                  onClick={() => void handleCopy()}
                >
                  Copy code
                </button>
              </div>
            </div>
            <p className="solution-hint">
              You can join multiple groups later from the Groups button. The leaderboard can
              be viewed one group at a time.
            </p>
            <p className="auth-message error" role="status" aria-live="polite">
              {error}
            </p>
            <div className="solution-modal-footer">
              <button
                type="button"
                className="solution-action-btn"
                onClick={() => {
                  setActiveGroup(null);
                  setError('');
                  setStep('choice');
                }}
              >
                Add another group
              </button>
              <div className="solution-modal-actions">
                <button
                  type="button"
                  className="solution-action-btn primary"
                  onClick={onComplete}
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
