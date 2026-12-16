import { useEffect, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import type { LeaderboardRow, LeaderboardType } from '../types';
import { getCpProblemTotal, getDsaTopicTotal } from '../lib/roadmap';
import { supabaseClient } from '../lib/supabase';

interface LeaderboardModalProps {
  open: boolean;
  initialBoard: LeaderboardType;
  currentUser: User | null;
  onClose: () => void;
  onOpenProfile: (userId: string, displayName: string, expectedTotal: number) => void;
}

type LeaderboardStatus = 'idle' | 'loading' | 'error' | 'empty' | 'ready';

interface LeaderboardErrorState {
  message: string;
  setup?: 'config' | 'schema';
}

function readErrorMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error) {
    return String((error as { message?: unknown }).message);
  }
  return String(error);
}

export function LeaderboardModal({
  open,
  initialBoard,
  currentUser,
  onClose,
  onOpenProfile,
}: LeaderboardModalProps) {
  const [activeBoard, setActiveBoard] = useState<LeaderboardType>('dsa');
  const [subtitle, setSubtitle] = useState(
    'Members only · Rankings update live from Supabase.',
  );
  const [status, setStatus] = useState<LeaderboardStatus>('idle');
  const [rows, setRows] = useState<LeaderboardRow[]>([]);
  const [emptyMessage, setEmptyMessage] = useState('');
  const [errorState, setErrorState] = useState<LeaderboardErrorState | null>(null);
  const requestIdRef = useRef(0);

  const loadLeaderboard = async (board: LeaderboardType = 'dsa') => {
    const isMembers = board === 'members';
    const type: LeaderboardType = isMembers ? 'members' : board === 'cp' ? 'cp' : 'dsa';
    const isDsa = type === 'dsa';
    const isCp = type === 'cp';

    const total = isDsa ? getDsaTopicTotal() : isCp ? getCpProblemTotal() : 0;
    const metric = isDsa ? 'a2z_solved' : 'cf_solved';
    const boardName = isDsa ? 'DSA' : isCp ? 'CP' : 'member';
    const unit = isDsa ? 'topics' : 'problems';

    setActiveBoard(type);
    setSubtitle(
      isMembers
        ? 'Members only · Everyone who has signed up. Select a member to see their progress and solutions.'
        : `Members only · Ranked by ${isDsa ? 'A2Z topics' : 'Codeforces problems'} completed (of ${total}).`,
    );

    if (!supabaseClient) {
      setErrorState({
        message: 'Supabase is not configured. Add supabase-config.js to enable member profiles.',
        setup: 'config',
      });
      setStatus('error');
      return;
    }

    setStatus('loading');
    setErrorState(null);
    setRows([]);

    const requestId = ++requestIdRef.current;
    let data: LeaderboardRow[] | null = null;
    let error: unknown = null;

    try {
      const base = supabaseClient
        .from('leaderboard')
        .select('id, display_name, a2z_solved, cf_solved, total_solved');
      const ordered = isMembers
        ? base.order('total_solved', { ascending: false })
        : base.gt(metric, 0).order(metric, { ascending: false });
      const result = await ordered
        .order('display_name', { ascending: true })
        .limit(isMembers ? 200 : 100);
      data = (result.data as LeaderboardRow[] | null) ?? null;
      error = result.error;
    } catch (requestError) {
      error = requestError;
    }

    if (requestId !== requestIdRef.current) return;

    if (error) {
      const message = readErrorMessage(error);
      setErrorState({
        message,
        setup: /leaderboard|PGRST205|does not exist|schema cache/i.test(message)
          ? 'schema'
          : undefined,
      });
      setStatus('error');
      return;
    }

    if (!data || data.length === 0) {
      setEmptyMessage(
        isMembers
          ? 'No members yet. Be the first to sign up!'
          : `No ${unit} have been completed on the ${boardName} sheet yet. Be the first to join this leaderboard!`,
      );
      setRows([]);
      setStatus('empty');
      return;
    }

    setRows(data);
    setStatus('ready');
  };

  useEffect(() => {
    if (!open) return;
    void loadLeaderboard(initialBoard);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialBoard]);

  const isMembers = activeBoard === 'members';
  const isDsa = activeBoard === 'dsa';
  const boardName = isDsa ? 'DSA' : 'CP';
  const total = isDsa ? getDsaTopicTotal() : getCpProblemTotal();
  const metric = isDsa ? 'a2z_solved' : 'cf_solved';

  const loadingText =
    activeBoard === 'members'
      ? 'Loading members…'
      : `Loading the ${boardName} leaderboard…`;

  return (
    <div
      id="leaderboard-modal"
      className="solution-modal-overlay"
      hidden={!open}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="solution-modal leaderboard-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="leaderboard-title"
        data-lenis-prevent=""
      >
        <div className="solution-modal-header">
          <div>
            <h2 id="leaderboard-title">Leaderboard</h2>
            <p id="leaderboard-subtitle" className="solution-question-title">
              {subtitle}
            </p>
          </div>
          <button
            type="button"
            className="solution-modal-close"
            id="leaderboard-close"
            aria-label="Close leaderboard"
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <div className="leaderboard-tabs" role="tablist" aria-label="Leaderboard type">
          <button
            type="button"
            className={`leaderboard-tab${activeBoard === 'dsa' ? ' active' : ''}`}
            role="tab"
            aria-selected={activeBoard === 'dsa'}
            data-leaderboard="dsa"
            onClick={() => {
              if (open) void loadLeaderboard('dsa');
            }}
          >
            DSA<small>A2Z sheet</small>
          </button>
          <button
            type="button"
            className={`leaderboard-tab${activeBoard === 'cp' ? ' active' : ''}`}
            role="tab"
            aria-selected={activeBoard === 'cp'}
            data-leaderboard="cp"
            onClick={() => {
              if (open) void loadLeaderboard('cp');
            }}
          >
            CP<small>Codeforces</small>
          </button>
          <button
            type="button"
            className={`leaderboard-tab${activeBoard === 'members' ? ' active' : ''}`}
            role="tab"
            aria-selected={activeBoard === 'members'}
            data-leaderboard="members"
            onClick={() => {
              if (open) void loadLeaderboard('members');
            }}
          >
            Members<small>All users</small>
          </button>
        </div>

        <div id="leaderboard-content">
          {(status === 'idle' || status === 'loading') && (
            <p className="leaderboard-status">{status === 'idle' ? 'Loading…' : loadingText}</p>
          )}

          {status === 'error' && errorState && (
            <p className="leaderboard-status error">
              {errorState.setup === 'config' ? (
                <>
                  Supabase is not configured. Add <code>supabase-config.js</code> to enable member
                  profiles.
                </>
              ) : (
                <>
                  Could not load the leaderboard: {errorState.message}
                  {errorState.setup === 'schema' && (
                    <>
                      <br />
                      <small>
                        If this is a fresh project, run <code>supabase/schema.sql</code> in the
                        Supabase SQL editor.
                      </small>
                    </>
                  )}
                </>
              )}
            </p>
          )}

          {status === 'empty' && <p className="leaderboard-status">{emptyMessage}</p>}

          {status === 'ready' && (
            <>
              <div className="table-container">
                <table className="leaderboard-table">
                  <thead>
                    <tr>
                      {isMembers ? (
                        <>
                          <th>#</th>
                          <th>User</th>
                          <th>DSA</th>
                          <th>CP</th>
                          <th>Total</th>
                        </>
                      ) : (
                        <>
                          <th>Rank</th>
                          <th>User</th>
                          <th>{isDsa ? 'Topics' : 'Problems'}</th>
                          <th>Progress</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row, index) => {
                      const rank = index + 1;
                      const isMe = Boolean(currentUser && row.id === currentUser.id);
                      const displayName = row.display_name || 'Player';
                      const totalSolved = Number(row.total_solved) || 0;

                      const nameCell = (
                        <td className="lb-user">
                          <button
                            type="button"
                            className="lb-user-btn"
                            data-user-id={row.id}
                            data-user-name={displayName}
                            title={`View ${displayName}'s progress and solutions`}
                          >
                            {displayName}
                          </button>
                          {isMe && <span className="lb-you">you</span>}
                        </td>
                      );

                      if (isMembers) {
                        return (
                          <tr
                            key={`${row.id}-${index}`}
                            className={`leaderboard-row${isMe ? ' leaderboard-me' : ''}`}
                            data-user-id={row.id}
                            data-user-name={displayName}
                            data-total-solved={totalSolved}
                            onClick={() => onOpenProfile(row.id, displayName, totalSolved)}
                          >
                            <td className="lb-rank">{rank}</td>
                            {nameCell}
                            <td>{Number(row.a2z_solved) || 0}</td>
                            <td>{Number(row.cf_solved) || 0}</td>
                            <td>
                              <strong>{totalSolved}</strong>
                            </td>
                          </tr>
                        );
                      }

                      const medal =
                        rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : String(rank);
                      const solved = Number(row[metric]) || 0;
                      const percentage =
                        total > 0 ? Math.min(100, (solved / total) * 100) : 0;
                      const displayPercentage =
                        percentage > 0 && percentage < 10
                          ? percentage.toFixed(1)
                          : String(Math.round(percentage));

                      return (
                        <tr
                          key={`${row.id}-${index}`}
                          className={`leaderboard-row${isMe ? ' leaderboard-me' : ''}`}
                          data-user-id={row.id}
                          data-user-name={displayName}
                          data-total-solved={totalSolved}
                          onClick={() => onOpenProfile(row.id, displayName, totalSolved)}
                        >
                          <td className="lb-rank">{medal}</td>
                          {nameCell}
                          <td className="lb-solved">{solved}</td>
                          <td className="lb-progress">
                            <div
                              className="lb-bar"
                              role="progressbar"
                              aria-label={`${displayName} ${boardName} progress`}
                              aria-valuemin={0}
                              aria-valuemax={total}
                              aria-valuenow={Math.min(solved, total)}
                            >
                              <span style={{ width: `${percentage.toFixed(1)}%` }} />
                            </div>
                            <small>
                              {solved} / {total} · {displayPercentage}%
                            </small>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="solution-hint">
                {isMembers
                  ? `Showing ${rows.length} member${rows.length === 1 ? '' : 's'}. Select anyone to view their topic-wise progress and shared solutions.`
                  : `Showing the top ${rows.length} member${rows.length === 1 ? '' : 's'} on the ${boardName} leaderboard. Select a member to view their progress and solutions.`}
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
