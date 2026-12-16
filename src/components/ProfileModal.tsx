import { useLayoutEffect, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import type {
  ProfileData,
  ProfileGroup,
  ProfileSolutionEntry,
  ProfileTopicItem,
  ProfileView,
} from '../types';
import {
  BUNDLED_A2Z_DATA,
  CODEFORCES_DATA,
  codeforcesProblemId,
  getCpProblemIndex,
  getCpProblemTotal,
  getDsaTopicIndex,
  getDsaTopicTotal,
} from '../lib/roadmap';
import { supabaseClient } from '../lib/supabase';

interface ProfileModalProps {
  open: boolean;
  userId: string | null;
  displayName: string;
  expectedTotal: number;
  currentUser: User | null;
  onClose: () => void;
}

interface ProfileErrorState {
  message: string;
  setupHint: boolean;
}

interface ProfileSolutionRow {
  topic_id: string;
  solution: string | null;
  remarks: string | null;
  updated_at: string | null;
}

function profileTime(value: string | null | undefined): number {
  const time = new Date(value || 0).getTime();
  return Number.isNaN(time) ? 0 : time;
}

function formatProfileDate(value: string | null | undefined): string {
  const time = profileTime(value);
  if (!time) return '';
  return new Date(time).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function readErrorMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error) {
    return String((error as { message?: unknown }).message);
  }
  return String(error);
}

function ProfileTopicLink({ item }: { item: { title: string; url: string } }) {
  if (!item.url) return <span>{item.title}</span>;
  return (
    <a href={item.url} target="_blank" rel="noopener noreferrer">
      {item.title}
    </a>
  );
}

function ProfileGroupView({ group }: { group: ProfileGroup }) {
  return (
    <div className="profile-group">
      <h4>
        {group.title}
        <span>
          {group.done}/{group.total}
        </span>
      </h4>
      <ul className="profile-topic-list">
        {group.topics.map((item, index) => (
          <li key={`${group.title}-${item.title}-${index}`}>
            <ProfileTopicLink item={item} />
            {item.meta && <span className="profile-topic-meta">{item.meta}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

function ProfileProgressContent({ profile }: { profile: ProfileData }) {
  const completed = profile.progress;
  const limitedBanner = profile.limited ? (
    <p className="leaderboard-status error">
      This member has progress saved, but it could not be read. Re-run{' '}
      <code>supabase/schema.sql</code> to apply the shared-profile policies.
    </p>
  ) : null;

  if (completed.size === 0) {
    return (
      <>
        {limitedBanner}
        <p className="profile-empty">No completed topics yet.</p>
      </>
    );
  }

  const dsaIndex = getDsaTopicIndex();
  const cpIndex = getCpProblemIndex();
  const dsaGroups: ProfileGroup[] = [];
  const cpGroups: ProfileGroup[] = [];

  BUNDLED_A2Z_DATA.forEach((step) => {
    const done: ProfileTopicItem[] = [];
    let total = 0;
    (step.sub_steps || []).forEach((subStep) => {
      (subStep.topics || []).forEach((topic) => {
        total += 1;
        if (completed.has(topic.id)) {
          done.push({
            title: topic.question_title || topic.id,
            url:
              topic.plus_link ||
              topic.lc_link ||
              topic.gfg_link ||
              topic.post_link ||
              '',
            meta: subStep.sub_step_title || '',
          });
        }
      });
    });
    if (done.length) {
      dsaGroups.push({
        title: `Step ${step.step_no}: ${step.step_title}`,
        done: done.length,
        total,
        topics: done,
      });
    }
  });

  CODEFORCES_DATA.forEach((section) => {
    const done: ProfileTopicItem[] = [];
    (section.problems || []).forEach((problem) => {
      const id = codeforcesProblemId(problem);
      if (completed.has(id)) {
        done.push({
          title: `${problem.code} — ${problem.title}`,
          url: problem.url || '',
          meta: problem.rating ? `Rating ${problem.rating}` : '',
        });
      }
    });
    if (done.length) {
      cpGroups.push({
        title: section.title,
        done: done.length,
        total: (section.problems || []).length,
        topics: done,
      });
    }
  });

  const unknownDsa = [...completed]
    .filter((id) => !id.startsWith('cf:') && !dsaIndex.has(id))
    .map((id) => ({ title: id, url: '', meta: 'Unknown topic' }));
  const unknownCp = [...completed]
    .filter((id) => id.startsWith('cf:') && !cpIndex.has(id))
    .map((id) => ({ title: id, url: '', meta: 'Unknown problem' }));

  if (unknownDsa.length) {
    dsaGroups.push({
      title: 'Other completed items',
      done: unknownDsa.length,
      total: unknownDsa.length,
      topics: unknownDsa,
    });
  }
  if (unknownCp.length) {
    cpGroups.push({
      title: 'Other completed items',
      done: unknownCp.length,
      total: unknownCp.length,
      topics: unknownCp,
    });
  }

  const dsaDone = [...completed].filter((id) => !id.startsWith('cf:')).length;
  const cpDone = completed.size - dsaDone;

  return (
    <>
      {limitedBanner}
      <section className="profile-section">
        <h3>
          DSA sheet<span>{dsaDone} completed</span>
        </h3>
        {dsaGroups.length ? (
          dsaGroups.map((group, index) => (
            <ProfileGroupView key={`${group.title}-${index}`} group={group} />
          ))
        ) : (
          <p className="profile-empty">No DSA topics completed yet.</p>
        )}
      </section>
      <section className="profile-section">
        <h3>
          CP sheet<span>{cpDone} completed</span>
        </h3>
        {cpGroups.length ? (
          cpGroups.map((group, index) => (
            <ProfileGroupView key={`${group.title}-${index}`} group={group} />
          ))
        ) : (
          <p className="profile-empty">No Codeforces problems completed yet.</p>
        )}
      </section>
    </>
  );
}

function ProfileSolutionsContent({ profile }: { profile: ProfileData }) {
  const dsaIndex = getDsaTopicIndex();
  const cpIndex = getCpProblemIndex();
  const solutions = profile.solutions;

  if (solutions.length === 0) {
    return <p className="profile-empty">No shared solutions yet.</p>;
  }

  const renderSolution = (entry: ProfileSolutionEntry, index: number) => {
    const isCp = entry.topicId.startsWith('cf:');
    const info = isCp ? cpIndex.get(entry.topicId) : dsaIndex.get(entry.topicId);
    const title = info ? info.title : entry.topicId;
    const url = info ? info.url : '';
    const meta: string[] = [];
    const date = formatProfileDate(entry.updatedAt);
    if (date) meta.push(`Updated ${date}`);
    if (!entry.solution) meta.push('remarks only');

    return (
      <details className="profile-solution" key={`${entry.topicId}-${index}`}>
        <summary>
          <span className="profile-solution-title">
            <ProfileTopicLink item={{ title, url }} />
          </span>
          <span className="profile-solution-meta">{meta.join(' · ')}</span>
        </summary>
        <div className="profile-solution-body">
          {entry.remarks ? <p className="profile-remarks">{entry.remarks}</p> : null}
          {entry.solution ? <pre className="profile-solution-code">{entry.solution}</pre> : null}
        </div>
      </details>
    );
  };

  const dsa = solutions.filter((entry) => !entry.topicId.startsWith('cf:'));
  const cp = solutions.filter((entry) => entry.topicId.startsWith('cf:'));

  return (
    <>
      <section className="profile-section">
        <h3>
          DSA sheet<span>{dsa.length} solution{dsa.length === 1 ? '' : 's'}</span>
        </h3>
        {dsa.length ? (
          dsa.map(renderSolution)
        ) : (
          <p className="profile-empty">No shared DSA solutions yet.</p>
        )}
      </section>
      <section className="profile-section">
        <h3>
          CP sheet<span>{cp.length} solution{cp.length === 1 ? '' : 's'}</span>
        </h3>
        {cp.length ? (
          cp.map(renderSolution)
        ) : (
          <p className="profile-empty">No shared Codeforces solutions yet.</p>
        )}
      </section>
    </>
  );
}

export function ProfileModal({
  open,
  userId,
  displayName,
  expectedTotal,
  currentUser,
  onClose,
}: ProfileModalProps) {
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [profileView, setProfileView] = useState<ProfileView>('progress');
  const [errorState, setErrorState] = useState<ProfileErrorState | null>(null);
  const requestIdRef = useRef(0);

  useLayoutEffect(() => {
    if (!open || !userId) {
      requestIdRef.current += 1;
      return undefined;
    }

    const requestId = ++requestIdRef.current;
    const id = userId;
    const name = displayName || 'Member';
    const expected = Number(expectedTotal) || 0;

    setProfile({
      id,
      displayName: name,
      progress: new Set(),
      solutions: [],
      loaded: false,
      limited: false,
      expectedTotal: expected,
    });
    setProfileView('progress');
    setErrorState(null);

    let cancelled = false;

    const load = async () => {
      if (!supabaseClient) {
        if (requestId === requestIdRef.current && !cancelled) {
          setErrorState({
            message: 'Supabase is not configured. Add supabase-config.js to enable member profiles.',
            setupHint: false,
          });
        }
        return;
      }

      let progressRows: Array<{ topic_id: string }> | null = null;
      let solutionRows: ProfileSolutionRow[] | null = null;
      let error: unknown = null;

      try {
        const [progressResult, solutionResult] = await Promise.all([
          supabaseClient.from('user_progress').select('topic_id').eq('user_id', id),
          supabaseClient
            .from('user_solutions')
            .select('topic_id, solution, remarks, updated_at')
            .eq('user_id', id),
        ]);
        progressRows = (progressResult.data as Array<{ topic_id: string }> | null) ?? null;
        solutionRows = (solutionResult.data as ProfileSolutionRow[] | null) ?? null;
        error = progressResult.error || solutionResult.error;
      } catch (requestError) {
        error = requestError;
      }

      if (requestId !== requestIdRef.current || cancelled) return;

      if (error) {
        const message = readErrorMessage(error);
        setErrorState({
          message,
          setupHint: /policy|permission|PGRST205|does not exist|schema cache/i.test(message),
        });
        return;
      }

      const progressSet = new Set((progressRows || []).map((row) => row.topic_id));
      const solutionsList: ProfileSolutionEntry[] = (solutionRows || [])
        .filter(
          (row) =>
            (row.solution && row.solution.trim()) || (row.remarks && row.remarks.trim()),
        )
        .map((row) => ({
          topicId: row.topic_id,
          solution: row.solution || '',
          remarks: row.remarks || '',
          updatedAt: row.updated_at,
        }))
        .sort((a, b) => profileTime(b.updatedAt) - profileTime(a.updatedAt));
      const limited =
        id !== currentUser?.id &&
        expected > 0 &&
        Boolean(progressRows) &&
        progressRows!.length === 0;

      setProfile({
        id,
        displayName: name,
        progress: progressSet,
        solutions: solutionsList,
        loaded: true,
        limited,
        expectedTotal: expected,
      });
    };

    void load();

    return () => {
      cancelled = true;
    };
  }, [open, userId, displayName, expectedTotal, currentUser]);

  const profileMatches = Boolean(profile && profile.id === userId);
  const activeProfile = profileMatches ? profile : null;
  const activeName = activeProfile ? activeProfile.displayName : displayName || 'Member';
  const activeId = activeProfile ? activeProfile.id : userId;
  const subtitle =
    activeId === currentUser?.id
      ? 'Your progress and shared solutions.'
      : `${activeName}'s progress and solutions shared with group members.`;

  const isLoaded = Boolean(activeProfile && activeProfile.loaded);
  const dsaDone = activeProfile
    ? [...activeProfile.progress].filter((id) => !id.startsWith('cf:')).length
    : 0;
  const cpDone = activeProfile ? activeProfile.progress.size - dsaDone : 0;
  const solutionCount = activeProfile ? activeProfile.solutions.length : 0;
  const progressCount = isLoaded ? `${activeProfile!.progress.size} done` : '—';
  const solutionCountLabel = isLoaded ? `${solutionCount} saved` : '—';

  return (
    <div
      id="profile-modal"
      className="solution-modal-overlay"
      hidden={!open}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="solution-modal profile-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="profile-title"
        data-lenis-prevent=""
      >
        <div className="solution-modal-header">
          <div>
            <h2 id="profile-title">{activeName}</h2>
            <p id="profile-subtitle" className="solution-question-title">
              {subtitle}
            </p>
          </div>
          <button
            type="button"
            className="solution-modal-close"
            id="profile-close"
            aria-label="Close profile"
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <div className="profile-stats" id="profile-stats">
          {isLoaded && (
            <>
              <span className="profile-stat">
                <strong>{dsaDone}</strong> / {getDsaTopicTotal()} DSA topics
              </span>
              <span className="profile-stat">
                <strong>{cpDone}</strong> / {getCpProblemTotal()} CP problems
              </span>
              <span className="profile-stat">
                <strong>{solutionCount}</strong> shared solution
                {solutionCount === 1 ? '' : 's'}
              </span>
            </>
          )}
        </div>

        <div className="leaderboard-tabs" role="tablist" aria-label="Profile section">
          <button
            type="button"
            className={`profile-tab${profileView === 'progress' ? ' active' : ''}`}
            role="tab"
            aria-selected={profileView === 'progress'}
            data-profile-view="progress"
            onClick={() => setProfileView('progress')}
          >
            Progress<small id="profile-progress-count">{progressCount}</small>
          </button>
          <button
            type="button"
            className={`profile-tab${profileView === 'solutions' ? ' active' : ''}`}
            role="tab"
            aria-selected={profileView === 'solutions'}
            data-profile-view="solutions"
            onClick={() => setProfileView('solutions')}
          >
            Solutions<small id="profile-solution-count">{solutionCountLabel}</small>
          </button>
        </div>

        <div id="profile-content">
          {errorState ? (
            <p className="leaderboard-status error">
              {errorState.setupHint ? (
                <>
                  Could not load this profile: {errorState.message}
                  <br />
                  <small>
                    Re-run <code>supabase/schema.sql</code> to enable shared member profiles.
                  </small>
                </>
              ) : errorState.message.startsWith('Supabase is not configured') ? (
                <>
                  Supabase is not configured. Add <code>supabase-config.js</code> to enable member
                  profiles.
                </>
              ) : (
                <>Could not load this profile: {errorState.message}</>
              )}
            </p>
          ) : !isLoaded ? (
            <p className="leaderboard-status">Loading profile…</p>
          ) : profileView === 'solutions' ? (
            <ProfileSolutionsContent profile={activeProfile!} />
          ) : (
            <ProfileProgressContent profile={activeProfile!} />
          )}
        </div>
      </div>
    </div>
  );
}
