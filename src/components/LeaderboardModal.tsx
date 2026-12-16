import { useEffect, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import type {
  GroupModalTab,
  GroupSummary,
  LeaderboardRow,
  LeaderboardType,
} from '../types';
import { getCpProblemTotal, getDsaTopicTotal } from '../lib/roadmap';
import { supabaseClient } from '../lib/supabase';
import {
  fetchGroupLeaderboard,
  isGroupSchemaError,
  readGroupErrorMessage,
} from '../lib/groups';

interface LeaderboardModalProps {
  open: boolean;
  initialBoard: LeaderboardType;
  currentUser: User | null;
  groups: GroupSummary[];
  groupsLoaded: boolean;
  groupsError: string | null;
  onClose: () => void;
  onOpenProfile: (userId: string, displayName: string, expectedTotal: number) => void;
  onOpenGroups: (tab?: GroupModalTab) => void;
}

type LeaderboardStatus =
  | 'idle'
  | 'loading'
  | 'loading-groups'
  | 'error'
  | 'empty'
  | 'no-group'
  | 'ready';

interface LeaderboardErrorState {
  message: string;
  setup?: 'config' | 'schema';
}

const SKELETON_ROW_COUNT = 7;
const SKELETON_NAME_WIDTHS = ['58%', '44%', '66%', '36%', '52%', '48%', '62%'];
const SKELETON_CAPTION_WIDTHS = ['5.6rem', '4.4rem', '3.4rem', '6rem', '3rem', '4.8rem', '5.2rem'];

function LeaderboardSkeleton({
  members,
  dsa,
  label,
}: {
  members: boolean;
  dsa: boolean;
  label: string;
}) {
  const rows = Array.from({ length: SKELETON_ROW_COUNT }, (_, index) => index);

  return (
    <div className="leaderboard-skeleton" role="status" aria-live="polite">
      <span className="skeleton-sr">{label}</span>
      <div className="table-container leaderboard-skeleton-table-wrap" aria-hidden="true">
        <table className="leaderboard-table leaderboard-skeleton-table">
          <thead>
            <tr>
              {members ? (
                <>
                  <th className="lb-rank">#</th>
                  <th className="lb-user">User</th>
                  <th className="lb-stat">DSA</th>
                  <th className="lb-stat">CP</th>
                  <th className="lb-total">Total</th>
                </>
              ) : (
                <>
                  <th className="lb-rank">Rank</th>
                  <th className="lb-user">User</th>
                  <th className="lb-solved">{dsa ? 'Topics' : 'Problems'}</th>
                  <th className="lb-progress">Progress</th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr className="leaderboard-skeleton-row" key={row}>
                <td className="lb-rank">
                  <span className="skeleton lb-skeleton-rank" />
                </td>
                <td className="lb-user">
                  <span className="lb-skeleton-user">
                    <span
                      className="skeleton lb-skeleton-name"
                      style={{ width: SKELETON_NAME_WIDTHS[row] }}
                    />
                    {row === 0 && <span className="skeleton lb-skeleton-badge" />}
                  </span>
                </td>
                {members ? (
                  <>
                    <td className="lb-stat">
                      <span className="skeleton lb-skeleton-stat" />
                    </td>
                    <td className="lb-stat">
                      <span className="skeleton lb-skeleton-stat" />
                    </td>
                    <td className="lb-total">
                      <span className="skeleton lb-skeleton-stat" />
                    </td>
                  </>
                ) : (
                  <>
                    <td className="lb-solved">
                      <span className="skeleton lb-skeleton-solved" />
                    </td>
                    <td className="lb-progress">
                      <span className="skeleton lb-skeleton-bar" />
                      <span
                        className="skeleton lb-skeleton-caption"
                        style={{ width: SKELETON_CAPTION_WIDTHS[row] }}
                      />
                    </td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function LeaderboardModal({
  open,
  initialBoard,
  currentUser,
  groups,
  groupsLoaded,
  groupsError,
  onClose,
  onOpenProfile,
  onOpenGroups,
}: LeaderboardModalProps) {
  const [activeBoard, setActiveBoard] = useState<LeaderboardType>('dsa');
  const [selectedGroupId, setSelectedGroupId] = useState('');
  const [groupMenuOpen, setGroupMenuOpen] = useState(false);
  const groupMenuRef = useRef<HTMLDivElement | null>(null);
  const [subtitle, setSubtitle] = useState(
    'Leaderboards are shared with the members of your group.',
  );
  const [status, setStatus] = useState<LeaderboardStatus>('idle');
  const [rows, setRows] = useState<LeaderboardRow[]>([]);
  const [emptyMessage, setEmptyMessage] = useState('');
  const [errorState, setErrorState] = useState<LeaderboardErrorState | null>(null);
  const requestIdRef = useRef(0);

  // Close the group dropdown when the modal closes or the pointer clicks away.
  useEffect(() => {
    if (!open) {
      setGroupMenuOpen(false);
      return undefined;
    }
    if (!groupMenuOpen) return undefined;

    const handlePointerDown = (event: MouseEvent) => {
      if (groupMenuRef.current && !groupMenuRef.current.contains(event.target as Node)) {
        setGroupMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [open, groupMenuOpen]);

  // Open on the board matching the active sheet.
  useEffect(() => {
    if (!open) return;
    setActiveBoard(initialBoard === 'members' ? 'members' : initialBoard === 'cp' ? 'cp' : 'dsa');
    setErrorState(null);
  }, [open, initialBoard]);

  // Keep a valid group selected as groups are joined, left, or loaded.
  useEffect(() => {
    if (!open) return;
    if (groups.length === 0) {
      setSelectedGroupId('');
      return;
    }
    setSelectedGroupId((previous) =>
      previous && groups.some((group) => group.id === previous) ? previous : groups[0].id,
    );
  }, [open, groups]);

  useEffect(() => {
    if (open) return undefined;
    requestIdRef.current += 1;
    return undefined;
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;

    const requestId = ++requestIdRef.current;

    if (!currentUser) {
      setRows([]);
      setStatus('no-group');
      setSubtitle('Sign in and join a group to see its leaderboard.');
      return undefined;
    }

    if (!supabaseClient) {
      setErrorState({
        message: 'Supabase is not configured. Add supabase-config.js to enable group leaderboards.',
        setup: 'config',
      });
      setSubtitle('Leaderboard unavailable.');
      setStatus('error');
      return undefined;
    }

    if (!groupsLoaded) {
      setRows([]);
      setSubtitle('Loading your groups…');
      setStatus('loading-groups');
      return undefined;
    }

    if (groupsError) {
      setErrorState({
        message: groupsError,
        setup: isGroupSchemaError(groupsError) ? 'schema' : undefined,
      });
      setSubtitle('Could not load your groups.');
      setStatus('error');
      return undefined;
    }

    if (groups.length === 0) {
      setRows([]);
      setErrorState(null);
      setSubtitle('Join or create a group to unlock its leaderboard.');
      setStatus('no-group');
      return undefined;
    }

    const group = groups.find((item) => item.id === selectedGroupId);
    if (!group) return undefined;

    const isMembers = activeBoard === 'members';
    const isDsa = activeBoard === 'dsa';
    const isCp = activeBoard === 'cp';
    const metric = isDsa ? 'a2z_solved' : 'cf_solved';
    const total = isDsa ? getDsaTopicTotal() : isCp ? getCpProblemTotal() : 0;
    const boardName = isDsa ? 'DSA' : 'CP';
    const unit = isDsa ? 'topics' : 'problems';

    setErrorState(null);
    setRows([]);
    setStatus('loading');
    setSubtitle(
      isMembers
        ? `Group leaderboard · ${group.name} · all group members. Select a member to view their progress and solutions.`
        : `Group leaderboard · ${group.name} · ranked by ${isDsa ? 'A2Z topics' : 'Codeforces problems'} completed (of ${total}).`,
    );

    const load = async () => {
      let data: LeaderboardRow[] | null = null;
      let requestError: unknown = null;

      try {
        data = await fetchGroupLeaderboard(group.id);
      } catch (error) {
        requestError = error;
      }

      if (requestId !== requestIdRef.current) return;

      if (requestError) {
        setErrorState({
          message: readGroupErrorMessage(requestError),
          setup: isGroupSchemaError(requestError) ? 'schema' : undefined,
        });
        setStatus('error');
        return;
      }

      let nextRows = [...(data || [])];

      if (isMembers) {
        nextRows.sort(
          (a, b) =>
            (Number(b.total_solved) || 0) - (Number(a.total_solved) || 0) ||
            (a.display_name || '').localeCompare(b.display_name || ''),
        );
      } else {
        nextRows = nextRows
          .filter((row) => (Number(row[metric]) || 0) > 0)
          .sort(
            (a, b) =>
              (Number(b[metric]) || 0) - (Number(a[metric]) || 0) ||
              (a.display_name || '').localeCompare(b.display_name || ''),
          );
      }

      if (nextRows.length === 0) {
        setEmptyMessage(
          isMembers
            ? `No members in ${group.name} yet.`
            : `No ${unit} have been completed by members of ${group.name} on the ${boardName} sheet yet.`,
        );
        setRows([]);
        setStatus('empty');
        return;
      }

      setRows(nextRows);
      setStatus('ready');
    };

    void load();
    return undefined;
  }, [open, currentUser, activeBoard, selectedGroupId, groups, groupsLoaded, groupsError]);

  const selectedGroup = groups.find((group) => group.id === selectedGroupId) || null;
  const showGroupControls = Boolean(
    currentUser && groupsLoaded && !groupsError && groups.length > 0,
  );

  const isMembers = activeBoard === 'members';
  const isDsa = activeBoard === 'dsa';
  const boardName = isDsa ? 'DSA' : 'CP';
  const total = isDsa ? getDsaTopicTotal() : getCpProblemTotal();
  const metric = isDsa ? 'a2z_solved' : 'cf_solved';

  const loadingText =
    status === 'loading-groups'
      ? 'Loading your groups…'
      : activeBoard === 'members'
        ? 'Loading group members…'
        : `Loading the ${boardName} group leaderboard…`;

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
            <h2 id="leaderboard-title">Group Leaderboard</h2>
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

        {showGroupControls && (
          <div className="leaderboard-group-bar">
            <span className="leaderboard-group-select-label" id="leaderboard-group-label">
              Group
            </span>
            {selectedGroup && (
              <div
                className="leaderboard-group-picker"
                ref={groupMenuRef}
                onKeyDown={(event) => {
                  if (event.key === 'Escape' && groupMenuOpen) {
                    event.stopPropagation();
                    setGroupMenuOpen(false);
                  }
                }}
              >
                <button
                  type="button"
                  className="leaderboard-group-trigger"
                  id="leaderboard-group-select"
                  aria-haspopup="listbox"
                  aria-expanded={groupMenuOpen}
                  aria-labelledby="leaderboard-group-label leaderboard-group-current"
                  onClick={() => setGroupMenuOpen((isOpen) => !isOpen)}
                >
                  <span className="leaderboard-group-trigger-text" id="leaderboard-group-current">
                    {selectedGroup.name}
                  </span>
                  <span className="leaderboard-group-trigger-meta">
                    {selectedGroup.member_count} member
                    {selectedGroup.member_count === 1 ? '' : 's'}
                  </span>
                  <span
                    className={`leaderboard-group-chevron${groupMenuOpen ? ' open' : ''}`}
                    aria-hidden="true"
                  >
                    ▾
                  </span>
                </button>

                {groupMenuOpen && (
                  <div
                    className="leaderboard-group-menu"
                    role="listbox"
                    aria-labelledby="leaderboard-group-label"
                  >
                    {groups.map((group) => {
                      const active = group.id === selectedGroupId;
                      return (
                        <button
                          key={group.id}
                          type="button"
                          role="option"
                          aria-selected={active}
                          className={`leaderboard-group-option${active ? ' active' : ''}`}
                          onClick={() => {
                            setSelectedGroupId(group.id);
                            setGroupMenuOpen(false);
                          }}
                        >
                          <span className="leaderboard-group-option-name">{group.name}</span>
                          <span className="leaderboard-group-option-meta">
                            {group.member_count} member
                            {group.member_count === 1 ? '' : 's'}
                          </span>
                          <span className="leaderboard-group-option-check" aria-hidden="true">
                            {active ? '✓' : ''}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
            {selectedGroup && (
              <span className="leaderboard-group-code">
                Code <strong>{selectedGroup.code}</strong>
              </span>
            )}
            <button
              type="button"
              className="solution-action-btn group-mini-btn"
              onClick={() => onOpenGroups('my')}
            >
              Manage groups
            </button>
          </div>
        )}

        {showGroupControls && (
          <div className="leaderboard-tabs" role="tablist" aria-label="Leaderboard type">
            <button
              type="button"
              className={`leaderboard-tab${activeBoard === 'dsa' ? ' active' : ''}`}
              role="tab"
              aria-selected={activeBoard === 'dsa'}
              data-leaderboard="dsa"
              onClick={() => setActiveBoard('dsa')}
            >
              DSA<small>A2Z sheet</small>
            </button>
            <button
              type="button"
              className={`leaderboard-tab${activeBoard === 'cp' ? ' active' : ''}`}
              role="tab"
              aria-selected={activeBoard === 'cp'}
              data-leaderboard="cp"
              onClick={() => setActiveBoard('cp')}
            >
              CP<small>Codeforces</small>
            </button>
            <button
              type="button"
              className={`leaderboard-tab${activeBoard === 'members' ? ' active' : ''}`}
              role="tab"
              aria-selected={activeBoard === 'members'}
              data-leaderboard="members"
              onClick={() => setActiveBoard('members')}
            >
              Members<small>Group</small>
            </button>
          </div>
        )}

        <div
          id="leaderboard-content"
          aria-busy={status === 'idle' || status === 'loading' || status === 'loading-groups'}
        >
          {(status === 'idle' || status === 'loading' || status === 'loading-groups') && (
            <LeaderboardSkeleton
              members={activeBoard === 'members'}
              dsa={activeBoard !== 'cp'}
              label={loadingText}
            />
          )}

          {status === 'error' && errorState && (
            <p className="leaderboard-status error">
              {errorState.setup === 'config' ? (
                <>
                  Supabase is not configured. Add <code>supabase-config.js</code> to enable
                  group leaderboards.
                </>
              ) : (
                <>
                  Could not load the leaderboard: {errorState.message}
                  {errorState.setup === 'schema' && (
                    <>
                      <br />
                      <small>
                        Run <code>supabase/schema.sql</code> in the Supabase SQL editor, then
                        reload.
                      </small>
                    </>
                  )}
                </>
              )}
            </p>
          )}

          {status === 'no-group' && (
            <div className="leaderboard-no-group">
              <h3>No group yet</h3>
              <p className="solution-hint">
                Leaderboards are only available inside groups. Create a group or join one with
                a 6-digit code to see its members&apos; rankings.
              </p>
              {currentUser && (
                <div className="group-empty-actions">
                  <button
                    type="button"
                    className="solution-action-btn primary"
                    onClick={() => onOpenGroups('create')}
                  >
                    Create a group
                  </button>
                  <button
                    type="button"
                    className="solution-action-btn"
                    onClick={() => onOpenGroups('join')}
                  >
                    Join with code
                  </button>
                </div>
              )}
            </div>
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
                          <th className="lb-rank">#</th>
                          <th className="lb-user">User</th>
                          <th className="lb-stat">DSA</th>
                          <th className="lb-stat">CP</th>
                          <th className="lb-total">Total</th>
                        </>
                      ) : (
                        <>
                          <th className="lb-rank">Rank</th>
                          <th className="lb-user">User</th>
                          <th className="lb-solved">{isDsa ? 'Topics' : 'Problems'}</th>
                          <th className="lb-progress">Progress</th>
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
                      const isAdmin = Boolean(row.is_admin);

                      const nameCell = (
                        <td className="lb-user">
                          <span className="lb-user-wrap">
                            <button
                              type="button"
                              className="lb-user-btn"
                              data-user-id={row.id}
                              data-user-name={displayName}
                              title={`View ${displayName}'s progress and solutions`}
                            >
                              {displayName}
                            </button>
                            {isAdmin && <span className="lb-admin">admin</span>}
                            {isMe && <span className="lb-you">you</span>}
                          </span>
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
                            <td className="lb-stat">{Number(row.a2z_solved) || 0}</td>
                            <td className="lb-stat">{Number(row.cf_solved) || 0}</td>
                            <td className="lb-total">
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
                  ? `Showing ${rows.length} member${rows.length === 1 ? '' : 's'} of ${selectedGroup?.name || 'your group'}. Select anyone to view their topic-wise progress and shared solutions.`
                  : `Showing the top ${rows.length} member${rows.length === 1 ? '' : 's'} of ${selectedGroup?.name || 'your group'} on the ${boardName} leaderboard. Select a member to view their progress and solutions.`}
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
