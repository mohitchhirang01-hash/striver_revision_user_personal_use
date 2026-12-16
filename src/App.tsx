import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import type {
  A2ZStep,
  AuthView,
  GroupModalTab,
  GroupSummary,
  LeaderboardType,
  ProgressMap,
  SolutionMap,
} from './types';
import { supabaseClient } from './lib/supabase';
import {
  CODEFORCES_DATA,
  getCpRoadmapUrl,
  getMainRoadmapUrl,
  isMohitRoute,
  loadRoadmapData,
} from './lib/roadmap';
import {
  clearLocalUserCache,
  loadCompletionState,
  loadSolutions,
  queueToast,
  saveCompletionState,
  saveSolutions,
  takePendingToast,
} from './lib/storage';
import { getUserDisplayName, migrateLocalData, syncFromCloud } from './lib/cloud';
import {
  fetchMyGroups,
  fetchProfileMeta,
  readGroupErrorMessage,
} from './lib/groups';
import { useSmoothScroll } from './hooks/useSmoothScroll';
import { useRoadmapEntrance } from './hooks/useRoadmapEntrance';
import { SheetSwitcher } from './components/SheetSwitcher';
import { SkeletonScreen } from './components/SkeletonScreen';
import { RoadmapDsa } from './components/RoadmapDsa';
import { RoadmapCp } from './components/RoadmapCp';
import { SolutionModal } from './components/SolutionModal';
import { AuthModal } from './components/AuthModal';
import { LeaderboardModal } from './components/LeaderboardModal';
import { ProfileModal } from './components/ProfileModal';
import { GroupsModal } from './components/GroupsModal';
import { GroupOnboardingModal } from './components/GroupOnboardingModal';
import { SantaCap } from './components/SantaCap';
import Particles from './components/Particles';

interface ToastState {
  message: string;
  isError: boolean;
}

interface SolutionTarget {
  topicId: string;
  questionTitle: string;
}

interface ProfileTarget {
  userId: string;
  displayName: string;
  expectedTotal: number;
}

export default function App() {
  const [isCp, setIsCp] = useState(() => isMohitRoute());
  const initialIsCpRef = useRef(isCp);

  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [roadmapError, setRoadmapError] = useState<string | null>(null);
  const [a2zData, setA2zData] = useState<A2ZStep[] | null>(null);

  const [progress, setProgress] = useState<ProgressMap>({});
  const [solutions, setSolutions] = useState<SolutionMap>({});
  const [syncingIds, setSyncingIds] = useState<Set<string>>(() => new Set());

  const progressRef = useRef<ProgressMap>({});
  const solutionsRef = useRef<SolutionMap>({});

  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [solutionTarget, setSolutionTarget] = useState<SolutionTarget | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [authView, setAuthView] = useState<AuthView>('signin');
  const [authBusy, setAuthBusy] = useState(false);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [leaderboardInitialBoard, setLeaderboardInitialBoard] = useState<LeaderboardType>('dsa');
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileTarget, setProfileTarget] = useState<ProfileTarget | null>(null);

  const [groups, setGroups] = useState<GroupSummary[]>([]);
  const [groupsLoaded, setGroupsLoaded] = useState(false);
  const [groupsError, setGroupsError] = useState<string | null>(null);
  const [profileIsAdmin, setProfileIsAdmin] = useState(false);
  const [groupsModalOpen, setGroupsModalOpen] = useState(false);
  const [groupsModalTab, setGroupsModalTab] = useState<GroupModalTab>('my');
  const [groupOnboardingOpen, setGroupOnboardingOpen] = useState(false);

  const anyModalOpen =
    Boolean(solutionTarget) ||
    authOpen ||
    leaderboardOpen ||
    profileOpen ||
    groupsModalOpen ||
    groupOnboardingOpen;

  useSmoothScroll(anyModalOpen);
  useRoadmapEntrance(ready, roadmapError);

  useEffect(() => {
    document.body.classList.toggle('modal-open', anyModalOpen);
    return () => {
      document.body.classList.remove('modal-open');
    };
  }, [anyModalOpen]);

  useEffect(() => {
    document.title = isCp ? 'Codeforces DSA Roadmap — 550 Problems' : 'DSA Sheet';
  }, [isCp]);

  // Load profile flags and group memberships whenever the signed-in user changes.
  useEffect(() => {
    if (!currentUser) {
      setGroups([]);
      setGroupsLoaded(false);
      setGroupsError(null);
      setProfileIsAdmin(false);
      setGroupsModalOpen(false);
      setGroupOnboardingOpen(false);
      return undefined;
    }

    let cancelled = false;
    setGroupsLoaded(false);
    setGroupsError(null);

    void Promise.all([fetchProfileMeta(currentUser.id), fetchMyGroups()])
      .then(([meta, myGroups]) => {
        if (cancelled) return;
        setProfileIsAdmin(meta.is_admin);
        setGroups(myGroups);
        setGroupsLoaded(true);
        if (!meta.group_onboarding_complete) setGroupOnboardingOpen(true);
      })
      .catch((error) => {
        if (cancelled) return;
        console.warn('Could not load groups', error);
        setGroupsError(readGroupErrorMessage(error));
        setGroupsLoaded(true);
      });

    return () => {
      cancelled = true;
    };
  }, [currentUser]);

  const refreshGroups = useCallback(async () => {
    if (!currentUser) {
      setGroups([]);
      return;
    }
    try {
      const myGroups = await fetchMyGroups();
      setGroups(myGroups);
      setGroupsError(null);
      setGroupsLoaded(true);
    } catch (error) {
      console.warn('Could not refresh groups', error);
      setGroupsError(readGroupErrorMessage(error));
      setGroupsLoaded(true);
    }
  }, [currentUser]);

  const openGroupsModal = useCallback((tab: GroupModalTab = 'my') => {
    setGroupsModalTab(tab);
    setGroupsModalOpen(true);
  }, []);

  const closeGroupsModal = useCallback(() => {
    setGroupsModalOpen(false);
  }, []);

  const closeGroupOnboarding = useCallback(() => {
    setGroupOnboardingOpen(false);
  }, []);

  // Switch sheets in-place so the app bar, auth state, and sync state stay mounted.
  const navigateToSheet = useCallback((nextIsCp: boolean) => {
    const target = nextIsCp ? getCpRoadmapUrl() : getMainRoadmapUrl();
    try {
      const nextUrl = new URL(target, window.location.href);
      if (nextUrl.href !== window.location.href) {
        window.history.pushState({ sheet: nextIsCp ? 'cp' : 'dsa' }, '', nextUrl);
      }
    } catch {
      const nextHash = nextIsCp ? '#/mohit' : '';
      if (window.location.hash !== nextHash) {
        window.history.pushState({ sheet: nextIsCp ? 'cp' : 'dsa' }, '', nextHash || './index.html');
      }
    }
    setIsCp(nextIsCp);
  }, []);

  // Keep the active sheet in sync with browser back/forward and hash changes.
  useEffect(() => {
    const syncRoute = () => {
      setIsCp(isMohitRoute());
    };
    window.addEventListener('popstate', syncRoute);
    window.addEventListener('hashchange', syncRoute);
    return () => {
      window.removeEventListener('popstate', syncRoute);
      window.removeEventListener('hashchange', syncRoute);
    };
  }, []);

  // Start the newly selected sheet from the top, matching a fresh page visit.
  useEffect(() => {
    const lenis = window.lenis as
      | { scrollTo?: (target: number, options?: { immediate?: boolean }) => void }
      | undefined;
    lenis?.scrollTo?.(0, { immediate: true });
    window.scrollTo(0, 0);
  }, [isCp]);

  const showToast = useCallback((message: string, isError = false) => {
    setToast({ message, isError });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 5000);
  }, []);

  useEffect(
    () => () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
    },
    [],
  );

  const commitSolutions = useCallback((next: SolutionMap, forceState = false): boolean => {
    const persisted = saveSolutions(next);
    if (persisted || forceState) {
      solutionsRef.current = next;
      setSolutions(next);
    }
    return persisted;
  }, []);

  const finishAuth = useCallback(async (user: User, successMessage: string) => {
    const imported = await migrateLocalData(user);
    if (imported.failed) {
      queueToast(
        `${successMessage} Local data could not be imported — check that supabase/schema.sql has been run.`,
        true,
      );
    } else if (imported.count > 0) {
      queueToast(
        `${successMessage} Imported ${imported.count} local item${imported.count === 1 ? '' : 's'}.`,
      );
    } else {
      queueToast(successMessage);
    }
    window.location.reload();
  }, []);

  const openAuthModal = useCallback(
    (view: AuthView = 'signin') => {
      if (!supabaseClient) {
        showToast(
          'Supabase is not configured. Add supabase-config.js to enable accounts.',
          true,
        );
        return;
      }
      setAuthView(view);
      setAuthOpen(true);
    },
    [showToast],
  );

  const closeAuthModal = useCallback(() => {
    if (authBusy) return;
    setAuthOpen(false);
  }, [authBusy]);

  const signOutUser = useCallback(async () => {
    if (!supabaseClient || !currentUser) return;
    if (
      !window.confirm(
        'Sign out? Cached progress and notes in this browser will be cleared. Everything saved to your account stays safe.',
      )
    ) {
      return;
    }

    try {
      const { error } = await supabaseClient.auth.signOut();
      if (error) await supabaseClient.auth.signOut({ scope: 'local' });
    } catch (error) {
      console.warn('Sign-out request failed; clearing the local session.', error);
    }

    setCurrentUser(null);
    clearLocalUserCache();
    queueToast('Signed out. Cached progress was cleared from this browser.');
    window.location.reload();
  }, [currentUser]);

  const openLeaderboard = useCallback(() => {
    if (!currentUser) {
      showToast('Sign in to view the leaderboard.', true);
      openAuthModal('signin');
      return;
    }
    setLeaderboardInitialBoard(isCp ? 'cp' : 'dsa');
    setLeaderboardOpen(true);
  }, [currentUser, isCp, showToast, openAuthModal]);

  const closeLeaderboard = useCallback(() => {
    setLeaderboardOpen(false);
  }, []);

  const openUserProfile = useCallback(
    (userId: string, displayName: string, expectedTotal: number) => {
      if (!currentUser) {
        showToast('Sign in to view member profiles.', true);
        openAuthModal('signin');
        return;
      }
      if (!supabaseClient) {
        showToast(
          'Supabase is not configured. Add supabase-config.js to enable member profiles.',
          true,
        );
        return;
      }
      setProfileTarget({
        userId,
        displayName: displayName || 'Member',
        expectedTotal: Number(expectedTotal) || 0,
      });
      setProfileOpen(true);
    },
    [currentUser, showToast, openAuthModal],
  );

  const closeProfile = useCallback(() => {
    setProfileOpen(false);
  }, []);

  const openSolution = useCallback((topicId: string, questionTitle: string) => {
    setSolutionTarget({ topicId, questionTitle });
  }, []);

  const closeSolution = useCallback(() => {
    setSolutionTarget(null);
  }, []);

  const handleProgressChange = useCallback(
    async (topicId: string, checked: boolean) => {
      const nextProgress: ProgressMap = { ...progressRef.current };
      if (checked) {
        nextProgress[topicId] = true;
      } else {
        delete nextProgress[topicId];
      }
      progressRef.current = nextProgress;
      setProgress(nextProgress);
      saveCompletionState(nextProgress);

      if (!currentUser || !supabaseClient) return;

      setSyncingIds((previous) => {
        const next = new Set(previous);
        next.add(topicId);
        return next;
      });

      let error: unknown = null;
      try {
        if (checked) {
          const result = await supabaseClient.from('user_progress').upsert(
            {
              user_id: currentUser.id,
              topic_id: topicId,
              completed_at: new Date().toISOString(),
            },
            { onConflict: 'user_id,topic_id' },
          );
          error = result.error;
        } else {
          const result = await supabaseClient
            .from('user_progress')
            .delete()
            .eq('user_id', currentUser.id)
            .eq('topic_id', topicId);
          error = result.error;
        }
      } catch (requestError) {
        error = requestError;
      } finally {
        setSyncingIds((previous) => {
          const next = new Set(previous);
          next.delete(topicId);
          return next;
        });
      }

      if (error) {
        console.error('Could not sync progress', error);
        const current = { ...progressRef.current };
        if (checked) {
          delete current[topicId];
        } else {
          current[topicId] = true;
        }
        progressRef.current = current;
        setProgress(current);
        saveCompletionState(current);
        showToast('Could not sync progress to your account. Please try again.', true);
      }
    },
    [currentUser, showToast],
  );

  // Restore the session, sync the cloud copy, then render the roadmap.
  useEffect(() => {
    let cancelled = false;

    const initialize = async () => {
      let user: User | null = null;

      if (supabaseClient) {
        try {
          const { data, error } = await supabaseClient.auth.getSession();
          if (error) throw error;
          user = data.session ? data.session.user : null;
        } catch (error) {
          console.warn('Could not restore the Supabase session', error);
          user = null;
        }
      }

      if (cancelled) return;
      setCurrentUser(user);

      if (user) {
        try {
          await syncFromCloud(user);
        } catch (error) {
          console.warn('Could not load cloud data; using the local cache.', error);
          showToast(
            'Could not load your cloud data. Showing the browser cache — check that supabase/schema.sql has been run.',
            true,
          );
        }
      }

      if (cancelled) return;
      const loadedProgress = loadCompletionState();
      const loadedSolutions = loadSolutions();
      progressRef.current = loadedProgress;
      solutionsRef.current = loadedSolutions;
      setProgress(loadedProgress);
      setSolutions(loadedSolutions);

      try {
        if (initialIsCpRef.current) {
          if (!Array.isArray(CODEFORCES_DATA) || CODEFORCES_DATA.length === 0) {
            throw new Error(
              'Codeforces roadmap data is missing. Make sure codeforces-data.js is in the same folder.',
            );
          }
          if (!cancelled) setReady(true);
        } else {
          const roadmapData = await loadRoadmapData();
          if (cancelled) return;
          setA2zData(roadmapData);
          setReady(true);
        }
      } catch (error) {
        console.error('Error:', error);
        if (!cancelled) {
          setRoadmapError(error instanceof Error ? error.message : String(error));
        }
      }

      const pending = takePendingToast();
      if (pending && !cancelled) showToast(pending.message, pending.isError);
    };

    void initialize();

    return () => {
      cancelled = true;
    };
  }, [showToast]);

  // If the app booted on the CP sheet, load the DSA roadmap lazily on first switch.
  useEffect(() => {
    if (isCp || a2zData || roadmapError || !ready) return undefined;

    let cancelled = false;
    loadRoadmapData()
      .then((roadmapData) => {
        if (!cancelled) setA2zData(roadmapData);
      })
      .catch((error) => {
        console.error('Error:', error);
        if (!cancelled) {
          setRoadmapError(error instanceof Error ? error.message : String(error));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isCp, a2zData, roadmapError, ready]);

  // Escape closes dialogs from the topmost layer down.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (groupOnboardingOpen) {
        return;
      }
      if (groupsModalOpen) {
        event.preventDefault();
        closeGroupsModal();
      } else if (profileOpen) {
        event.preventDefault();
        closeProfile();
      } else if (authOpen) {
        event.preventDefault();
        closeAuthModal();
      } else if (leaderboardOpen) {
        event.preventDefault();
        closeLeaderboard();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [
    groupOnboardingOpen,
    groupsModalOpen,
    profileOpen,
    authOpen,
    leaderboardOpen,
    closeGroupsModal,
    closeProfile,
    closeAuthModal,
    closeLeaderboard,
  ]);

  const containerClass = `container${ready && !roadmapError ? ' animated-list-ready' : ''}`;

  return (
    <>
      <div className="site-particles" aria-hidden="true">
        <Particles
          particleColors={['#ffffff', '#d4d4d8', '#71717a']}
          particleCount={500}
          particleSpread={10}
          speed={0.1}
          particleBaseSize={90}
          sizeRandomness={1}
          glow={0.5}
          twinkle={0.35}
          alphaParticles
          moveParticlesOnHover
          hoverEffect="parallax"
          particleHoverFactor={1}
          clickBurst
          opacity={0.65}
        />
      </div>

      <div className="app-shell">
      <header className="app-bar" id="app-bar">
        <div className="app-bar-main">
          <a
            className="app-brand"
            href={getMainRoadmapUrl()}
            id="app-brand"
            onClick={(event) => {
              if (
                event.button !== 0 ||
                event.metaKey ||
                event.ctrlKey ||
                event.shiftKey ||
                event.altKey
              ) {
                return;
              }
              event.preventDefault();
              if (isCp) navigateToSheet(false);
              else window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          >
            A2Z Tracker
          </a>
          <SheetSwitcher isCp={isCp} onSwitch={navigateToSheet} />
        </div>
        <div className="app-bar-actions" id="app-bar-actions">
          {currentUser ? (
            <>
              <span className="app-user" title={currentUser.email || ''}>
                Signed in as <strong>{getUserDisplayName(currentUser)}</strong>
                {profileIsAdmin && <span className="lb-admin">admin</span>}
              </span>
              <button
                type="button"
                className="app-bar-btn"
                id="groups-btn"
                onClick={() => openGroupsModal('my')}
              >
                Groups{groups.length ? ` (${groups.length})` : ''}
              </button>
              <button
                type="button"
                className="app-bar-btn"
                id="leaderboard-btn"
                onClick={openLeaderboard}
              >
                Leaderboard
              </button>
              <button
                type="button"
                className="app-bar-btn ghost"
                id="signout-btn"
                onClick={() => void signOutUser()}
              >
                Sign out
              </button>
            </>
          ) : (
            <>
              <span className="app-user">Browsing as guest</span>
              <button
                type="button"
                className="app-bar-btn primary"
                id="auth-open-btn"
                onClick={() => openAuthModal('signin')}
              >
                Sign in
              </button>
            </>
          )}
        </div>
        <SantaCap />
      </header>

      <div id="roadmap-container" className={containerClass}>
        {roadmapError ? (
          <>
            <h1>Error</h1>
            <p>
              Could not load the roadmap. Please ensure &apos;a2z.json&apos; is in the same
              directory and correctly formatted.
            </p>
            <p>
              <em>{roadmapError}</em>
            </p>
          </>
        ) : !ready || (!isCp && !a2zData) ? (
          <SkeletonScreen />
        ) : isCp ? (
          <RoadmapCp
            data={CODEFORCES_DATA}
            progress={progress}
            solutions={solutions}
            syncingIds={syncingIds}
            onOpenSolution={openSolution}
            onProgressChange={(topicId, checked) => void handleProgressChange(topicId, checked)}
            onSwitchToDsa={() => navigateToSheet(false)}
          />
        ) : (
          <RoadmapDsa
            data={a2zData!}
            progress={progress}
            solutions={solutions}
            syncingIds={syncingIds}
            onOpenSolution={openSolution}
            onProgressChange={(topicId, checked) => void handleProgressChange(topicId, checked)}
          />
        )}
      </div>

      <SolutionModal
        open={Boolean(solutionTarget)}
        topicId={solutionTarget?.topicId ?? null}
        questionTitle={solutionTarget?.questionTitle ?? ''}
        currentUser={currentUser}
        solutions={solutions}
        solutionsRef={solutionsRef}
        commitSolutions={commitSolutions}
        onClose={closeSolution}
      />

      <AuthModal
        open={authOpen}
        view={authView}
        busy={authBusy}
        onViewChange={setAuthView}
        onBusyChange={setAuthBusy}
        onClose={closeAuthModal}
        onFinishAuth={finishAuth}
      />

      <LeaderboardModal
        open={leaderboardOpen}
        initialBoard={leaderboardInitialBoard}
        currentUser={currentUser}
        groups={groups}
        groupsLoaded={groupsLoaded}
        groupsError={groupsError}
        onClose={closeLeaderboard}
        onOpenProfile={openUserProfile}
        onOpenGroups={openGroupsModal}
      />

      <ProfileModal
        open={profileOpen}
        userId={profileTarget?.userId ?? null}
        displayName={profileTarget?.displayName ?? ''}
        expectedTotal={profileTarget?.expectedTotal ?? 0}
        currentUser={currentUser}
        onClose={closeProfile}
      />

      <GroupsModal
        open={groupsModalOpen}
        currentUser={currentUser}
        groups={groups}
        groupsError={groupsError}
        isSiteAdmin={profileIsAdmin}
        initialTab={groupsModalTab}
        onClose={closeGroupsModal}
        onGroupsChanged={refreshGroups}
        onNotify={showToast}
      />

      <GroupOnboardingModal
        open={groupOnboardingOpen}
        currentUser={currentUser}
        onComplete={closeGroupOnboarding}
        onGroupsChanged={refreshGroups}
        onNotify={showToast}
      />

      <div
        id="app-toast"
        className={`app-toast${toast?.isError ? ' error' : ''}`}
        role="status"
        aria-live="polite"
        hidden={!toast}
      >
        {toast?.message || ''}
      </div>
      </div>
    </>
  );
}
