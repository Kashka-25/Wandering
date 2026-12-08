import type { SupabaseClient } from '@supabase/supabase-js';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { useAuth } from '@/features/auth/AuthProvider';
import { t } from '@/i18n';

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
  if (error) throw new Error(t('Your activity couldn’t be loaded.'));
  return Array.isArray(data) ? (data as AppNotification[]) : [];
}

export async function markAllRead(client: SupabaseClient): Promise<void> {
  await client.rpc('mark_notifications_read');
}

/** What a notification says, in words. */
export function notificationText(n: AppNotification): string {
  const who = n.actor?.display_name ?? t('Someone');
  switch (n.type) {
    case 'friend_request':
      return t('{who} would like to be friends', { who });
    case 'friend_accepted':
      return t('{who} accepted your friend request', { who });
    case 'story_reaction':
      return n.payload.emoji
        ? t('{who} reacted {emoji} to your Story', { who, emoji: n.payload.emoji })
        : t('{who} reacted to your Story', { who });
    case 'story_reply':
      return n.payload.preview
        ? t('{who} replied to your Story: “{preview}”', { who, preview: n.payload.preview })
        : t('{who} replied to your Story', { who });
    case 'meet_request':
      return n.payload.message
        ? t('{who} would like to meet: “{message}”', { who, message: n.payload.message })
        : t('{who} would like to meet', { who });
    case 'meet_reply':
      return n.payload.answer === 'on_my_way'
        ? t('{who}: on my way!', { who })
        : n.payload.answer === 'later'
          ? t('{who}: later today', { who })
          : t('{who}: not now', { who });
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
    const tmp = setInterval(check, 60_000);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && check());
    return () => {
      clearInterval(tmp);
      sub.remove();
    };
  }, [check]);
  return count;
}
