import a2zRaw from '../data/a2z.json?raw';
import codeforcesRaw from '../data/codeforces.json?raw';
import type {
  A2ZStep,
  CodeforcesProblem,
  CodeforcesSection,
  LinkLabel,
  SolutionEntry,
  Topic,
} from '../types';

export const BUNDLED_A2Z_DATA = JSON.parse(a2zRaw) as A2ZStep[];
export const CODEFORCES_DATA = JSON.parse(codeforcesRaw) as CodeforcesSection[];

export const PLATFORM_LOGOS: Record<LinkLabel, string> = {
  BLOG: './assets/logo/post.svg',
  YT: './assets/logo/yt.svg',
  TUF: './assets/logo/tuf.svg',
  GFG: './assets/logo/gfg.svg',
  CN: './assets/logo/cn.svg',
  LC: './assets/logo/lc.svg',
};

export function isMohitRoute(): boolean {
  const path = window.location.pathname.replace(/\/+$/, '');
  if (/\/mohit$/i.test(path)) return true;
  if (/^#\/?mohit\/?$/i.test(window.location.hash)) return true;
  return new URLSearchParams(window.location.search).get('route') === 'mohit';
}

export function getMainRoadmapUrl(): string {
  if (/\/mohit\/?$/i.test(window.location.pathname)) {
    return '../index.html';
  }
  return './index.html';
}

export function getCpRoadmapUrl(): string {
  if (/\/mohit\/?$/i.test(window.location.pathname)) {
    return '../index.html#/mohit';
  }
  return './index.html#/mohit';
}

export function getDsaTopicTotal(): number {
  if (Array.isArray(BUNDLED_A2Z_DATA)) {
    const total = BUNDLED_A2Z_DATA.reduce(
      (sum, step) =>
        sum +
        (step.sub_steps || []).reduce(
          (count, subStep) => count + (subStep.topics || []).length,
          0,
        ),
      0,
    );
    if (total > 0) return total;
  }
  return 495;
}

export function getCpProblemTotal(): number {
  if (Array.isArray(CODEFORCES_DATA)) {
    const total = CODEFORCES_DATA.reduce(
      (sum, section) => sum + (section.problems || []).length,
      0,
    );
    if (total > 0) return total;
  }
  return 550;
}

export async function loadRoadmapData(): Promise<A2ZStep[]> {
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}a2z.json`);
    if (!response.ok) {
      throw new Error(
        'Network response was not ok. Make sure a2z.json is in the same folder.',
      );
    }
    return (await response.json()) as A2ZStep[];
  } catch (error) {
    if (Array.isArray(BUNDLED_A2Z_DATA)) {
      console.warn(
        'Could not fetch a2z.json; using the bundled offline copy instead.',
        error,
      );
      return BUNDLED_A2Z_DATA;
    }
    throw error;
  }
}

export function codeforcesProblemId(problem: CodeforcesProblem): string {
  return `cf:${problem.code}`;
}

export function getCodeforcesRatingClass(rating: number): string {
  if (rating <= 1300) return 'cf-rating-foundation';
  if (rating <= 1700) return 'cf-rating-intermediate';
  return 'cf-rating-advanced';
}

export function getDifficultyClass(difficulty: number): string {
  return ['difficulty-easy', 'difficulty-medium', 'difficulty-hard'][difficulty] || '';
}

export function hasSavedSolution(entry: SolutionEntry | undefined): boolean {
  return Boolean(
    entry &&
      ((entry.solution && entry.solution.trim()) || (entry.remarks && entry.remarks.trim())),
  );
}

export function getTopicTags(topic: Topic): string {
  if (!topic.ques_topic) return '';
  try {
    const parsedTags = JSON.parse(topic.ques_topic) as Array<{ label?: string }>;
    return parsedTags.map((tag) => tag.label).join(', ');
  } catch (error) {
    console.error('Failed to parse ques_topic:', topic.ques_topic, error);
    return '';
  }
}

export interface TopicIndexEntry {
  title: string;
  section: string;
  meta: string;
  url: string;
}

let dsaTopicIndexCache: Map<string, TopicIndexEntry> | null = null;
let cpProblemIndexCache: Map<string, TopicIndexEntry> | null = null;

export function getDsaTopicIndex(): Map<string, TopicIndexEntry> {
  if (dsaTopicIndexCache) return dsaTopicIndexCache;
  const index = new Map<string, TopicIndexEntry>();
  (Array.isArray(BUNDLED_A2Z_DATA) ? BUNDLED_A2Z_DATA : []).forEach((step) => {
    (step.sub_steps || []).forEach((subStep) => {
      (subStep.topics || []).forEach((topic) => {
        index.set(topic.id, {
          title: topic.question_title || topic.id,
          section: `Step ${step.step_no}: ${step.step_title}`,
          meta: subStep.sub_step_title || '',
          url:
            topic.plus_link ||
            topic.lc_link ||
            topic.gfg_link ||
            topic.post_link ||
            '',
        });
      });
    });
  });
  dsaTopicIndexCache = index;
  return index;
}

export function getCpProblemIndex(): Map<string, TopicIndexEntry> {
  if (cpProblemIndexCache) return cpProblemIndexCache;
  const index = new Map<string, TopicIndexEntry>();
  (Array.isArray(CODEFORCES_DATA) ? CODEFORCES_DATA : []).forEach((section) => {
    (section.problems || []).forEach((problem) => {
      index.set(codeforcesProblemId(problem), {
        title: `${problem.code} — ${problem.title}`,
        section: section.title,
        meta: problem.rating ? `Rating ${problem.rating}` : '',
        url: problem.url || '',
      });
    });
  });
  cpProblemIndexCache = index;
  return index;
}
