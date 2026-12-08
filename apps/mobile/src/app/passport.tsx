import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { useLocalQuery } from '@/data/useLocalQuery';
import { passportStamps, stampTilt } from '@/features/expeditions/passport';
import { Stamp } from '@/features/expeditions/Stamp';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Screen } from '@/ui/Screen';
import { Skeleton } from '@/ui/Skeleton';
import { EmptyState } from '@/ui/StateViews';
import { Text } from '@/ui/Text';
import { theme } from '@/ui/theme';
import { t, tn } from '@/i18n';

/**
 * The passport (ADR 0024): every stamp you've earned, newest first. A journal of trips charted
 * and completed. Private, like everything in My Wandering.
 */
export default function PassportScreen() {
  const router = useRouter();
  const q = useLocalQuery(async (d) => passportStamps(await d.expeditions.list()), []);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/plan'));
  const stamps = q.status === 'ready' ? q.data : [];
  return (
    <Screen
      eyebrow={t('My Wandering')}
      title={t('Passport')}
      subtitle={
        stamps.length
          ? tn(
              stamps.length,
              '{count} stamp: trips you’ve charted and completed.',
              '{count} stamps: trips you’ve charted and completed.',
            )
          : t('Trips you’ve charted and completed.')
      }
      accessory={<Button label={t('Close')} variant="ghost" onPress={close} />}
    >
      {q.status === 'loading' ? (
        <Skeleton height={160} />
      ) : stamps.length === 0 ? (
        <Card tone="parchment">
          <EmptyState
            title={t('Your first stamp is waiting')}
            message={t(
              'Chart an expedition, with all five planning steps done, and its stamp is pressed here. Completing the trip earns another.',
            )}
            action={{
              label: t('Plan an expedition'),
              onPress: () => router.push('/expedition/new'),
            }}
          />
        </Card>
      ) : (
        <View style={styles.page}>
          {stamps.map((s, i) => (
            <Pressable
              key={s.key}
              accessibilityRole="button"
              accessibilityLabel={
                s.kind === 'charted'
                  ? t('{title}, expedition charted. Open', { title: s.title })
                  : t('{title}, expedition complete. Open', { title: s.title })
              }
              onPress={() =>
                router.push({
                  pathname: '/expedition/stamp',
                  params: { id: s.expeditionId, kind: s.kind },
                })
              }
              style={styles.cell}
            >
              <View style={styles.paper}>
                <Stamp kind={s.kind} day={s.day} title={s.title} size={124} tilt={stampTilt(i)} />
              </View>
              <Text variant="label" numberOfLines={2} style={styles.title}>
                {s.title}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: theme.space.lg,
  },
  cell: { width: '48%', alignItems: 'center', gap: theme.space.sm },
  paper: {
    width: '100%',
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.lg,
    backgroundColor: theme.palette.forest[700],
  },
  title: { textAlign: 'center' },
});
