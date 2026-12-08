import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSignedIn } from '@/features/auth/AuthProvider';
import { dayLabel, timeLabel } from '@/features/journal/momentTime';
import {
  markAllRead,
  myNotifications,
  notificationText,
  type AppNotification,
} from '@/features/social/notificationsApi';
import { PersonAvatar } from '@/features/social/PersonAvatar';
import { answerMeet, MEET_ANSWER_LABEL, type MeetAnswer } from '@/features/social/sharingApi';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Screen } from '@/ui/Screen';
import { Skeleton } from '@/ui/Skeleton';
import { EmptyState, ErrorState } from '@/ui/StateViews';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';
import { t } from '@/i18n';

/** Activity: friend requests, acceptances, and reactions and replies to your Stories. */
export default function ActivityScreen() {
  const router = useRouter();
  const { client } = useSignedIn();
  const [items, setItems] = useState<AppNotification[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setItems(await myNotifications(client));
      await markAllRead(client); // seen now; the list still shows which were new
    } catch (e) {
      setError((e as Error).message);
    }
  }, [client]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const [answered, setAnswered] = useState<ReadonlySet<string>>(new Set());
  const answer = async (n: AppNotification, a: MeetAnswer) => {
    if (!n.actor) return;
    try {
      await answerMeet(client, n.actor.id, a);
      setAnswered(new Set([...answered, n.id]));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const open = (n: AppNotification) => {
    if (n.subject_type === 'story' && n.subject_id)
      router.push({ pathname: '/story/[id]', params: { id: n.subject_id } });
    else if (n.actor) router.push({ pathname: '/person/[id]', params: { id: n.actor.id } });
  };

  return (
    <Screen
      eyebrow={t('Social Wandering')}
      title={t('Activity')}
      accessory={
        <Button
          label={t('Done')}
          variant="ghost"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/social'))}
        />
      }
    >
      <Card>
        {error ? (
          <ErrorState message={error} onRetry={() => void load()} />
        ) : !items ? (
          <View style={styles.section}>
            <Skeleton height={52} />
            <Skeleton height={52} />
          </View>
        ) : items.length === 0 ? (
          <EmptyState
            title={t('Nothing new')}
            message={t('Friend requests, and reactions and replies to your Stories, show here.')}
          />
        ) : (
          <View style={styles.section}>
            {items.map((n) => (
              <Pressable
                key={n.id}
                accessibilityRole="button"
                accessibilityLabel={`${n.read ? '' : 'New: '}${notificationText(n)}, ${dayLabel(n.created_at)}`}
                onPress={() => open(n)}
                style={styles.row}
              >
                {n.actor ? (
                  <PersonAvatar
                    id={n.actor.id}
                    name={n.actor.display_name}
                    photoAt={n.actor.avatar_updated_at}
                    size={40}
                  />
                ) : null}
                <View style={styles.grow}>
                  <Text variant={n.read ? 'bodySm' : 'label'}>{notificationText(n)}</Text>
                  <Text variant="caption" color={theme.color.textSecondary}>
                    {dayLabel(n.created_at)}, {timeLabel(n.created_at)}
                  </Text>
                </View>
                {n.read ? null : <View style={styles.dot} />}
              </Pressable>
            ))}
            {/* The newest invitation to meet can be answered right here (S-8). */}
            {items
              .filter((n) => n.type === 'meet_request' && n.actor && !answered.has(n.id))
              .slice(0, 1)
              .map((n) => (
                <View key={`answer-${n.id}`} style={styles.answers}>
                  <Text variant="label">
                    {t('Answer {name}', { name: n.actor?.display_name.split(' ')[0] })}
                  </Text>
                  <View style={styles.answerRow}>
                    {(Object.keys(MEET_ANSWER_LABEL) as MeetAnswer[]).map((a) => (
                      <Button
                        key={a}
                        label={MEET_ANSWER_LABEL[a]}
                        size="compact"
                        variant={a === 'on_my_way' ? 'primary' : 'secondary'}
                        onPress={() => void answer(n, a)}
                      />
                    ))}
                  </View>
                </View>
              ))}
          </View>
        )}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: theme.space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: theme.space.md, minHeight: 52 },
  grow: { flex: 1, gap: 2 },
  answers: { gap: theme.space.xs, paddingVertical: theme.space.xs },
  answerRow: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.space.xs },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: theme.social.accent },
});
