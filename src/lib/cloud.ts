import type { User } from '@supabase/supabase-js';
import type { ProgressMap, SolutionMap } from '../types';
import { supabaseClient } from './supabase';
import {
  CACHE_OWNER_KEY,
  clearLocalUserCache,
  loadCompletionState,
  loadSolutions,
  saveCompletionState,
  saveSolutions,
} from './storage';

export function getUserDisplayName(user: User | null): string {
  if (!user) return '';
  const metadataName = user.user_metadata?.display_name;
  if (metadataName) return String(metadataName);
  return user.email ? user.email.split('@')[0] : 'Player';
}

export interface MigrationResult {
  count: number;
  failed: boolean;
}

export async function migrateLocalData(user: User): Promise<MigrationResult> {
  if (!supabaseClient || !user) return { count: 0, failed: false };

  const cacheOwner = localStorage.getItem(CACHE_OWNER_KEY);
  if (cacheOwner === user.id) {
    // This cache already belongs to the signed-in account; the cloud copy is
    // authoritative and will replace it after reload.
    return { count: 0, failed: false };
  }
  if (cacheOwner) {
    // Never upload one account's cached notes into another account.
    clearLocalUserCache();
    return { count: 0, failed: false };
  }

  const progress = loadCompletionState();
  const solutions = loadSolutions();

  const progressRows = Object.entries(progress)
    .filter(([, done]) => done)
    .map(([topicId]) => ({
      user_id: user.id,
      topic_id: topicId,
      completed_at: new Date().toISOString(),
    }));

  const solutionRows = Object.entries(solutions)
    .map(([topicId, entry]) => ({
      user_id: user.id,
      topic_id: topicId,
      solution: (entry && entry.solution) || '',
      remarks: (entry && entry.remarks) || '',
      updated_at: (entry && entry.updatedAt) || new Date().toISOString(),
    }))
    .filter((row) => row.solution.trim() || row.remarks.trim());

  let results: Array<{ error: unknown }>;
  try {
    results = await Promise.all([
      progressRows.length
        ? supabaseClient
            .from('user_progress')
            .upsert(progressRows, { onConflict: 'user_id,topic_id', ignoreDuplicates: true })
        : Promise.resolve({ error: null }),
      solutionRows.length
        ? supabaseClient
            .from('user_solutions')
            .upsert(solutionRows, { onConflict: 'user_id,topic_id', ignoreDuplicates: true })
        : Promise.resolve({ error: null }),
    ]);
  } catch (error) {
    console.warn('Could not import local data into Supabase', error);
    return { count: 0, failed: true };
  }

  const failure = results.find((result) => result.error);
  if (failure) {
    console.warn('Could not import local data into Supabase', failure.error);
    return { count: 0, failed: true };
  }

  localStorage.setItem(CACHE_OWNER_KEY, user.id);
  return { count: progressRows.length + solutionRows.length, failed: false };
}

export async function syncFromCloud(user: User): Promise<void> {
  if (!supabaseClient || !user) return;

  const [progressResult, solutionResult] = await Promise.all([
    supabaseClient.from('user_progress').select('topic_id').eq('user_id', user.id),
    supabaseClient
      .from('user_solutions')
      .select('topic_id, solution, remarks, updated_at')
      .eq('user_id', user.id),
  ]);

  if (progressResult.error) throw progressResult.error;
  if (solutionResult.error) throw solutionResult.error;

  const progress: ProgressMap = {};
  (progressResult.data || []).forEach((row: { topic_id: string }) => {
    progress[row.topic_id] = true;
  });

  const solutions: SolutionMap = {};
  (
    solutionResult.data || []
  ).forEach(
    (row: {
      topic_id: string;
      solution: string | null;
      remarks: string | null;
      updated_at: string | null;
    }) => {
      solutions[row.topic_id] = {
        solution: row.solution || '',
        remarks: row.remarks || '',
        updatedAt: row.updated_at || '',
      };
    },
  );

  // Cloud is the source of truth for a signed-in user; localStorage is just
  // the offline cache used by the rendering code.
  saveCompletionState(progress);
  saveSolutions(solutions);
  localStorage.setItem(CACHE_OWNER_KEY, user.id);
}

export function authErrorMessage(error: unknown): string {
  const message =
    error && typeof error === 'object' && 'message' in error
      ? String((error as { message?: unknown }).message)
      : String(error);
  if (/invalid login credentials/i.test(message)) return 'Incorrect email or password.';
  if (/user already registered/i.test(message)) {
    return 'An account with this email already exists. Try signing in instead.';
  }
  if (/email not confirmed/i.test(message)) {
    return 'Please confirm your email first, then sign in.';
  }
  if (/password/i.test(message) && /6/.test(message)) {
    return 'Password must be at least 6 characters.';
  }
  if (/invalid email/i.test(message)) return 'Please enter a valid email address.';
  if (/rate limit/i.test(message)) return 'Too many attempts. Please wait a moment and try again.';
  return message;
}
