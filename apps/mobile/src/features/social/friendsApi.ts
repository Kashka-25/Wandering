import type { SupabaseClient } from '@supabase/supabase-js';
import { t } from '@/i18n';

/**
 * Friends (Phase 4a; PRODUCT_SPEC F-1..F-5). Everything goes through server functions that check
 * blocks, request settings and rate limits; the app never writes friendships itself. Being friends
 * never shares a location (F-2): that needs a sharing session.
 */
export type Relation = 'friends' | 'requested' | 'incoming' | 'none';

export interface Person {
  id: string;
  handle: string;
  display_name: string;
  avatar_updated_at: string | null;
  relation: Relation;
}

export interface FriendsList {
  friends: (Person & { since: string })[];
  incoming: (Person & { requested_at: string })[];
  outgoing: (Person & { requested_at: string })[];
}

export interface FriendGroup {
  id: string;
  name: string;
  color: string | null;
  members: string[];
}

export const REPORT_REASONS = [
  {
    value: 'spam',
    get label() {
      return t('Spam');
    },
  },
  {
    value: 'harassment',
    get label() {
      return t('Harassment or bullying');
    },
  },
  {
    value: 'impersonation',
    get label() {
      return t('Pretending to be someone');
    },
  },
  {
    value: 'inappropriate',
    get label() {
      return t('Inappropriate content');
    },
  },
  {
    value: 'safety',
    get label() {
      return t('I feel unsafe');
    },
  },
  {
    value: 'other',
    get label() {
      return t('Something else');
    },
  },
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number]['value'];

/** Turns a server error into words for people (the server's own messages are already written so). */
function fail(error: { message?: string; code?: string } | null, fallback: string): never {
  const msg = error?.message ?? '';
  throw new Error(
    error?.code === 'P0001' || error?.code === 'P0002' || error?.code === 'demo'
      ? msg
      : msg && !/fetch|network/i.test(msg)
        ? fallback
        : t('You’re offline. Connect and try again.'),
  );
}

async function call<T>(
  client: SupabaseClient,
  fn: string,
  args: Record<string, unknown>,
  fallback: string,
): Promise<T> {
  const { data, error } = await client.rpc(fn, args);
  if (error) fail(error, fallback);
  return data as T;
}

export const findPeople = (client: SupabaseClient, q: string) =>
  call<Person[]>(client, 'find_people', { q }, t('Search isn’t working right now.'));

export const person = (client: SupabaseClient, id: string) =>
  call<Person | null>(client, 'person', { other: id }, t('This profile couldn’t be loaded.'));

export async function myFriends(client: SupabaseClient): Promise<FriendsList> {
  const r = await call<Partial<FriendsList> | null>(
    client,
    'my_friends',
    {},
    t('Your friends couldn’t be loaded.'),
  );
  return { friends: r?.friends ?? [], incoming: r?.incoming ?? [], outgoing: r?.outgoing ?? [] };
}

export const sendRequest = (client: SupabaseClient, id: string) =>
  call<'pending' | 'accepted'>(
    client,
    'send_friend_request',
    { target: id },
    t('Friend request could not be sent.'),
  );

export const respond = (client: SupabaseClient, id: string, accept: boolean) =>
  call<null>(
    client,
    'respond_friend_request',
    { requester: id, accept },
    t('That request couldn’t be answered.'),
  );

export const removeFriend = (client: SupabaseClient, id: string) =>
  call<null>(client, 'remove_friend', { other: id }, t('That couldn’t be changed.'));

export const myBlocks = (client: SupabaseClient) =>
  call<{ id: string; handle: string; display_name: string; blocked_at: string }[]>(
    client,
    'my_blocks',
    {},
    t('Your blocked list couldn’t be loaded.'),
  );

export async function block(client: SupabaseClient, me: string, id: string): Promise<void> {
  const { error } = await client.from('blocks').insert({ blocker_id: me, blocked_id: id });
  if (error && error.code !== '23505') fail(error, t('That person couldn’t be blocked.'));
}

export async function unblock(client: SupabaseClient, me: string, id: string): Promise<void> {
  const { error } = await client.from('blocks').delete().eq('blocker_id', me).eq('blocked_id', id);
  if (error) fail(error, t('That person couldn’t be unblocked.'));
}

export const report = (
  client: SupabaseClient,
  id: string,
  reason: ReportReason,
  details?: string,
) =>
  call<string>(
    client,
    'report_person',
    { subject: id, reason, details: details ?? null },
    t('That report couldn’t be sent.'),
  );

// Groups (owner-only on the server: members never learn which groups they're in).

export async function myGroups(client: SupabaseClient): Promise<FriendGroup[]> {
  const { data, error } = await client
    .from('friend_groups')
    .select('id, name, color, friend_group_members(member_id)')
    .order('created_at');
  if (error) fail(error, t('Your groups couldn’t be loaded.'));
  return (
    data as {
      id: string;
      name: string;
      color: string | null;
      friend_group_members: { member_id: string }[];
    }[]
  ).map((g) => ({
    id: g.id,
    name: g.name,
    color: g.color,
    members: g.friend_group_members.map((m) => m.member_id),
  }));
}

export async function createGroup(
  client: SupabaseClient,
  name: string,
  color: string,
): Promise<string> {
  const { data, error } = await client
    .from('friend_groups')
    .insert({ name: name.trim(), color })
    .select('id')
    .single();
  if (error) fail(error, t('That group couldn’t be made.'));
  return (data as { id: string }).id;
}

export async function renameGroup(client: SupabaseClient, id: string, name: string): Promise<void> {
  const { error } = await client.from('friend_groups').update({ name: name.trim() }).eq('id', id);
  if (error) fail(error, t('That group couldn’t be renamed.'));
}

export async function deleteGroup(client: SupabaseClient, id: string): Promise<void> {
  const { error } = await client.from('friend_groups').delete().eq('id', id);
  if (error) fail(error, t('That group couldn’t be deleted.'));
}

export async function setMember(
  client: SupabaseClient,
  groupId: string,
  memberId: string,
  inGroup: boolean,
): Promise<void> {
  const { error } = inGroup
    ? await client.from('friend_group_members').insert({ group_id: groupId, member_id: memberId })
    : await client
        .from('friend_group_members')
        .delete()
        .eq('group_id', groupId)
        .eq('member_id', memberId);
  if (error && error.code !== '23505') fail(error, t('That change couldn’t be saved.'));
}

/** The colours a group can have (from the design tokens' map palette). */
export const GROUP_COLORS = [
  '#2F7F86',
  '#A84A29',
  '#5C6B2E',
  '#8A5A9E',
  '#C4922A',
  '#3D5A80',
] as const;
