export interface Topic {
  id: string;
  step_no: number;
  sub_step_no: number;
  sl_no: number;
  step_title: string;
  sub_step_title: string;
  question_title: string;
  post_link: string | null;
  yt_link: string | null;
  plus_link: string | null;
  editorial_link: string | null;
  gfg_link: string | null;
  cs_link: string | null;
  lc_link: string | null;
  company_tags: string | null;
  difficulty: number;
  ques_topic: string | null;
  slug: string | null;
  layout_type: string | null;
  duration: string | null;
}

export interface SubStep {
  sub_step_no: number;
  sub_step_title: string;
  topics: Topic[];
}

export interface A2ZStep {
  step_no: number;
  step_title: string;
  sub_steps: SubStep[];
}

export interface CodeforcesProblem {
  code: string;
  title: string;
  url: string;
  rating: number;
}

export interface CodeforcesSection {
  title: string;
  expected: number;
  problems: CodeforcesProblem[];
}

export interface SolutionEntry {
  solution: string;
  remarks: string;
  updatedAt: string;
}

export type ProgressMap = Record<string, boolean>;
export type SolutionMap = Record<string, SolutionEntry>;

export type LinkLabel = 'BLOG' | 'YT' | 'LC' | 'GFG' | 'CN' | 'TUF';

export type LeaderboardType = 'dsa' | 'cp' | 'members';

export interface LeaderboardRow {
  id: string;
  display_name: string | null;
  a2z_solved: number | null;
  cf_solved: number | null;
  total_solved: number | null;
  is_admin?: boolean | null;
}

export interface GroupSummary {
  id: string;
  name: string;
  code: string;
  created_by: string | null;
  created_at: string;
  role: string;
  member_count: number;
}

export interface GroupMemberRow {
  user_id: string;
  display_name: string;
  role: string;
  joined_at: string;
  is_admin: boolean;
  is_me: boolean;
}

export interface ProfileMeta {
  group_onboarding_complete: boolean;
  is_admin: boolean;
}

export type GroupModalTab = 'my' | 'create' | 'join';

export interface ProfileSolutionEntry {
  topicId: string;
  solution: string;
  remarks: string;
  updatedAt: string | null;
}

export interface ProfileData {
  id: string;
  displayName: string;
  progress: Set<string>;
  solutions: ProfileSolutionEntry[];
  loaded: boolean;
  limited: boolean;
  expectedTotal: number;
}

export interface ProfileTopicItem {
  title: string;
  url: string;
  meta: string;
}

export interface ProfileGroup {
  title: string;
  done: number;
  total: number;
  topics: ProfileTopicItem[];
}

export type AuthView = 'signin' | 'signup';
export type ProfileView = 'progress' | 'solutions';
