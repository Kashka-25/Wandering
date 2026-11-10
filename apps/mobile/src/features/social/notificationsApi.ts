import type { SupabaseClient } from '@supabase/supabase-js';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { useAuth } from '@/features/auth/AuthProvider';

/** In-app notifications (Phase 4d). Written by the server's triggers; never a location in them. */
export interface AppNotification {
  id: string;
  type:
    | 'friend_request'
    | 'friend_accepted'
    | 'story_reaction'
    | 'story_reply'
    | 'meet_request'
    | 'meet_reply';
  subject_type: 'user' | 'story' | null;
  subject_id: string | null;
  payload: { emoji?: string; preview?: string; message?: string | null; answer?: string };
  read: boolean;
  created_at: string;
  actor: {
    id: string;
    handle: string;
    display_name: string;
    avatar_updated_at: string | null;
  } | null;
}

export async function myNotifications(client: SupabaseClient): Promise<AppNotification[]> {
  const { data, error } = await client.rpc('my_notifications', { max_rows: 100 });
  if (error) throw new Error('Your activity couldn’t be loaded.');
  return Array.isArray(data) ? (data as AppNotification[]) : [];
}

export async function markAllRead(client: SupabaseClient): Promise<void> {
  await client.rpc('mark_notifications_read');
}

/** What a notification says, in words. */
export function notificationText(n: AppNotification): string {
  const who = n.actor?.display_name ?? 'Someone';
  switch (n.type) {
    case 'friend_request':
      return `${who} would like to be friends`;
    case 'friend_accepted':
      return `${who} accepted your friend request`;
    case 'story_reaction':
      return `${who} reacted ${n.payload.emoji ?? ''} to your Story`.replace('  ', ' ');
    case 'story_reply':
      return `${who} replied to your Story${n.payload.preview ? `: “${n.payload.preview}”` : ''}`;
    case 'meet_request':
      return `${who} would like to meet${n.payload.message ? `: “${n.payload.message}”` : ''}`;
    case 'meet_reply':
      return `${who}: ${
        n.payload.answer === 'on_my_way'
          ? 'on my way!'
          : n.payload.answer === 'later'
            ? 'later today'
            : 'not now'
      }`;
  }
}

/** The unread count for the Social tab's badge. Checked on opening, on focus, and each minute. */
export function useUnreadCount(): number {
  const { state, client } = useAuth();
  const signedIn = state.status === 'signedIn';
  const [count, setCount] = useState(0);
  const check = useCallback(() => {
    if (!client || !signedIn) return setCount(0);
    client.rpc('unread_notifications').then(
      ({ data }) => setCount(typeof data === 'number' ? data : 0),
      () => undefined,
    );
  }, [client, signedIn]);
  useFocusEffect(check);
  useEffect(() => {
    const t = setInterval(check, 60_000);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && check());
    return () => {
      clearInterval(t);
      sub.remove();
    };
  }, [check]);
  return count;
}
