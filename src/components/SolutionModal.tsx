import { useEffect, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import type { SolutionMap } from '../types';
import { hasSavedSolution } from '../lib/roadmap';
import { supabaseClient } from '../lib/supabase';

interface SolutionModalProps {
  open: boolean;
  topicId: string | null;
  questionTitle: string;
  currentUser: User | null;
  solutions: SolutionMap;
  solutionsRef: { current: SolutionMap };
  commitSolutions: (next: SolutionMap, forceState?: boolean) => boolean;
  onClose: () => void;
}

const REMARK_CHIPS = ['Understood', 'Needs revision', 'Doubt', 'Important', 'Revise again'];

export function SolutionModal({
  open,
  topicId,
  questionTitle,
  currentUser,
  solutions,
  solutionsRef,
  commitSolutions,
  onClose,
}: SolutionModalProps) {
  const [solutionText, setSolutionText] = useState('');
  const [remarksText, setRemarksText] = useState('');
  const [status, setStatus] = useState('');
  const [statusError, setStatusError] = useState(false);

  const snapshotRef = useRef('');
  const statusTimerRef = useRef<number | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const remarksRef = useRef<HTMLTextAreaElement | null>(null);

  const setSolutionStatus = (message: string, isError = false) => {
    setStatus(message);
    setStatusError(isError);
    if (statusTimerRef.current) {
      window.clearTimeout(statusTimerRef.current);
      statusTimerRef.current = null;
    }
    if (message) {
      statusTimerRef.current = window.setTimeout(() => {
        setStatus('');
        setStatusError(false);
        statusTimerRef.current = null;
      }, 3000);
    }
  };

  // Load the stored solution whenever the dialog opens for a topic.
  useEffect(() => {
    if (!open || !topicId) {
      if (statusTimerRef.current) {
        window.clearTimeout(statusTimerRef.current);
        statusTimerRef.current = null;
      }
      setStatus('');
      setStatusError(false);
      return undefined;
    }

    const stored = solutionsRef.current[topicId] || {};
    const nextSolution = stored.solution || '';
    const nextRemarks = stored.remarks || '';
    setSolutionText(nextSolution);
    setRemarksText(nextRemarks);
    snapshotRef.current = JSON.stringify({ solution: nextSolution, remarks: nextRemarks });
    if (statusTimerRef.current) {
      window.clearTimeout(statusTimerRef.current);
      statusTimerRef.current = null;
    }
    setStatus('');
    setStatusError(false);

    const timer = window.setTimeout(() => {
      textareaRef.current?.focus();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [open, topicId, solutionsRef]);

  useEffect(
    () => () => {
      if (statusTimerRef.current) {
        window.clearTimeout(statusTimerRef.current);
        statusTimerRef.current = null;
      }
    },
    [],
  );

  const hasStoredSolution = topicId ? hasSavedSolution(solutions[topicId]) : false;

  const closeModal = (force = false) => {
    if (!open) return;
    const snapshot = JSON.stringify({ solution: solutionText, remarks: remarksText });
    if (!force && snapshot !== snapshotRef.current) {
      if (!window.confirm('You have unsaved changes. Close without saving?')) return;
    }
    onClose();
  };

  const saveActiveSolution = async () => {
    if (!topicId) return;

    const id = topicId;
    const solution = solutionText;
    const remarks = remarksText;
    const hasContent = Boolean(solution.trim() || remarks.trim());
    const nextSolutions: SolutionMap = { ...solutionsRef.current };
    const timestamp = new Date().toISOString();

    if (hasContent) {
      nextSolutions[id] = { solution, remarks, updatedAt: timestamp };
    } else {
      delete nextSolutions[id];
    }

    const localSaved = commitSolutions(nextSolutions);
    let cloudError: unknown = null;

    if (currentUser && supabaseClient) {
      try {
        const result = hasContent
          ? await supabaseClient.from('user_solutions').upsert(
              {
                user_id: currentUser.id,
                topic_id: id,
                solution,
                remarks,
                updated_at: timestamp,
              },
              { onConflict: 'user_id,topic_id' },
            )
          : await supabaseClient
              .from('user_solutions')
              .delete()
              .eq('user_id', currentUser.id)
              .eq('topic_id', id);
        cloudError = result.error;
      } catch (requestError) {
        cloudError = requestError;
      }
    }

    if (cloudError && localSaved && currentUser) {
      console.error('Could not sync solution to Supabase', cloudError);
      setSolutionStatus('Saved in this browser, but cloud sync failed. Please try again.', true);
    } else if (cloudError && !localSaved) {
      console.error('Could not save solution anywhere', cloudError);
      setSolutionStatus('Could not save. Cloud sync failed and browser storage may be full.', true);
      return;
    } else if (!localSaved && !currentUser) {
      setSolutionStatus('Could not save. Your browser storage may be full.', true);
      return;
    }

    if (!localSaved && currentUser && !cloudError) {
      commitSolutions(nextSolutions, true);
    }

    snapshotRef.current = JSON.stringify({ solution, remarks });

    if (cloudError) return;
    if (currentUser) {
      setSolutionStatus(
        hasContent ? 'Saved to your account ✓' : 'Empty solution removed from your account',
      );
    } else {
      setSolutionStatus(hasContent ? 'Saved in local storage ✓' : 'Empty solution removed');
    }
  };

  const deleteActiveSolution = async () => {
    if (!topicId) return;

    const id = topicId;
    const nextSolutions: SolutionMap = { ...solutionsRef.current };

    if (!nextSolutions[id] && !currentUser) {
      setSolutionText('');
      setRemarksText('');
      snapshotRef.current = JSON.stringify({ solution: '', remarks: '' });
      setSolutionStatus('Nothing is saved for this question yet.');
      return;
    }

    if (!window.confirm('Delete the saved solution and remarks for this question?')) return;

    delete nextSolutions[id];
    const localSaved = commitSolutions(nextSolutions);
    let cloudError: unknown = null;

    if (currentUser && supabaseClient) {
      try {
        const result = await supabaseClient
          .from('user_solutions')
          .delete()
          .eq('user_id', currentUser.id)
          .eq('topic_id', id);
        cloudError = result.error;
      } catch (requestError) {
        cloudError = requestError;
      }
    }

    if (cloudError && localSaved && currentUser) {
      console.error('Could not delete solution from Supabase', cloudError);
      setSolutionStatus('Deleted in this browser, but cloud sync failed. Please try again.', true);
    } else if (cloudError && !localSaved) {
      console.error('Could not delete solution anywhere', cloudError);
      setSolutionStatus(
        'Could not delete. Cloud sync failed and browser storage may be unavailable.',
        true,
      );
      return;
    } else if (!localSaved && !currentUser) {
      setSolutionStatus('Could not delete. Your browser storage may be unavailable.', true);
      return;
    }

    if (!localSaved && currentUser && !cloudError) {
      commitSolutions(nextSolutions, true);
    }

    setSolutionText('');
    setRemarksText('');
    snapshotRef.current = JSON.stringify({ solution: '', remarks: '' });

    if (cloudError) return;
    setSolutionStatus(currentUser ? 'Deleted from your account' : 'Deleted from local storage');
  };

  // Keyboard shortcuts while the solution dialog is open.
  useEffect(() => {
    if (!open) return undefined;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeModal();
      } else if (
        (event.ctrlKey || event.metaKey) &&
        (event.key === 'Enter' || event.key.toLowerCase() === 's')
      ) {
        event.preventDefault();
        void saveActiveSolution();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
    // Re-bind with fresh input values so shortcuts always save the current text.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, topicId, solutionText, remarksText, currentUser]);

  const addRemark = (phrase: string) => {
    const current = remarksText.trim();
    if (!current.includes(phrase)) {
      setRemarksText(current ? `${current}\n${phrase}` : phrase);
    }
    remarksRef.current?.focus();
  };

  return (
    <div
      id="solution-modal"
      className="solution-modal-overlay"
      hidden={!open}
      onClick={(event) => {
        if (event.target === event.currentTarget) closeModal();
      }}
    >
      <div
        className="solution-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="solution-modal-title"
        data-lenis-prevent=""
      >
        <div className="solution-modal-header">
          <div>
            <h2 id="solution-modal-title">Solution &amp; Remarks</h2>
            <p id="solution-modal-question" className="solution-question-title">
              {questionTitle}
            </p>
          </div>
          <button
            type="button"
            className="solution-modal-close"
            id="solution-modal-close"
            aria-label="Close solution dialog"
            onClick={() => closeModal()}
          >
            ×
          </button>
        </div>

        <label className="solution-label" htmlFor="solution-text">
          Your solution
        </label>
        <textarea
          ref={textareaRef}
          id="solution-text"
          className="solution-textarea"
          placeholder="Write your approach, code, or notes here..."
          spellCheck={false}
          value={solutionText}
          onChange={(event) => setSolutionText(event.target.value)}
        />

        <label className="solution-label" htmlFor="solution-remarks">
          Remarks <span className="optional">(optional)</span>
        </label>
        <div className="remark-chips" id="remark-chips">
          {REMARK_CHIPS.map((phrase) => (
            <button
              key={phrase}
              type="button"
              className="remark-chip"
              data-remark={phrase}
              onClick={() => addRemark(phrase)}
            >
              {phrase}
            </button>
          ))}
        </div>
        <textarea
          ref={remarksRef}
          id="solution-remarks"
          className="solution-textarea"
          rows={3}
          placeholder="Add a remark or pick a quick option above..."
          value={remarksText}
          onChange={(event) => setRemarksText(event.target.value)}
        />

        <p className="solution-hint" id="solution-hint">
          {currentUser
            ? 'Saved to your account and cached in this browser. Press Ctrl/Cmd + Enter to save, Esc to close.'
            : "Saved only in this browser's local storage. Sign in to sync across devices. Press Ctrl/Cmd + Enter to save, Esc to close."}
        </p>

        <div className="solution-modal-footer">
          <span
            className={`solution-save-status${statusError ? ' error' : ''}`}
            id="solution-save-status"
            role="status"
            aria-live="polite"
          >
            {status}
          </span>
          <div className="solution-modal-actions">
            <button
              type="button"
              className="solution-action-btn danger"
              id="solution-delete"
              hidden={!hasStoredSolution}
              onClick={() => void deleteActiveSolution()}
            >
              Delete
            </button>
            <button
              type="button"
              className="solution-action-btn"
              id="solution-cancel"
              onClick={() => closeModal()}
            >
              Close
            </button>
            <button
              type="button"
              className="solution-action-btn primary"
              id="solution-save"
              onClick={() => void saveActiveSolution()}
            >
              Save
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
