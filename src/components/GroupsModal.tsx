import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import type { User } from '@supabase/supabase-js';
import type { GroupMemberRow, GroupModalTab, GroupSummary } from '../types';
import {
  adminDeleteGroup,
  adminRemoveGroupMember,
  copyToClipboard,
  createGroup,
  fetchGroupMembers,
  isGroupSchemaError,
  joinGroupByCode,
  leaveGroup,
  readGroupErrorMessage,
} from '../lib/groups';

interface GroupsModalProps {
  open: boolean;
  currentUser: User | null;
  groups: GroupSummary[];
  groupsError: string | null;
  isSiteAdmin: boolean;
  initialTab: GroupModalTab;
  onClose: () => void;
  onGroupsChanged: () => Promise<void>;
  onNotify: (message: string, isError?: boolean) => void;
}

function groupErrorText(error: unknown): string {
  const message = readGroupErrorMessage(error);
  if (isGroupSchemaError(error)) {
    return `${message} — re-run supabase/schema.sql to apply the groups schema.`;
  }
  return message;
}

export function GroupsModal({
  open,
  currentUser,
  groups,
  groupsError,
  isSiteAdmin,
  initialTab,
  onClose,
  onGroupsChanged,
  onNotify,
}: GroupsModalProps) {
  const [tab, setTab] = useState<GroupModalTab>('my');
  const [groupName, setGroupName] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [expandedGroupId, setExpandedGroupId] = useState<string | null>(null);
  const [membersByGroup, setMembersByGroup] = useState<Record<string, GroupMemberRow[]>>({});
  const [membersLoadingId, setMembersLoadingId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setGroupName('');
    setJoinCode('');
    setBusy(null);
    setError('');
    setExpandedGroupId(null);
    setMembersByGroup({});
    setMembersLoadingId(null);
  }, [open, initialTab]);

  useEffect(() => {
    if (!open || !expandedGroupId) return;
    if (!groups.some((group) => group.id === expandedGroupId)) {
      setExpandedGroupId(null);
    }
  }, [open, groups, expandedGroupId]);

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || !currentUser) return;
    const name = groupName.trim();
    if (name.length < 2) {
      setError('Group name must be at least 2 characters.');
      return;
    }
    if (name.length > 60) {
      setError('Group name must be 60 characters or fewer.');
      return;
    }

    setBusy('create');
    setError('');
    try {
      const group = await createGroup(name);
      await onGroupsChanged();
      setGroupName('');
      setTab('my');
      onNotify(`Group "${group.name}" created. Code: ${group.code}.`);
    } catch (createError) {
      setError(groupErrorText(createError));
    } finally {
      setBusy(null);
    }
  };

  const handleJoin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || !currentUser) return;
    const code = joinCode.replace(/\D/g, '');
    if (!/^[0-9]{6}$/.test(code)) {
      setError('Enter the 6-digit group code.');
      return;
    }

    setBusy('join');
    setError('');
    try {
      const group = await joinGroupByCode(code);
      await onGroupsChanged();
      setJoinCode('');
      setTab('my');
      onNotify(`Joined ${group.name}.`);
    } catch (joinError) {
      setError(groupErrorText(joinError));
    } finally {
      setBusy(null);
    }
  };

  const handleLeave = async (group: GroupSummary) => {
    if (busy) return;
    if (!window.confirm(`Leave "${group.name}"? You can rejoin later with its code.`)) return;

    setBusy(`leave:${group.id}`);
    setError('');
    try {
      await leaveGroup(group.id);
      await onGroupsChanged();
      if (expandedGroupId === group.id) setExpandedGroupId(null);
      onNotify(`You left ${group.name}.`);
    } catch (leaveError) {
      const message = groupErrorText(leaveError);
      setError(message);
      onNotify(message, true);
    } finally {
      setBusy(null);
    }
  };

  const handleAdminDelete = async (group: GroupSummary) => {
    if (busy) return;
    if (
      !window.confirm(
        `Delete "${group.name}" for everyone? This removes the group and all memberships.`,
      )
    ) {
      return;
    }

    setBusy(`delete:${group.id}`);
    setError('');
    try {
      await adminDeleteGroup(group.id);
      await onGroupsChanged();
      if (expandedGroupId === group.id) setExpandedGroupId(null);
      onNotify(`Deleted ${group.name}.`);
    } catch (deleteError) {
      const message = groupErrorText(deleteError);
      setError(message);
      onNotify(message, true);
    } finally {
      setBusy(null);
    }
  };

  const toggleMembers = async (group: GroupSummary) => {
    if (expandedGroupId === group.id) {
      setExpandedGroupId(null);
      return;
    }

    setExpandedGroupId(group.id);
    setError('');
    setMembersLoadingId(group.id);
    try {
      const members = await fetchGroupMembers(group.id);
      setMembersByGroup((previous) => ({ ...previous, [group.id]: members }));
    } catch (membersError) {
      const message = groupErrorText(membersError);
      setError(message);
      onNotify(message, true);
    } finally {
      setMembersLoadingId((current) => (current === group.id ? null : current));
    }
  };

  const handleRemoveMember = async (group: GroupSummary, member: GroupMemberRow) => {
    if (busy || member.is_me) return;
    if (!window.confirm(`Remove ${member.display_name} from "${group.name}"?`)) return;

    setBusy(`member:${group.id}:${member.user_id}`);
    setError('');
    try {
      await adminRemoveGroupMember(group.id, member.user_id);
      const [members] = await Promise.all([
        fetchGroupMembers(group.id),
        onGroupsChanged(),
      ]);
      setMembersByGroup((previous) => ({ ...previous, [group.id]: members }));
      onNotify(`Removed ${member.display_name} from ${group.name}.`);
    } catch (removeError) {
      const message = groupErrorText(removeError);
      setError(message);
      onNotify(message, true);
    } finally {
      setBusy(null);
    }
  };

  const handleCopy = async (group: GroupSummary) => {
    const copied = await copyToClipboard(group.code);
    onNotify(
      copied
        ? `Copied ${group.name} code: ${group.code}`
        : 'Could not copy the code. Please copy it manually.',
      !copied,
    );
  };

  const schemaError = groupsError ? isGroupSchemaError(groupsError) : false;

  return (
    <div
      id="groups-modal"
      className="solution-modal-overlay"
      hidden={!open}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="solution-modal groups-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="groups-modal-title"
        data-lenis-prevent=""
      >
        <div className="solution-modal-header">
          <div>
            <h2 id="groups-modal-title">Groups</h2>
            <p className="solution-question-title">
              Create a group or join with a 6-digit code. Leaderboards are shown one group
              at a time.
            </p>
          </div>
          <button
            type="button"
            className="solution-modal-close"
            id="groups-close"
            aria-label="Close groups"
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <div className="leaderboard-tabs group-modal-tabs" role="tablist" aria-label="Groups views">
          <button
            type="button"
            className={`leaderboard-tab${tab === 'my' ? ' active' : ''}`}
            role="tab"
            aria-selected={tab === 'my'}
            data-group-tab="my"
            onClick={() => {
              setError('');
              setTab('my');
            }}
          >
            My groups
            <small>{groups.length ? `${groups.length} joined` : 'None yet'}</small>
          </button>
          <button
            type="button"
            className={`leaderboard-tab${tab === 'create' ? ' active' : ''}`}
            role="tab"
            aria-selected={tab === 'create'}
            data-group-tab="create"
            onClick={() => {
              setError('');
              setTab('create');
            }}
          >
            Create group
            <small>Auto 6-digit code</small>
          </button>
          <button
            type="button"
            className={`leaderboard-tab${tab === 'join' ? ' active' : ''}`}
            role="tab"
            aria-selected={tab === 'join'}
            data-group-tab="join"
            onClick={() => {
              setError('');
              setTab('join');
            }}
          >
            Join group
            <small>Enter a code</small>
          </button>
        </div>

        {tab === 'my' && (
          <div className="group-tab-panel">
            {groupsError && (
              <p className="leaderboard-status error">
                Could not load your groups: {groupsError}
                {schemaError && (
                  <>
                    <br />
                    <small>
                      Run <code>supabase/schema.sql</code> in the Supabase SQL editor, then
                      reload.
                    </small>
                  </>
                )}
              </p>
            )}

            {error && (
              <p className="auth-message error" role="status" aria-live="polite">
                {error}
              </p>
            )}

            {!groupsError && groups.length === 0 && (
              <div className="group-empty">
                <h3>You&apos;re not in any group yet</h3>
                <p className="solution-hint">
                  Create your own group or join one with a 6-digit code to unlock the group
                  leaderboard.
                </p>
                <div className="group-empty-actions">
                  <button
                    type="button"
                    className="solution-action-btn primary"
                    onClick={() => {
                      setError('');
                      setTab('create');
                    }}
                  >
                    Create a group
                  </button>
                  <button
                    type="button"
                    className="solution-action-btn"
                    onClick={() => {
                      setError('');
                      setTab('join');
                    }}
                  >
                    Join with code
                  </button>
                </div>
              </div>
            )}

            {groups.length > 0 && (
              <div className="group-list">
                {groups.map((group) => {
                  const expanded = expandedGroupId === group.id;
                  const members = membersByGroup[group.id] || [];
                  const loadingMembers = membersLoadingId === group.id;
                  const leaving = busy === `leave:${group.id}`;
                  const deleting = busy === `delete:${group.id}`;
                  const adminGroup = group.role === 'admin';

                  return (
                    <article className="group-card" key={group.id} data-group-id={group.id}>
                      <div className="group-card-top">
                        <div className="group-card-heading">
                          <h3>{group.name}</h3>
                          <p className="group-card-meta">
                            {group.member_count} member{group.member_count === 1 ? '' : 's'}
                            <span>·</span>
                            {adminGroup ? 'Group admin' : 'Member'}
                          </p>
                        </div>
                        <div className="group-code-box">
                          <span className="group-code-label">Code</span>
                          <strong className="group-code-value">{group.code}</strong>
                          <button
                            type="button"
                            className="solution-action-btn group-mini-btn"
                            onClick={() => void handleCopy(group)}
                          >
                            Copy
                          </button>
                        </div>
                      </div>

                      <div className="group-card-actions">
                        <button
                          type="button"
                          className="solution-action-btn group-mini-btn"
                          aria-expanded={expanded}
                          onClick={() => void toggleMembers(group)}
                        >
                          {expanded ? 'Hide members' : 'View members'}
                        </button>
                        {isSiteAdmin && (
                          <button
                            type="button"
                            className="solution-action-btn danger group-mini-btn"
                            disabled={deleting}
                            onClick={() => void handleAdminDelete(group)}
                          >
                            {deleting ? 'Deleting…' : 'Delete group'}
                          </button>
                        )}
                        <button
                          type="button"
                          className="solution-action-btn danger group-mini-btn"
                          disabled={leaving}
                          onClick={() => void handleLeave(group)}
                        >
                          {leaving ? 'Leaving…' : 'Leave group'}
                        </button>
                      </div>

                      {expanded && (
                        <div className="group-members">
                          {loadingMembers && members.length === 0 ? (
                            <p className="leaderboard-status">Loading members…</p>
                          ) : members.length === 0 ? (
                            <p className="leaderboard-status">No members found.</p>
                          ) : (
                            <ul className="group-member-list">
                              {members.map((member) => {
                                const removing =
                                  busy === `member:${group.id}:${member.user_id}`;
                                return (
                                  <li className="group-member-row" key={member.user_id}>
                                    <span className="group-member-name">
                                      {member.display_name}
                                      {member.is_me && <span className="lb-you">you</span>}
                                      {member.is_admin && (
                                        <span className="lb-admin">site admin</span>
                                      )}
                                    </span>
                                    <span className="group-member-role">
                                      {member.role === 'admin' ? 'Group admin' : 'Member'}
                                    </span>
                                    {isSiteAdmin && !member.is_me && (
                                      <button
                                        type="button"
                                        className="solution-action-btn danger group-mini-btn"
                                        disabled={removing}
                                        onClick={() => void handleRemoveMember(group, member)}
                                      >
                                        {removing ? 'Removing…' : 'Remove'}
                                      </button>
                                    )}
                                  </li>
                                );
                              })}
                            </ul>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {tab === 'create' && (
          <form className="group-form group-tab-panel" onSubmit={handleCreate}>
            <label className="solution-label" htmlFor="groups-create-name">
              Group name
            </label>
            <input
              id="groups-create-name"
              className="auth-input"
              type="text"
              maxLength={60}
              placeholder="e.g. DSA Squad"
              value={groupName}
              onChange={(event) => setGroupName(event.target.value)}
              autoFocus
            />
            <p className="solution-hint">
              Names can be 2–60 characters. A unique 6-digit code is generated automatically.
            </p>
            <p className="auth-message error" role="status" aria-live="polite">
              {error}
            </p>
            <div className="solution-modal-footer">
              <span />
              <div className="solution-modal-actions">
                <button
                  type="submit"
                  className="solution-action-btn primary"
                  disabled={busy === 'create'}
                >
                  {busy === 'create' ? 'Creating…' : 'Create group'}
                </button>
              </div>
            </div>
          </form>
        )}

        {tab === 'join' && (
          <form className="group-form group-tab-panel" onSubmit={handleJoin}>
            <label className="solution-label" htmlFor="groups-join-code">
              6-digit group code
            </label>
            <input
              id="groups-join-code"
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
              <span />
              <div className="solution-modal-actions">
                <button
                  type="submit"
                  className="solution-action-btn primary"
                  disabled={busy === 'join'}
                >
                  {busy === 'join' ? 'Joining…' : 'Join group'}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
