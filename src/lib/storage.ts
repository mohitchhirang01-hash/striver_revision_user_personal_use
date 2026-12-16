import type { ProgressMap, SolutionMap } from '../types';

export const STORAGE_KEY = 'dsaRoadmapProgress';
export const SOLUTION_STORAGE_KEY = 'dsaRoadmapSolutions';
export const AUTH_TOAST_KEY = 'dsaRoadmapToast';
export const CACHE_OWNER_KEY = 'dsaRoadmapCloudUser';

export interface PendingToast {
  message: string;
  isError: boolean;
}

export function loadCompletionState(): ProgressMap {
  try {
    const savedProgress = localStorage.getItem(STORAGE_KEY);
    return savedProgress ? JSON.parse(savedProgress) : {};
  } catch (error) {
    console.error('Failed to load progress from localStorage', error);
    return {};
  }
}

export function saveCompletionState(progress: ProgressMap): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch (error) {
    console.error('Failed to save progress to localStorage', error);
  }
}

export function loadSolutions(): SolutionMap {
  try {
    const savedSolutions = localStorage.getItem(SOLUTION_STORAGE_KEY);
    return savedSolutions ? JSON.parse(savedSolutions) : {};
  } catch (error) {
    console.error('Failed to load solutions from localStorage', error);
    return {};
  }
}

export function saveSolutions(solutions: SolutionMap): boolean {
  try {
    localStorage.setItem(SOLUTION_STORAGE_KEY, JSON.stringify(solutions));
    return true;
  } catch (error) {
    console.error('Failed to save solutions to localStorage', error);
    return false;
  }
}

export function queueToast(message: string, isError = false): void {
  try {
    sessionStorage.setItem(AUTH_TOAST_KEY, JSON.stringify({ message, isError }));
  } catch (error) {
    console.warn('Could not queue toast', error);
  }
}

export function takePendingToast(): PendingToast | null {
  try {
    const raw = sessionStorage.getItem(AUTH_TOAST_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(AUTH_TOAST_KEY);
    return JSON.parse(raw) as PendingToast;
  } catch (error) {
    console.warn('Could not restore toast', error);
    return null;
  }
}

export function clearLocalUserCache(): void {
  localStorage.removeItem(STORAGE_KEY);
  localStorage.removeItem(SOLUTION_STORAGE_KEY);
  localStorage.removeItem(CACHE_OWNER_KEY);
}
