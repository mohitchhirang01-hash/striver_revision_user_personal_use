import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  GroupMemberRow,
  GroupSummary,
  LeaderboardRow,
  ProfileMeta,
} from '../types';
import { supabaseClient } from './supabase';

export function readGroupErrorMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error) {
    return String((error as { message?: unknown }).message);
  }
  return String(error);
}

export function isGroupSchemaError(error: unknown): boolean {
  const message = readGroupErrorMessage(error);
  return /PGRST202|PGRST204|PGRST205|42P01|42703|does not exist|schema cache|Could not find the function/i.test(
    message,
  );
}

function getClient(): SupabaseClient {
  if (!supabaseClient) {
    throw new Error('Supabase is not configured. Add supabase-config.js to enable groups.');
  }
  return supabaseClient;
}

export async function fetchProfileMeta(userId: string): Promise<ProfileMeta> {
  const client = getClient();
  const { data, error } = await client
    .from('profiles')
    .select('group_onboarding_complete, is_admin')
    .eq('id', userId)
    .maybeSingle();
  if (error) throw error;
  const row = data as {
    group_onboarding_complete?: boolean | null;
    is_admin?: boolean | null;
  } | null;
  return {
    group_onboarding_complete: row?.group_onboarding_complete !== false,
    is_admin: Boolean(row?.is_admin),
  };
}

export async function fetchMyGroups(): Promise<GroupSummary[]> {
  const client = getClient();
  const { data, error } = await client.rpc('get_my_groups');
  if (error) throw error;
  return ((data as GroupSummary[] | null) ?? []).map((group) => ({
    ...group,
    member_count: Number(group.member_count) || 0,
  }));
}

export async function createGroup(name: string): Promise<GroupSummary> {
  const client = getClient();
  const { data, error } = await client.rpc('create_group', { p_name: name });
  if (error) throw error;
  const group = data as GroupSummary | null;
  if (!group || !group.id) throw new Error('Could not create the group.');
  return { ...group, member_count: Number(group.member_count) || 1, role: group.role || 'admin' };
}

export async function joinGroupByCode(code: string): Promise<GroupSummary> {
  const client = getClient();
  const { data, error } = await client.rpc('join_group_by_code', { p_code: code });
  if (error) throw error;
  const group = data as GroupSummary | null;
  if (!group || !group.id) throw new Error('Could not join the group.');
  return { ...group, member_count: Number(group.member_count) || 0, role: group.role || 'member' };
}

export async function leaveGroup(groupId: string): Promise<void> {
  const client = getClient();
  const { error } = await client.rpc('leave_group', { p_group_id: groupId });
  if (error) throw error;
}

export async function completeGroupOnboarding(userId: string): Promise<void> {
  const client = getClient();
  const { error } = await client
    .from('profiles')
    .update({ group_onboarding_complete: true })
    .eq('id', userId);
  if (error) throw error;
}

export async function fetchGroupMembers(groupId: string): Promise<GroupMemberRow[]> {
  const client = getClient();
  const { data, error } = await client.rpc('get_group_members', { p_group_id: groupId });
  if (error) throw error;
  return ((data as GroupMemberRow[] | null) ?? []).map((member) => ({
    ...member,
    display_name: member.display_name || 'Player',
    is_me: Boolean(member.is_me),
    is_admin: Boolean(member.is_admin),
  }));
}

export async function fetchGroupLeaderboard(groupId: string): Promise<LeaderboardRow[]> {
  const client = getClient();
  const { data, error } = await client.rpc('get_group_leaderboard', { p_group_id: groupId });
  if (error) throw error;
  return (data as LeaderboardRow[] | null) ?? [];
}

export async function adminRemoveGroupMember(groupId: string, userId: string): Promise<void> {
  const client = getClient();
  const { error } = await client.rpc('admin_remove_group_member', {
    p_group_id: groupId,
    p_user_id: userId,
  });
  if (error) throw error;
}

export async function adminDeleteGroup(groupId: string): Promise<void> {
  const client = getClient();
  const { error } = await client.rpc('admin_delete_group', { p_group_id: groupId });
  if (error) throw error;
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back to the legacy copy path below.
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand('copy');
    textarea.remove();
    return copied;
  } catch {
    return false;
  }
}
